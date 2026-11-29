# 无模型降级作答（本地检索模式）

## 1. 要解决的问题

`MAAS_API_KEY` 缺失时，原实现让 `/api/v1/ask` 直接返回
503 `llm_not_configured`。这个行为对**运维**是对的（配置缺失就该快速失败，
见 [部署与运维手册](deployment-operations.md) §6），但对**学生**不是：

- 知识库通常是好的（本机实测索引 41 chunks、检索命中正常）；
- 化学工具不需要模型（RDKit 是确定性计算）；
- 结果却是整个问答链路不可用，界面上只有一行红字。

[系统架构](architecture.md) §6 把「文本回答」定为主交付、把动画与语音定为
可降级能力。沿同一原则：**模型不可用时，"有原文的答复"优于"没有答复"**。

## 2. 触发条件（判据是构造失败，不是查环境变量）

降级发生在 `ServiceRegistry.get_agent_loop()` 抛
`LLMNotConfiguredError` 之时。刻意不写成"先看 `MAAS_API_KEY` 是否为空"：

| 写法 | 问题 |
| --- | --- |
| 先查环境变量 | 漏掉「键在但 base_url 非法」「键在但客户端建不起来」；且测试注入的 Agent 替身会被绕过 |
| 捕获构造异常 | 覆盖全部配置失败形态；替身路径不读环境变量，天然兼容 |

若**知识库也拿不到**（`get_store()` 抛错），则不做降级，仍抛原始缺配置异常
——报"检索失败"会把排查方向引偏。

## 3. 返回形态

### 3.1 同步 `/api/v1/ask`

```json
{
  "status": "partial",
  "explanation": "【本地检索模式】当前未配置模型服务（MAAS_API_KEY），以下内容直接摘自知识库原文，未经模型归纳整理。\n\n针对「苯酚的酸性为什么比碳酸弱？」，知识库检索到 4 条相关片段，其中前 3 条如下：\n\n1. 《高中有机化学自编讲义》 · 第三章 / 第二节 醇 酚\n...",
  "sources": [{"source_id": "organic-handbook-001", "title": "…", "locator": "…", "version": "…", "review_status": "unknown"}],
  "tool_invocations": [{"tool": "search_knowledge", "ok": true, "error_code": null}],
  "steps": 1
}
```

- HTTP 状态码 **200**（学生拿到了可用答复）；
- `status` 为 `partial`，不是 `completed`——**降级必须可见**；
- 字段与正常路径完全一致，前端不需要第二套渲染逻辑
  （契约见 [前后端逻辑接口基线](interface-contract.md)）。

### 3.2 流式 `/api/v1/ask/stream`

事件序列与正常路径同构：`meta → stage → tool → source → delta… → result → done`。

- `stage.stage = "retrieval"`，`message = "未配置模型服务，改为直接检索知识库"`；
- `delta` 按 120 字符分块推送，**拼起来等于 `result.explanation`**；
- `result.status = "partial"`。

## 4. 三条不变量

| 不变量 | 含义 | 违反后果 |
| --- | --- | --- |
| 有标注 | 正文首段固定为 `OFFLINE_NOTICE` | 把原文摘录冒充成模型讲解，等于替系统撒谎 |
| 有出处 | 每条片段带书名与章节/页码，`sources` 非空 | 学生无法回原文核对，引用失去意义 |
| 不撒谎 | 召回为空说「未检索到」；**检索失败照常报错** | 把故障说成"知识库没有"，索引坏掉永远没人发现 |

第三条最容易写错成 `except: return "未找到"`。两者语义相反：
前者是**故障**（应 5xx / 可重试），后者是**覆盖不足**（应如实说明）。

## 5. 明确不做的事

- **不做归纳**：不合并片段、不推导结论、不补充未检索到的内容。
  那正是模型的职责，本路径没有资格代劳。
- **不改 `/ready` 语义**：仍为 503（k8s 约定：未就绪不接流量）。
  「能降级作答」与「完整就绪」是两件事，混在一起会让编排误判。
- **不改变 `/health`**：`llm.ready=false` 如实保留，故障不被掩盖。
- **不覆盖化学工具**：RDKit 不可用仍是独立的降级分支（见
  [配置与部署清单](config-deployment-checklist.md) §10）。

## 6. 实测记录（2026-10-26，本机）

| 项 | 结果 |
| --- | --- |
| `POST /api/v1/ask`（缺密钥） | 200，`status=partial`，命中 4 条片段、展示 3 条 |
| 首次请求耗时 | 14.0 s（嵌入模型冷加载）；第二次 0.011 s |
| 流式事件 | `meta/stage/tool/source/delta×N/result/done`，无 `error` |
| 前端页面 | 不再出现红色错误条，正文与来源正常渲染 |

## 7. 验收方式

```bash
python -m pytest backend/tests/agent/test_offline_answer.py -q
python -m pytest backend/tests/api/test_offline_fallback.py -q
```

- `test_offline_answer.py`（12 例）：标注、去重、截断、空召回、异常透传；
- `test_offline_fallback.py`（4 例）：同步 200/partial、空召回仍作答、
  检索失败报 503 `rag_index_not_ready`、SSE 的 `delta` 拼接等于正文。

## 8. 何时该关掉它

若部署要求「缺模型即拒绝服务」（例如对外承诺答复均由模型生成），
把 `XUEZHI_STRICT_STARTUP=1` 打开即可——lifespan 会直接让进程启动失败，
比"逐个请求降级"更早暴露配置问题。此时本降级路径不会被触发。

---

相关文档：[需求基线](requirements-baseline.md) ·
[配置与部署清单](config-deployment-checklist.md) ·
[知识库内容治理](knowledge-base.md) ·
[安全与隐私基线](security-privacy.md)
