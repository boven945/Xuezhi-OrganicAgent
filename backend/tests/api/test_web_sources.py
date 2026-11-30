"""联网知识来源检索的行为测试。"""

from __future__ import annotations

import io
import json
import urllib.error

import pytest

from app.api import routes
from app.api.web_sources import WebSourceSearchError, search_web_sources


class _Response(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *_args):
        self.close()


def test_search_builds_clickable_sources_and_strips_html(monkeypatch) -> None:
    payload = {
        "query": {
            "search": [
                {
                    "title": "苯酚",
                    "pageid": 275133,
                    "snippet": '<span class="searchmatch">苯酚</span>具有弱酸性。',
                }
            ]
        }
    }
    monkeypatch.setattr(
        "urllib.request.build_opener",
        lambda *_args, **_kwargs: type(
            "FakeOpener",
            (),
            {"open": lambda _self, *_a, **_kw: _Response(json.dumps(payload).encode())},
        )(),
    )

    results = search_web_sources("苯酚为什么有酸性")

    assert results == [
        {
            "title": "苯酚",
            "url": "https://zh.wikipedia.org/?curid=275133",
            "snippet": "苯酚具有弱酸性。",
            "provider": "中文维基百科",
        }
    ]


def test_search_converts_network_failure(monkeypatch) -> None:
    def fail(*_args, **_kwargs):
        raise urllib.error.URLError("offline")

    monkeypatch.setattr(
        "urllib.request.build_opener",
        lambda *_args, **_kwargs: type("FakeOpener", (), {"open": fail})(),
    )
    with pytest.raises(WebSourceSearchError, match="暂时不可用"):
        search_web_sources("乙醇氧化")


def test_route_reports_live_results(monkeypatch) -> None:
    monkeypatch.setattr(
        routes,
        "search_web_sources",
        lambda _query: [
            {
                "title": "乙醇",
                "url": "https://example.test/ethanol",
                "snippet": "乙醇的性质",
                "provider": "测试来源",
            }
        ],
    )

    result = routes.web_sources("乙醇的性质")

    assert result.live is True
    assert result.query == "乙醇的性质"
    assert result.sources[0].title == "乙醇"


def test_route_degrades_without_breaking_question(monkeypatch) -> None:
    def fail(_query):
        raise WebSourceSearchError("在线知识来源暂时不可用")

    monkeypatch.setattr(routes, "search_web_sources", fail)
    result = routes.web_sources("酯化反应")

    assert result.live is False
    assert result.sources == []
    assert "暂时不可用" in result.message
