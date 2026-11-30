"""无模型时的 HTTP 降级行为（不依赖 RDKit / 真实模型 / 向量库）。

## 这组测试守的是什么

`/api/v1/ask` 在缺 ``MAAS_API_KEY`` 时曾直接返回 503 + 红色错误条，
而知识库其实是可用的——学生看到的是"服务坏了"，运维看到的是
"配置没填"，两句话都对，却都帮不上忙。

降级后要求同时满足三件事，缺一条都不算修好：

1. **有答复**：用检索原文作答，不让整条链路断掉；
2. **有标注**：正文写明「本地检索模式」，状态为 ``partial``；
3. **不撒谎**：检索失败时要报错，**不能**把故障说成"知识库没有"。

第 3 条最容易在实现里被写成 ``except: return "未找到"``——
那会让索引坏掉这件事永远不被人发现。
"""

from __future__ import annotations

import json
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.agent.offline import OFFLINE_NOTICE
from app.api.app import create_app
from app.llm.errors import LLMNotConfiguredError, LLMUpstreamError
from app.api.deps import ComponentProbe, ServiceRegistry, ServiceSettings
from app.api.routes import get_registry
from app.rag.models import ScopeLevel
from app.rag.errors import IndexNotReadyError


def _chunk(text: str = "苯酚的羟基直接连在苯环上，受苯环影响，酸性弱于碳酸。") -> Any:
    return SimpleNamespace(
        text=text,
        source=SimpleNamespace(
            source_id="src-organic-001",
            title="有机化学自编讲义",
            edition="project-authored",
            locator="第三章 烃的衍生物",
            scope=ScopeLevel.HIGH_SCHOOL_REQUIRED,
        ),
    )


class _FakeStore:
    def __init__(self, chunks: tuple[Any, ...] = (), error: Exception | None = None):
        self._chunks = chunks
        self._error = error

    def query(self, query: str, top_k: int = 4, threshold: float | None = None) -> Any:
        if self._error is not None:
            raise self._error
        return SimpleNamespace(
            has_results=bool(self._chunks), chunks=self._chunks, threshold_met=True
        )


def _parse_sse(raw: str) -> list[tuple[str, dict[str, Any]]]:
    """把 SSE 文本解析为 ``(事件名, 数据)`` 列表。"""
    events: list[tuple[str, dict[str, Any]]] = []
    for block in raw.strip().split("\n\n"):
        name = ""
        data = ""
        for line in block.splitlines():
            if line.startswith("event:"):
                name = line[len("event:") :].strip()
            elif line.startswith("data:"):
                data += line[len("data:") :].strip()
        if name:
            events.append((name, json.loads(data) if data else {}))
    return events


@pytest.fixture()
def settings() -> ServiceSettings:
    """放开限流，避免用例彼此干扰。"""
    return ServiceSettings(rate_limit_rps=1000.0, rate_limit_burst=1000)


def _make_client(
    settings: ServiceSettings,
    monkeypatch: pytest.MonkeyPatch,
    store: _FakeStore,
) -> TestClient:
    """构造一个「无密钥 + 有知识库」的客户端。

    关键点：
    - ``MAAS_API_KEY`` 必须真切掉，否则本机若配了密钥，
      用例会走真实模型路径（既慢又不稳定）；
    - ``_probe_cache`` 预置为空探针，避免 lifespan 里真跑 TTS 合成
      与嵌入模型加载——本文件测的是路由分支，不是组件可用性。
    """
    monkeypatch.delenv("MAAS_API_KEY", raising=False)
    registry = ServiceRegistry(settings)

    # 显式让 Agent 构造抛「未配置」。main 已改为本地 qwen 默认配置，
    # 只删环境变量会让客户端真连 127.0.0.1:8080 并等 7 秒超时——
    # 本文件测的是路由降级分支，不是组件可用性，故直接注入。
    def _no_agent(self) -> None:
        raise LLMNotConfiguredError("模型服务未配置")

    # ServiceRegistry 是 slots 类，不能给实例打补丁，改 patch 类方法。
    monkeypatch.setattr(ServiceRegistry, "get_agent_loop", _no_agent)
    registry._store = store  # noqa: SLF001 - 注入替身，避免加载真实索引
    registry._probe_cache = [  # noqa: SLF001
        ComponentProbe("llm", False, "LLMConfigError"),
        ComponentProbe("rag", True, "替身"),
    ]

    app = create_app(settings)
    app.state.registry = registry
    app.dependency_overrides[get_registry] = lambda: registry
    # ``raise_server_exceptions=False`` 是必需的：Starlette 的
    # ``ServerErrorMiddleware`` 在调用我们的 Exception 处理器**之后
    # 仍会把异常重新抛出**（让真实服务器有机会记日志）。TestClient
    # 默认会把这个重抛转成测试失败，于是"503 响应"根本看不到——
    # 实测踩过：断言前就抛了 ``IndexNotReadyError``。
    return TestClient(app, raise_server_exceptions=False)


class TestSyncFallback:
    def test_returns_200_with_retrieved_text(
        self, settings: ServiceSettings, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """缺密钥时不再 503，而是 200 + 原文摘录。"""
        with _make_client(settings, monkeypatch, _FakeStore((_chunk(),))) as c:
            r = c.post("/api/v1/ask", json={"question": "苯酚的酸性为什么比碳酸弱？"})
            assert r.status_code == 200, "降级路径不应再返回 503"

            body = r.json()
            assert body["status"] == "partial", "降级必须体现在状态里"
            assert body["explanation"].startswith(OFFLINE_NOTICE)
            assert "苯酚的羟基直接连在苯环上" in body["explanation"]
            assert body["sources"], "来源不能为空——否则学生无法追溯"
            assert body["sources"][0]["source_id"] == "src-organic-001"
            assert body["tool_invocations"][0]["tool"] == "search_knowledge"

    def test_empty_retrieval_still_answers(
        self, settings: ServiceSettings, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """检索为空也要给答复（说明未找到），不能变成 5xx。"""
        with _make_client(settings, monkeypatch, _FakeStore(())) as c:
            r = c.post("/api/v1/ask", json={"question": "什么是超共轭效应"})
            assert r.status_code == 200
            assert "未检索到" in r.json()["explanation"]

    def test_retrieval_failure_is_reported_not_hidden(
        self, settings: ServiceSettings, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """索引不可用时必须报错。

        ``IndexNotReadyError`` 属于「组件不可用」，分类为 503；
        关键是**不能返回 200 + "未找到"**——那会把故障伪装成覆盖不足。
        """
        store = _FakeStore(error=IndexNotReadyError("索引未就绪"))
        with _make_client(settings, monkeypatch, store) as c:
            r = c.post("/api/v1/ask", json={"question": "苯酚的酸性"})
            assert r.status_code == 503
            assert r.json()["error"]["code"] == "rag_index_not_ready"


class TestStreamFallback:
    def test_stream_emits_partial_result(
        self, settings: ServiceSettings, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """SSE 路径同样降级：结果事件为 partial，且 delta 拼起来等于正文。

        断言"拼接等于正文"是因为前端就是这么渲染的——
        若两者不一致，界面上的字会和来源对不上。
        """
        with _make_client(settings, monkeypatch, _FakeStore((_chunk(),))) as c:
            r = c.post("/api/v1/ask/stream", json={"question": "苯酚的酸性"})
            assert r.status_code == 200

            events = _parse_sse(r.text)
            names = [name for name, _ in events]
            assert "meta" in names, "SSE 首帧必须是 meta"
            assert "error" not in names, "降级不应走错误通道"

            result = next(data for name, data in events if name == "result")
            assert result["status"] == "partial"
            assert result["explanation"].startswith(OFFLINE_NOTICE)
            assert result["sources"], "流式路径也要带来源"

            deltas = "".join(
                data.get("text", "") for name, data in events if name == "delta"
            )
            assert deltas == result["explanation"]


class TestUpstreamUnavailableFallback:
    """本地 qwen 未启动（上游不可用）也要降级，不只是"没配密钥"。

    main 已把默认端点改为 127.0.0.1:8080 且允许空 key，"配置合法但服务
    没起"会成为常态；若只捕获 LLMNotConfiguredError，协作者关掉模型服务
    后仍会看到整条问答链路报错，而知识库明明可用。
    """

    def test_sync_and_stream_degrade_on_upstream_error(
        self, settings: ServiceSettings, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        def _down() -> None:
            raise LLMUpstreamError("模型服务暂时不可用")

        monkeypatch.setattr(
            ServiceRegistry, "get_agent_loop", lambda self: _down()
        )
        registry = ServiceRegistry(settings)
        registry._store = _FakeStore((_chunk(),))  # noqa: SLF001
        registry._probe_cache = []  # noqa: SLF001
        app = create_app(settings)
        app.dependency_overrides[get_registry] = lambda: registry

        with TestClient(app, raise_server_exceptions=False) as c:
            sync = c.post("/api/v1/ask", json={"question": "苯酚的酸性"})
            assert sync.status_code == 200
            assert sync.json()["explanation"].startswith(OFFLINE_NOTICE)

            stream = c.post("/api/v1/ask/stream", json={"question": "苯酚的酸性"})
            assert stream.status_code == 200
            events = _parse_sse(stream.text)
            assert "error" not in [name for name, _ in events]
            result = next(data for name, data in events if name == "result")
            assert result["status"] == "partial"
            assert result["explanation"].startswith(OFFLINE_NOTICE)
