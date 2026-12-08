# 联网补充来源接口（web-sources）

> 2026-12-08 合入 hyf `e15d900` 的联网检索能力，按工程规范拆分合入并重新定位口径。

## 1. 这个接口做什么、不做什么

`GET /api/v1/web-sources?query=<问题>` 按当前问题检索**可点击的在线参考来源**，供学生在问答界面自行核查。

**明确的能力边界**：

- **讲义仍是唯一教学依据**。本接口返回的在线条目**不参与答案生成**、不进入 `answer` 的证据链、不改变 `sources` 的 `review_status`。
- 它只是"补充参考"，定位类似课本末尾的延伸阅读链接，**不是权威判定**。
- 网络失败**不影响主问答**：接口返回 HTTP 200 + `live:false`，前端据此回退到本地讲义来源。

## 2. 为什么这样定位（联网核实依据）

1. **来源可靠性**：中文维基百科是开放编辑的百科，社区有快速修复机制，但准确性并非绝对保证；作为高中化学的"教学依据"不合适，作为"可点开的参考"可以。
2. **可访问性**：中文维基百科在大陆经常无法直接访问。接口用固定 HTTPS 端点 + 空代理（`ProxyHandler({})`），失败即降级，不会拖垮问答。
3. **教育合规**：教育部《中小学生生成式人工智能使用指南（2025 年版）》与北京市 2026 版实施导引均要求——AI 生成的教学内容须经教师审核把关，不得未经审查直接使用。因此**在线来源一律标为补充参考**，绝不冒充"已审核讲义"。

## 3. 接口契约

请求：

```
GET /api/v1/web-sources?query=乙醇的消去反应
```

成功（200）：

```json
{
  "query": "乙醇的消去反应",
  "sources": [
    {"title": "乙醇", "url": "https://zh.wikipedia.org/?curid=...", "snippet": "...", "provider": "中文维基百科"}
  ],
  "live": true,
  "message": "已根据当前问题联网更新"
}
```

失败/不可达（仍 200）：`sources: []`、`live: false`、`message: "在线知识来源暂时不可用"`。

契约模型见 `backend/app/api/models.py` 的 `WebSourceItem` / `WebSourceSearchResponse`；静态契约见 `docs/api/openapi.json`（13 端点 / 24 schema）。

## 4. 安全与实现要点

- **无 SSRF**：搜索端点固定为 `https://zh.wikipedia.org/w/api.php`，用户输入只作为 `srsearch` 查询参数经 `urlencode` 编码，不参与目标地址选择。
- **无代理继承**：`urllib.request.build_opener(ProxyHandler({}))`，避免本地教学机的浏览器代理把 Python 请求导向失效代理而白等超时。
- **HTML 去标签**：snippet 经正则去标签 + `html.unescape`，防止页面片段注入界面。
- **超时 6 秒**、最多 5 条；失败统一转 `WebSourceSearchError`，由路由转成 `live:false` 响应。

## 5. 测试与状态

- `backend/tests/api/test_web_sources.py`：用假 opener 覆盖成功、HTML 清洗、空结果、异常降级；不依赖真实外网。
- 合并时实测：`test_openapi_contract.py` + `test_web_sources.py` 共 19 项通过。

| 项目 | 状态 |
| --- | --- |
| 后端接口与契约 | 已交付·已实测 |
| 前端联网来源展示 | 见前端集成说明 |
| 作为教学依据 | 明确不作为·仅补充参考 |
