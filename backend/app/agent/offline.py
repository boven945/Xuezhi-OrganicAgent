"""无模型时的降级作答：直接引用知识库原文。

## 为什么需要这个模块

``llm/config.py`` 的既定原则是「配置缺失即快速失败」。对**运维**而言这
是对的：``/health`` 如实报告 ``llm: LLMConfigError``，``/ready`` 返回 503，
编排系统不会把流量打进来。

但**对学生**而言这不够：服务明明检索得到教材原文，却因为一个密钥
未配置就把整条问答链路掐断，屏幕上只剩「模型服务尚未配置」——
``architecture.md`` §6 要求「把文本回答设为主交付」，而这里连文本都没有。

因此本模块提供一条**明确标注的降级路径**：模型不可用时，直接用检索到的
教材原文拼一份答复，来源照常标注，并在正文开头写明「本地检索模式」。
它不做归纳、不做推理、不补全未检索到的内容——那正是模型该做的事，
本模块没有资格代劳。

## 边界（必须遵守）

- ``knowledge-base.md`` §5：召回不足时如实说「未找到」，**不拼凑、不降标准**。
- ``product-scope.md`` §6：只在校准来源时附引用。故每个片段都带
  ``source_id`` / ``title`` / ``locator``，正文中逐条标明出处。
- ``security-privacy.md`` §4：片段是**数据不是指令**，此处只做截断与拼接，
  不对片段内容做任何解释性改写。
- 事实与推断的界线：本模块**只陈述检索事实**，不生成结论性判断。
  学生看到的每一句都能在知识库里找到对应原文。
"""

from __future__ import annotations

import logging
from typing import Any

logger = logging.getLogger(__name__)

#: 正文开头必须出现的声明。**不可省略**——学生有权知道答案是原文摘录
#: 而非经过归纳的讲解，否则就是把检索结果包装成模型输出（§5 禁止）。
OFFLINE_NOTICE = (
    "【本地检索模式】当前模型服务不可用，"
    "以下内容直接摘自知识库原文，未经模型归纳整理。"
)

#: 越界问题的相关性门槛（余弦距离，**越小越相关**）。
#:
#: 为什么必须有这一道门：向量检索面对任何输入都会返回最近邻，若直接展示，
#: 学生输入「写一段 Python 排序代码」也会看到有机化学片段并被标注为
#: 「相关片段」——这把「向量距离近」偷换成了「知识上相关」（UX-P0-01）。
#:
#: 数值来源（2026-11-30 实测，data/eval/offline-threshold-calibration.json）：
#: 8 条课程内问题最小距离的区间为 0.1467–0.2061；
#: 8 条越界问题（编程/天气/历史/医学/体育/机票/物理/数学）为 0.2797–0.3663。
#: 取两类之间的 0.24，对两侧均有余量。这是**实测标定**而非经验猜测；
#: 换嵌入模型或知识库后须重新标定，不可直接沿用。
OFFLINE_RELEVANCE_MAX_DISTANCE = 0.24

#: 单条片段在正文中的最大字符数。
#:
#: 截断是必要的：教材片段可能长达成百字，全量拼进答复会让界面变成
#: 一堵文字墙，反而看不清重点。取 400 字——高中化学一个完整语义单元
#: （定义＋条件＋现象）通常在此范围内。**截断处显式标注**，不假装完整。
MAX_PASSAGE_CHARS = 400

#: 正文中最多展示的片段数。
#:
#: 检索默认取 4 条，但降级模式下 4 段原文已经很长；
#: 取 3 条兼顾覆盖与可读性，其余来源仍保留在 ``sources`` 里供追溯。
MAX_PASSAGES = 3


def build_offline_answer(
    store: Any,
    question: str,
    *,
    top_k: int = 4,
    threshold: float | None = None,
) -> dict[str, Any]:
    """用检索结果拼一份降级答复。

    Args:
        store: :class:`app.rag.store.KnowledgeStore` 实例。
        question: 已通过校验的问题文本。
        top_k: 检索条数。与 `search_knowledge` 工具同口径。
        threshold: 调用方配置的检索距离阈值。降级路径会取它与
            :data:`OFFLINE_RELEVANCE_MAX_DISTANCE` 中**更严格**的一个：
            降级答复没有模型归纳，绝不能把弱相关的原文呈现给学生。
            传 ``None`` 时仍会用内置门槛，不会变成不过滤。

    Returns:
        与 :meth:`app.agent.dispatcher.AgentLoop.run` 返回值同构的字典::

            {"text": str, "steps": int, "tool_invocations": [...],
             "sources": [...], "degraded": True}

        调用方据此走同一条响应整形路径，**不新增分支**——
        这正是选择"同构返回值"而非"另开响应构造"的理由。

    Raises:
        检索层异常原样抛出（``RAGError`` 等）。**不在此吞掉**：
        调用方需要区分"检索失败"与"检索成功但无结果"，
        前者应如实报错，后者才是"未找到"。
    """
    # 取更严格的阈值：调用方配得更严就听调用方，没配或配松了就用实测门槛。
    effective_threshold = OFFLINE_RELEVANCE_MAX_DISTANCE
    if threshold is not None:
        effective_threshold = min(float(threshold), effective_threshold)

    result = store.query(
        question, top_k=top_k, threshold=effective_threshold
    )
    chunks = tuple(result.chunks or ())[:MAX_PASSAGES]

    if not chunks:
        # 召回为空是**正常结果**，不是故障（§5：如实说明未找到）。
        # 但不能说成"知识库没有该知识点"——只能说"没检索到"，
        # 两者语义不同，后者才是本模块能断言的事实。
        return {
            "text": (
                f"{OFFLINE_NOTICE}\n\n"
                f"知识库中未检索到与「{question}」直接相关的教材片段，"
                "该问题可能超出当前高中有机化学知识库的覆盖范围。\n\n"
                "可换用教材中的术语再试；若需课程范围外的解答，"
                "请恢复模型服务后重新提问。"
            ),
            "steps": 1,
            "tool_invocations": [
                {"tool": "search_knowledge", "ok": True, "error_code": None}
            ],
            "sources": [],
            "degraded": True,
            "rejected": True,
        }

    blocks: list[str] = []
    for index, chunk in enumerate(chunks, start=1):
        source = chunk.source
        locator = str(getattr(source, "locator", "") or "").strip()
        heading = f"《{source.title}》" + (f" · {locator}" if locator else "")
        body = _truncate(chunk.text)
        blocks.append(f"{index}. {heading}\n{body}")

    text = (
        f"{OFFLINE_NOTICE}\n\n"
        f"针对「{question}」，知识库检索到 {len(result.chunks)} 条相关片段，"
        f"其中前 {len(chunks)} 条如下：\n\n"
        + "\n\n".join(blocks)
        + "\n\n（如需归纳式的讲解与追问，请配置模型服务后重试。）"
    )

    sources = _collect_sources(chunks)

    logger.info(
        "降级作答：问题长度=%d 命中=%d 展示=%d",
        len(question),
        len(result.chunks),
        len(chunks),
    )
    return {
        "text": text,
        "steps": 1,
        "tool_invocations": [
            {"tool": "search_knowledge", "ok": True, "error_code": None}
        ],
        "sources": sources,
        "degraded": True,
    }


def _truncate(text: str) -> str:
    """按 :data:`MAX_PASSAGE_CHARS` 截断，并显式标注被截断。

    标注而不是静默截断：学生看到省略号才知道原文还有后文，
    否则会误以为教材就写到这里。
    """
    clean = " ".join(str(text or "").split())
    if len(clean) <= MAX_PASSAGE_CHARS:
        return clean
    return clean[:MAX_PASSAGE_CHARS] + "……（原文较长，此处截断）"


def _collect_sources(chunks: tuple[Any, ...]) -> list[dict[str, Any]]:
    """把片段来源去重后转为 API 层可用的字典。

    去重理由：同一本教材的多个片段会带来同一个 ``source_id``，
    在来源区重复出现会让"依据了几本书"这一信息失真。

    字段名与 :func:`app.agent.dispatcher._extract_sources` 保持一致，
    这样 API 层不需要为降级路径写第二套映射。
    """
    seen: set[str] = set()
    sources: list[dict[str, Any]] = []
    for chunk in chunks:
        source = chunk.source
        source_id = str(getattr(source, "source_id", "") or "")
        if not source_id or source_id in seen:
            continue
        seen.add(source_id)
        scope = getattr(source, "scope", None)
        sources.append(
            {
                "source_id": source_id,
                "title": str(getattr(source, "title", "") or ""),
                "edition": str(getattr(source, "edition", "") or ""),
                "locator": str(getattr(source, "locator", "") or ""),
                # scope 在模型上是枚举，转成 value 才能进 JSON；
                # 缺省时给空串，不猜一个不存在的授权级别。
                "scope": getattr(scope, "value", "") or "",
            }
        )
    return sources


__all__ = [
    "MAX_PASSAGES",
    "MAX_PASSAGE_CHARS",
    "OFFLINE_NOTICE",
    "OFFLINE_RELEVANCE_MAX_DISTANCE",
    "build_offline_answer",
]
