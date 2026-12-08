"""面向学习界面的轻量联网知识来源检索。

当前使用 MediaWiki Action API 搜索中文维基百科。搜索端点固定，用户输入
只作为查询参数编码，不参与目标地址选择，因此不会形成 SSRF。联网失败时
返回可诊断的失败状态，由前端回退到本地知识库来源，不影响主问答流程。
"""

from __future__ import annotations

import html
import json
import re
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

WIKIPEDIA_API = "https://zh.wikipedia.org/w/api.php"
USER_AGENT = "XuezhiOrganicAgent/1.0 (high-school chemistry education)"
_TAG_RE = re.compile(r"<[^>]+>")
_SPACE_RE = re.compile(r"\s+")
_QUESTION_WORD_RE = re.compile(r"请问|为什么|为何|怎么样|如何|怎么|能不能|是否|是什么|哪些|哪种|什么")
_PUNCTUATION_RE = re.compile(r"[，。！？、；：,.!?;:（）()\[\]{}]")


class WebSourceSearchError(RuntimeError):
    """上游检索不可用或返回了无效数据。"""


def _plain_text(value: Any, limit: int) -> str:
    text = html.unescape(_TAG_RE.sub("", str(value or "")))
    return _SPACE_RE.sub(" ", text).strip()[:limit]


def _search_terms(question: str) -> str:
    """把自然语言问句压缩成更适合站内搜索的化学关键词。"""

    text = _QUESTION_WORD_RE.sub(" ", question)
    text = text.replace("氧化为", "氧化 ").replace("转化为", "转化 ")
    text = _PUNCTUATION_RE.sub(" ", text)
    return _SPACE_RE.sub(" ", text).strip() or question


def search_web_sources(query: str, *, limit: int = 3, timeout: float = 6.0) -> list[dict[str, str]]:
    """按问题搜索可点击的在线知识来源。"""

    clean_query = _SPACE_RE.sub(" ", query).strip()[:200]
    if not clean_query:
        return []

    search_query = _search_terms(clean_query)
    params = urllib.parse.urlencode(
        {
            "action": "query",
            "list": "search",
            "srsearch": search_query,
            "format": "json",
            "utf8": "1",
            "srlimit": max(1, min(limit, 5)),
        }
    )
    request = urllib.request.Request(
        f"{WIKIPEDIA_API}?{params}",
        headers={"Accept": "application/json", "User-Agent": USER_AGENT},
        method="GET",
    )

    try:
        # 不继承系统代理：本地教学机常设置只对浏览器有效的代理，Python
        # 继承后会白等到超时。固定 HTTPS 端点可安全直接连接。
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(request, timeout=timeout) as response:  # noqa: S310 - 固定可信端点
            payload = json.loads(response.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError) as exc:
        raise WebSourceSearchError("在线知识来源暂时不可用") from exc

    raw_results = payload.get("query", {}).get("search", [])
    if not isinstance(raw_results, list):
        raise WebSourceSearchError("在线知识来源返回格式异常")

    results: list[dict[str, str]] = []
    for item in raw_results:
        if not isinstance(item, dict):
            continue
        title = _plain_text(item.get("title"), 160)
        page_id = item.get("pageid")
        if not title or not isinstance(page_id, int):
            continue
        results.append(
            {
                "title": title,
                "url": f"https://zh.wikipedia.org/?curid={page_id}",
                "snippet": _plain_text(item.get("snippet"), 240),
                "provider": "中文维基百科",
            }
        )
    return results
