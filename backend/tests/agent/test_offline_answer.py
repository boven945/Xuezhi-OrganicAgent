"""降级作答的单元测试（无需模型、无需向量库）。

## 为什么这组测试重要

降级路径最容易出的问题是**悄悄撒谎**：把检索原文包装成"模型的回答"，
或者在召回为空时编一句看起来像结论的话。本文件的断言全部围绕
「学生看到的每一句都必须能追溯到知识库」这个不变量。

用 :class:`types.SimpleNamespace` 造片段而不是真实
:class:`~app.rag.models.KnowledgeChunk`，是刻意的：
本模块只依赖 ``chunk.text`` 与 ``chunk.source`` 的**鸭子类型**，
测试若绑定具体类，等于把"解耦"这个设计悄悄撤销掉。
"""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest

from app.agent.offline import (
    MAX_PASSAGE_CHARS,
    OFFLINE_NOTICE,
    build_offline_answer,
)
from app.rag.models import ScopeLevel


def _chunk(
    text: str,
    *,
    source_id: str = "src-organic-001",
    title: str = "有机化学自编讲义",
    locator: str = "第三章 烃的衍生物",
) -> Any:
    """造一个片段替身。只填本模块会读的字段。"""
    return SimpleNamespace(
        text=text,
        source=SimpleNamespace(
            source_id=source_id,
            title=title,
            edition="project-authored",
            locator=locator,
            scope=ScopeLevel.HIGH_SCHOOL_REQUIRED,
        ),
    )


class _FakeStore:
    """只实现 ``query`` 的存储替身。"""

    def __init__(self, chunks: tuple[Any, ...] = (), error: Exception | None = None):
        self._chunks = chunks
        self._error = error
        self.calls: list[dict[str, Any]] = []

    def query(
        self, query: str, top_k: int = 4, threshold: float | None = None
    ) -> Any:
        self.calls.append({"query": query, "top_k": top_k, "threshold": threshold})
        if self._error is not None:
            raise self._error
        return SimpleNamespace(
            has_results=bool(self._chunks),
            chunks=self._chunks,
            threshold_met=True,
            reason="",
        )


class TestWithHits:
    def test_notice_is_always_present(self) -> None:
        """正文首段必须是降级声明。

        没有这句，学生无法区分"模型讲解"与"原文摘录"——
        那是把检索结果冒充成模型输出，属实事求是原则的硬约束。
        """
        data = build_offline_answer(_FakeStore((_chunk("苯酚具弱酸性。"),)), "苯酚的酸性")
        assert data["text"].startswith(OFFLINE_NOTICE)

    def test_text_contains_passage_heading(self) -> None:
        """每条片段须带书名与定位，学生才能回原文核对。"""
        data = build_offline_answer(_FakeStore((_chunk("苯酚具弱酸性。"),)), "苯酚")
        assert "《有机化学自编讲义》" in data["text"]
        assert "第三章 烃的衍生物" in data["text"]
        assert "苯酚具弱酸性。" in data["text"]

    def test_marks_partial_not_completed(self) -> None:
        """``degraded`` 必须为真，供 API 层把状态标成 partial。"""
        data = build_offline_answer(_FakeStore((_chunk("原文"),)), "问")
        assert data["degraded"] is True

    def test_records_search_invocation(self) -> None:
        """降级路径也要留下 ``search_knowledge`` 调用记录。

        前端据此显示"已检索"，工具调用记录因此与正常路径同构。
        """
        data = build_offline_answer(_FakeStore((_chunk("原文"),)), "问")
        assert data["tool_invocations"] == [
            {"tool": "search_knowledge", "ok": True, "error_code": None}
        ]

    def test_sources_are_deduplicated(self) -> None:
        """同一来源的多个片段只出现一次。

        否则来源区会显示三条"同一本书同一章"，让人误判依据的广度。
        """
        store = _FakeStore(
            (
                _chunk("片段一", source_id="a"),
                _chunk("片段二", source_id="a"),
                _chunk("片段三", source_id="b", title="另一本教材"),
            )
        )
        data = build_offline_answer(store, "问")
        ids = [item["source_id"] for item in data["sources"]]
        assert ids == ["a", "b"]

    def test_scope_is_serialised_as_value(self) -> None:
        """``scope`` 须是字符串值，不能把枚举对象塞进响应。"""
        data = build_offline_answer(_FakeStore((_chunk("原文"),)), "问")
        assert data["sources"][0]["scope"] == "high_school_required"


class TestWithoutHits:
    def test_says_not_found_instead_of_inventing(self) -> None:
        """召回为空时必须说"未检索到"，**不得编造结论**（§5）。"""
        data = build_offline_answer(_FakeStore(()), "什么是超共轭效应")
        assert "未检索到" in data["text"]
        assert data["sources"] == []
        assert data["degraded"] is True

    def test_empty_result_is_not_an_error(self) -> None:
        """召回为空是正常结果，检索本身仍记为成功。"""
        data = build_offline_answer(_FakeStore(()), "问")
        assert data["tool_invocations"][0]["ok"] is True


class TestTruncation:
    def test_long_passage_is_truncated_with_marker(self) -> None:
        """超长片段须截断，**并显式标注**——静默截断会被误读为原文结束。"""
        long_text = "苯" * (MAX_PASSAGE_CHARS + 50)
        data = build_offline_answer(_FakeStore((_chunk(long_text),)), "问")
        assert "此处截断" in data["text"]
        # 正文里不应出现完整原文（长度上限生效）
        assert long_text not in data["text"]

    def test_short_passage_is_not_marked(self) -> None:
        """未截断的片段不该出现截断标记，否则提示本身变成噪音。"""
        data = build_offline_answer(_FakeStore((_chunk("苯酚具弱酸性。"),)), "问")
        assert "此处截断" not in data["text"]


class TestErrorPropagation:
    def test_retrieval_error_is_reraised(self) -> None:
        """检索失败**不得**被降级成"未找到"。

        两者语义相反：前者是故障，后者是知识库覆盖不足。
        混为一谈会让运维看不到索引坏掉，学生还会以为知识点不存在。
        """
        store = _FakeStore(error=RuntimeError("索引不可读"))
        with pytest.raises(RuntimeError, match="索引不可读"):
            build_offline_answer(store, "问")

    def test_passes_settings_through(self) -> None:
        """检索参数须透传，降级路径与工具路径用同一套阈值口径。"""
        store = _FakeStore((_chunk("原文"),))
        build_offline_answer(store, "问", top_k=2, threshold=0.35)
        assert store.calls == [{"query": "问", "top_k": 2, "threshold": 0.35}]
