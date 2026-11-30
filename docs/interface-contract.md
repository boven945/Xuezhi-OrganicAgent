# 前后端逻辑接口基线

## 1. 文档性质

本文件定义前端、FastAPI 和 Agent 之间共享的逻辑语义，是**语义基线**而非实现清单。**字段的最终实现以 [`api/openapi.json`](api/openapi.json)（12 路径 / 22 schema / OpenAPI 3.1.0）、契约测试与本文档 §7 的映射为准**；本文中的字段名为语义名称，可能与 JSON 键名不同（例如逻辑"答复正文"在实现中是 `answer`/`explanation`，流式 `result` 事件使用 `explanation`，详见 §7）。本文保留实现前评审的历史结构，便于追溯字段语义的由来。

## 2. 交互操作

| 操作 | 发起方 | 逻辑输入 | 逻辑输出 |
| --- | --- | --- | --- |
| 提交教学问题 | Web → API | 文本、可选会话标识、用户选择的展示偏好 | 请求关联标识及处理中/完成状态 |
| 获取教学答复 | API → Web | 问题处理结果 | 机理文本、课程边界/不确定性、可追溯来源、可选分子视图、可选语音状态 |
| 取消或结束请求 | Web → API | 请求/任务标识 | 取消是否受理；已完成请求须保持幂等结果语义 |
| 执行工具调用 | Agent → MCP 工具 | allowlist 工具名、经过校验的 schema 参数、关联标识 | 结构化结果或受控工具错误 |
| 请求语音/数字人 | Agent/API → Fay 适配 | 已审核的讲解文本、允许的语音/展示参数 | 两阶段交付：`POST /api/v1/speak` 返回 `audio_id`/`audio_url`，`GET /api/v1/speak/{audio_id}` 取音频；数字人状态通过 `caps` 表达（H21 已定） |
| 请求反应机理动画 | Web → API | `reaction_id`、可选帧数与帧率 | `reaction-mechanism/v1` 逐帧数据（原子坐标 + 键状态 + 高亮）；未收录返回 `200 + ok=false`，RDKit 缺失返回 503 |

是否需要独立取消接口、任务状态查询或 Fay 回调，取决于最终传输架构。

## 3. 答复语义字段建议

| 字段 | 建议语义 | 约束 |
| --- | --- | --- |
| request_id | 单次请求的可观测关联标识 | 不得承载个人信息或凭据 |
| status | 处理中、完成、部分完成或失败 | 使用稳定枚举并定义状态迁移 |
| explanation | 面向学生的机理解释 | 标明适用范围和必要的不确定性 |
| sources | 知识来源列表 | 包含 source ID、标题、版本和定位；无来源时为空，不伪造 |
| chemistry | 可选结构/计算结果 | 区分解析、规则校验和模型推断结果 |
| visualization | 可选渲染数据 | 使用经版本化 schema 的结构化数据，不接受可执行代码 |
| speech | 可选语音/数字人状态 | 外部媒体不可用时可缺省或标记不可用，不影响 explanation |
| error | 失败/部分失败详情 | 包含稳定错误码和安全用户文案；不得泄露堆栈或密钥 |

具体 JSON 类型、必填规则、大小限制和 schema 版本需在 OpenAPI 契约中定义，并由前后端共享验证。

**同步与流式的答复字段不同名**（2026-11-28 登记，避免临时对接再次踩坑）：
同步 `POST /api/v1/ask` 返回 `answer`，流式 `POST /api/v1/ask/stream` 的
`result` 事件返回 `explanation`。产品代码两端本来一致（后端
`app/api/streaming.py` 发 `explanation`，前端 `src/api/stream.ts` 读
`explanation`），无需修改；临时或外部后端对接时若把 `answer` 塞进流式
`result`，前端会静默不渲染——不会报错，只会显示空白。

### 3.1 可视化数据的 schema 版本（F5 已回填）

`visualization` 与 `chemistry.viz_data` 的形状**不由 OpenAPI 约束**——
实测确认它在契约里是 `{"type": "object", "additionalProperties": true}`，
即**对内部 12 个字段零约束**。两者职责不同：

| 契约 | 管什么 | 位置 |
| --- | --- | --- |
| OpenAPI | HTTP 形状（端点、请求体、响应体） | `docs/api/openapi.json` |
| **可视化 schema** | **渲染数据形状**（原子表、键表、坐标） | `backend/app/chem/viz_schema.py` |

**当前版本**：`molecule-structure/v2`

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `schema` | string | 是 | 版本标识，`const` 为 `molecule-structure/v2` |
| `smiles` | string | 是 | 规范化后的 SMILES |
| `atom_count` | integer | 是 | 重原子数 |
| `bond_count` | integer | 是 | 键数 |
| `conformer` | enum | 是 | `ready` / `failed` |
| `conformer_note` | string | 是 | 面向学生的说明 |
| `atoms` | array | 否 | 化学视角原子表（不含显式氢） |
| `bonds` | array | 否 | 键表，`order` 为 float（芳香键 1.5） |
| `render_atoms` | array | 否 | 渲染视角原子表（含显式氢） |
| `render_bonds` | array | 否 | 渲染视角键表 |
| `coords` | array | 否 | `[x, y, z]`，单位 Å，**恰为 3 元组** |
| `has_explicit_hydrogens` | boolean | 否 | 是否已加显式氢 |

**必填与可选的划分依据**：`conformer: "failed"` 是**正常状态**
（坐标是增强信息，生成失败时学生仍应看到结构式与官能团），
故坐标相关字段**不能是必填**——否则失败路径无法表达。

**三条schema 检不出的风险**（必须人工评审）：

1. `radius` 单位是 Å——改成 nm 则 schema 仍匹配但球体大小全错。
2. `coords` 与 `render_atoms` 按索引一一对应——顺序不一致则原子会飘。
3. `order` 为 1.5 表示芳香键——改成整数枚举则苯环画不出交替单双键。

这三条登记在 `viz_schema.VIZ_SCHEMA_NOTES`，**与 schema 同处一个文件**，
避免"契约在、风险说明在别处"。

**升版规则**：删字段、改字段类型、改字段语义 → 必须升版；
加可选字段 → 可不升版（但要同步前端 `src/viz/types.ts`）。

### 3.2 反应机理动画的 schema（`reaction-mechanism/v1`，已实现）

端点 `POST /api/v1/reaction/mechanism`，返回体裹在 `data` 字段里
（沿用分子端点的 `ok` 信封风格）。

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `schema` | string | 是 | 版本标识，`reaction-mechanism/v1` |
| `reaction_id` | string | 是 | 与请求一致 |
| `name` | string | 否 | 反应名称，取自反应库，供前端直接展示 |
| `transition_note` | string | 否 | 教材口径的断键/成键叙述 |
| `highlight_note` | string | 否 | 提示学生关注哪些键/原子 |
| `frame_count` | integer | 是 | ≥ 2 |
| `fps` | integer | 是 | 1–60 |
| `atom_map` | object | 否 | 反应物原子 index → 产物原子 index |
| `frames` | array | 否 | 逐帧：`t` / `atoms` / `bonds` / `highlight_atoms` |

**坐标单位 Å**，与 `molecule-structure/v2` 一致——
两套可视化共用同一取景与半径表，混用单位会导致球体大小或取景错位。

**键状态 `state` 的语义基于"键的存在性"，不是键级**：

| 取值 | 含义 | opacity |
| --- | --- | --- |
| `intact` | 反应物与产物中都存在（键级可不变，也可降低） | 1 |
| `breaking` | 反应物中存在、产物中**完全消失** | 1 → 0 |
| `forming` | 产物中存在、反应物中没有 | 0 → 1 |

⚠️ **C=C→C–C 属于 `intact`，不是 `breaking`**：σ 键仍在，
只是 π 组分消失。该过程由 `order` 从 2 线性插值到 1 表现。
这条易错规则已由 `scripts/validate_reactions.py` 与测试双向锁定
（实测据此抓到过一处真实数据标注错误）。

**三条 schema 检不出的风险**（与 3.1 同理，须人工评审）：
`state` 判据用错会让动画方向相反；`opacity` 与 `order` 各自独立插值，
前者管显隐后者管键级，混用会导致"键还在但变淡"或反之；
坐标为一种可能构象（ETKDG 生成的**单一构象**），**不是真实反应轨迹**。

**错误语义**：`reaction_not_found` / `reaction_generation_failed` 走
`200 + ok=false`（学生的正常输入结果，不是服务故障）；
RDKit 不可用走 `503 + api_component_unavailable`。

## 4. 输入校验基线

- 仅接受 UTF-8 文本问题；限制字符数和请求体大小，实际阈值经性能与教学测试确定。
- 空文本、非法编码、格式错误、超频和不支持媒体输入应返回稳定且可理解的错误。
- 会话标识（如采用）应不可猜测、限期有效并与用户权限隔离。
- SMILES、反应条件或模型工具参数不能因出现在自然语言中而被默认信任；必须走各自 schema 和化学工具校验。
- 任何用户字段都不得用于拼接任意工具名、URL、文件路径或执行表达式。

## 5. 错误语义建议

实现应定义稳定的机器可读错误分类，至少覆盖：输入无效、超出课程/能力范围、模型不可用、知识检索不可用、化学结构无效/不支持、工具超时、速率限制、下游 Fay/TTS 不可用和内部错误。

错误响应需包含 request ID、可公开的简短说明及是否可重试（如适用）。内部堆栈只进入受控日志。部分失败应保留已成功的文本答案，并独立标明动画或语音未完成。

## 6. 兼容与版本策略

- 在实现前为 API 与可视化数据分别指定 schema 版本。
- 破坏性字段变更必须提升版本或提供兼容期，并同步更新前后端契约测试。
- 错误码、来源元数据和工具结果状态属于跨模块契约，变更需更新本文、OpenAPI 文件和回归测试。
- 本文不能替代机器可读 OpenAPI 文档；实现落地后应以经审查的 OpenAPI/schema 和契约测试为准。
