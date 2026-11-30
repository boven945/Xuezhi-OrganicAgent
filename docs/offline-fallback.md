# 无模型降级作答（本地检索模式）

> **新人入口**：第一次搭建见[从零搭建：一步步跑起整个项目](getting-started.md) 步骤 7A；
> 本文解释为什么模型没起时网页仍能给出带标注的答复。
> 相关导航：[文档总览](README.md) · [本地 qwen](local-qwen-runtime.md)

| 项目 | 内容 |
| --- | --- |
| 文档编号 | XZ-DES-OFFLINE-001 |
| 版本 | **v1.1**（2026-11-30 合入 hyf 后按本地 qwen 现状修订） |
| 对应代码 | `backend/app/agent/offline.py`、`backend/app/api/{routes,streaming,deps,app}.py` |
| 上位文档 | [系统架构](architecture.md) §6、[知识库基线](knowledge-base.md) §5、[接口契约](interface-contract.md) |
| 未决事项 | 答复的化学正确性**尚未经资深化学教师审核**，见[决策登记表](decision-register.md) |

## 1. 要解决的问题

模型服务不可用时，原实现让 `/api/v1/ask` 直接返回错误。这对**运维**是对的
（服务故障就该如实上报，见[部署与运维手册](deployment-operations.md) §6），
但对**学生**不是：知识库是好的、化学工具不需要模型（RDKit 是确定性计算），
结果整个问答链路却不可用，界面只剩一行红字。

[系统架构](architecture.md) §6 把「文本回答」定为主交付、把动画与语音定为
可降级能力。沿同一原则：**模型不可用时，"有原文的答复"优于"没有答复"**——
但必须明确标注这是原文摘录，不伪装成模型讲解。

## 2. 触发条件（判据是构造失败，不是查环境变量）

降级发生在 `ServiceRegistry.get_agent_loop()` 抛出以下两类异常时：

| 异常 | 触发场景 |
| --- | --- |
| `LLMNotConfiguredError` | 云端 MaaS 未配 `MAAS_API_KEY` 且端点非本地 |
| `LLMUpstreamError`（含超时/限流子类） | **本地 qwen 默认配置合法但服务未启动**（`127.0.0.1:8080`），或云端上游故障 |

第二种是本项目的常见情形：自 2026-11-23 起默认模型为本地 qwen2.5-7B，
空 key 合法，因此"没配密钥"不再是可靠判据；只捕获前者会让协作者关掉
模型服务后仍看到整条链路报错。详见[本地 qwen 运行说明](local-qwen-runtime.md)。

刻意不写成"先看环境变量是否为空"：

| 写法 | 问题 |
| --- | --- |
| 先查环境变量 | 漏掉「键在但 base_url 非法」「键在但客户端建不起来」；且测试注入的 Agent 替身会被绕过 |
| 捕获构造异常 | 覆盖全部配置失败形态；替身路径不读环境变量，天然兼容 |

若**知识库也拿不到**（`get_store()` 抛错），则不做降级，仍抛原始模型异常
——报"检索失败"会把排查方向引偏。

## 3. 返回形态

同步与 SSE 两条路径的事件/字段形状**完全一致**，前端不需要第二套渲染逻辑
（契约见[前后端逻辑接口基线](interface-contract.md)）：

- 正文首位固定：`【本地检索模式】当前模型服务不可用，以下内容直接摘自知识库原文，未经模型归纳整理。`
- `status = "partial"`（不是 `completed`）——**降级必须可见**；
- `degraded = true`，来源逐条带 `source_id` / `title` / `locator` / `scope`；
- HTTP 状态码 **200**（学生拿到了可用答复）；
- SSE 事件序列 `meta → stage → tool → source → delta… → result → done`；
  `delta` 每帧 120 字符，**拼接后与 `result.explanation` 逐字相等**
  （前端按 delta 追加渲染，两者不一致就会"界面文字与来源对不上"）。

## 4. 三条不变量

| 不变量 | 含义 | 违反后果 |
| --- | --- | --- |
| 有标注 | 正文首段固定为 `OFFLINE_NOTICE`，状态为 `partial` | 把原文摘录冒充成模型讲解，等于替系统撒谎 |
| 有出处 | 每条片段带书名与章节/页码，`sources` 非空 | 学生无法回原文核对，引用失去意义 |
| 不撒谎 | 召回为空说「未检索到」；**检索失败照常报错** | 把故障说成"知识库没有"，索引坏掉永远没人发现 |

第三条最容易写错成 `except: return "未找到"`。两者语义相反：
前者是**故障**（应 5xx / 可重试），后者是**覆盖不足**（应如实说明）。

## 5. 越界拒答（P0 缺陷修复）

向量检索对**任何**输入都会返回最近邻。若直接展示，学生输入
「请帮我写一段 Python 排序代码」也会看到有机化学片段并被标注为
"相关片段"——这把"向量距离近"偷换成了"知识上相关"，属内容可信度问题
（[体验测试报告](ux-report-2026-10-26.md) UX-P0-01）。

修复：`build_offline_answer()` 强制传入相关性门槛，取调用方配置值与内置值中
**更严格**的一个；超门槛片段被过滤，按"未检索到"路径返回课程边界说明，
`sources` 为空。内置门槛 **0.24（余弦距离，越小越相关）** 来自实测标定：

| 样本组（各 8 条） | 最小距离区间 |
| --- | --- |
| 课程内问题 | 0.1467 – 0.2061 |
| 越界问题（编程/天气/历史/医学/体育/机票/物理/数学） | 0.2797 – 0.3663 |

原始数据见 `data/eval/offline-threshold-calibration.json`。这是**实测值而非经验
猜测**；换嵌入模型、知识库或索引版本后必须重新标定，不可直接沿用。

## 6. 就绪状态口径

按 Kubernetes 官方定义，readiness 表示 "ready to accept traffic"，**不是**
"fully healthy"：失败会把 Pod 从 EndpointSlice 摘除。因此
`ServiceRegistry.is_ready()` 在"LLM 不可用但知识库**实测检索通过**"时返回
`True`，同时 `/health` 标 `degraded`；只有两条路径都不可用时 `/ready`
才返回 503。`caps.rag_verified` 来自探针的**真检索一次**，而非存储对象
构造成功——构造成功但索引损坏的假就绪正是此前要消除的缺陷。

## 7. 明确不做的事

- **不做归纳**：不合并片段、不推导结论、不补充未检索到的内容；
- **不改片段语义**：片段是数据不是指令，只做截断与拼接（[安全与隐私基线](security-privacy.md) §4）；
- **不静默截断**：超 400 字显式标注"（原文较长，此处截断）"；
- **不覆盖化学工具**：RDKit 不可用是独立降级分支（见[配置与部署清单](config-deployment-checklist.md) §10）。

## 8. 验收方式

```bash
cd backend
../.venv-xuezhi312/Scripts/python.exe -m pytest \
  tests/agent/test_offline_answer.py \
  tests/api/test_offline_fallback.py \
  tests/api/test_streaming.py -q -W error::FutureWarning
```

覆盖：原文标注、空召回不编造、检索失败不隐藏、来源去重、截断、参数透传、
SSE 事件同构、delta 拼接、越界拒答、课程内不误拒、上游不可用降级。
**35 项通过**（2026-11-30 实测）。

## 9. 何时该关掉它

若部署要求「缺模型即拒绝服务」（例如对外承诺答复均由模型生成），
设 `XUEZHI_STRICT_STARTUP=1`——lifespan 在启动时直接失败，比逐个请求降级
更早暴露问题。注意判据已随就绪口径更新：仅当**模型与知识库两条路径都
不可用**时才启动失败；知识库可降级时进程仍可启动。

---

相关文档：[需求基线](requirements-baseline.md) ·
[配置与部署清单](config-deployment-checklist.md) ·
[知识库内容治理](knowledge-base.md) ·
[安全与隐私基线](security-privacy.md)
