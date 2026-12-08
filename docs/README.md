# 项目文档

本目录按产品、架构、部署、知识治理、安全和接口基线组织项目文档。

> **文档口径（2026-10-05 统一）**
>
> 本仓库**已包含前后端完整源码**（`backend/app/` 57 个 Python 模块、
> `frontend/src/` 32 个 TS/Vue 模块）、测试与 Docker 编排。
> 各验证文档记录的都是**实跑结论**，不是计划。
> 模块数随迭代变化，以 `find backend/app -name '*.py' | wc -l` 与
> `find frontend/src \( -name '*.ts' -o -name '*.vue' \) | wc -l` 实测为准。
>
> 文档中仍标「目标设计」「未实现」「本机不可用」的条目，
> 是**确实尚未交付或受环境限制**的，请勿当作已交付能力对外描述。

| 文档 | 读者 | 用途 |
| --- | --- | --- |
| [竞赛 PPT 更新建议（2026-12）](ppt-update-2026-12.md) | 参赛队、教师、评审者 | 逐页说明新能力哪些可写进 PPT、必须保留的审核口径、哪些不能写 |
| [专项练习题库](exercise-bank.md) | 教师、开发、评审者 | 题库构成实测（80 手写 + 224 模板扩写）、与「习题」标签分工、待教师审核口径 |
| [联网补充来源接口](web-sources.md) | 开发、教师、评审者 | web-sources 端点的能力边界（仅补充参考、非教学依据）、契约、无 SSRF 与降级设计 |
| [从零搭建：一步步跑起整个项目](getting-started.md) | **第一次拿到仓库的人**、评审者 | 逐步命令：拿代码、装依赖、下模型、建索引、起服务、验收；含失败排查与后续导航 |
| [项目介绍（面向大众）](project-intro-public.md) | 评审者、演示观众、教师 | 三个卖点、实测数据、能力边界与现场演示顺序 |
| [AgentArts 初赛整体设计方案](agentarts-competition-design.md) | 评审者、参赛团队 | 赛题2 初赛设计文件：创意点、场景、编排、四条工作流、模型资产与演示脚本 |
| [赛题2 材料审阅与差距清单](agentarts-competition-review.md) | 参赛团队、答辩准备者 | 赛题覆盖与评审规则对照、工程事实核对、风险缺口与答辩自查依据 |
| [开发流程与分支规范](development-workflow.md) | 全体开发人员 | 模块划分、分支策略、提交与更新要求 |
| [产品范围与验收标准](product-scope.md) | 项目负责人、教师、测试人员 | 定义用户、范围、非目标及验收基线 |
| [需求基线文档](requirements-baseline.md) | 全体、评审专家 | 技术栈基线与硬约束、15 条功能需求、9 条非功能需求、验收门禁与追溯矩阵（v1.3） |
| [系统架构与组件职责](architecture.md) | 开发与架构人员 | 描述组件边界、数据流、运行模式和待定决策 |
| [部署与运维手册](deployment-operations.md) | 开发、部署与演示人员 | 环境准备、发布检查、故障处理和回滚要求 |
| [配置与部署清单](config-deployment-checklist.md) | 开发、部署与演示人员 | 逐键配置清单、三种失败语义、端口/卷、部署前后检查与故障速查 |
| [知识库内容治理](knowledge-base.md) | 教师、知识库维护者 | 来源准入、审核、索引构建、评估和撤回流程 |
| [依赖选型实测记录](dependency-notes.md) | 开发与运维 | 版本约束的 PyPI 实测依据、未锁定阻塞项与复核方式 |
| [Python 版本升级评估](python-version-evaluation.md) | 项目负责人、开发 | 3.10 与 3.12 的依赖兼容性实测对比与基线选型建议 |
| [H1/H3 核查结论](h1-h3-verification.md) | 开发与运维 | conda rdkit 与 chromadb 的实测核查，含前次误判更正 |
| [3.12 环境安装验证报告](py312-install-verification.md) | 开发与运维 | Python 3.12 venv 中的依赖安装实测结果与发现的文档缺陷 |
| [化学引擎实现与验证状态](chem-engine-verification.md) | 开发、化学审核者 | backend-chem 模块的实现范围、验证状态与未实跑项 |
| [模型适配层实现与验证状态](llm-adapter-verification.md) | 开发 | backend-llm 的 API 依据、实现范围与验证结果 |
| [本地 qwen 推理运行时](local-qwen-runtime.md) | 开发、部署与演示人员 | 默认本地模型底座的权重位置、运行时版本要求、启动与工具调用验证 |
| [Agent 编排层实现与验证状态](agent-dispatcher-verification.md) | 开发 | backend-agent 的工具白名单、调度层与 LangChain 协议契约 |
| [知识检索层实现与验证状态](rag-verification.md) | 开发、教师 | backend-rag 的准入治理与中文 embedding 限制 |
| [中文嵌入模型验证报告](embedding-model-verification.md) | 开发、教师 | bge-small-zh 选型依据与中文检索质量实测 |
| [知识检索工具接入验证](agent-knowledge-tool-verification.md) | 开发、教师 | RAG 接入 Agent 的工具契约、失败语义与端到端验证 |
| [知识数据层实现与验证](knowledge-base-implementation.md) | 开发、教师 | 教材切分依据、版权边界与检索质量实测 |
| [有机化学自编讲义验证](organic-corpus-verification.md) | 开发、教师 | 41 条语料的课标依据、易错点梳理与检索实测 |
| [开发留痕 2026-10](development-log-2026-10.md) | 全体 | 首批模块实施记录：被推翻的判断、环境约束、失误清单 |
| [接口契约实现与实测](interface-contract-verification.md) | 开发、前端 | API 网关实现、实测到的框架行为差异、SSE 契约与安全设计 |
| [Agent 流式与来源验证](agent-streaming-verification.md) | 开发、前端 | 逐 token 流与结构化 sources 的实现、实测依据与三个陷阱 |
| [官能团 SMARTS 精度修正](chem-smarts-verification.md) | 开发、教师 | 醇羟基与酚羟基的拆分依据、16 个结构实测与三种写法的对比 |
| [本机运行指南](local-run-guide.md) | 全体 | 一条命令启动、环境自检、本机与容器的能力差异 |
| [容器化运行与错误文案补齐](container-runtime-verification.md) | 开发、运维 | 用容器绕开应用控制策略的实测、外部方案的三处冲突、错误文案缺陷的发现与修复 |
| [语音模块实现与验证](speech-module-verification.md) | 开发、运维 | Edge-TTS 与 Fay 数字人接入、源码级契约核实、降级设计、三个被测试抓出的缺陷 |
| [前端实现与实测](frontend-verification.md) | 开发、前端 | Vue 3 工程结构、SSE 客户端的三处实测行为、降级呈现与端到端验证 |
| [3D 分子可视化](frontend-viz-verification.md) | 开发、教师 | 球棍/填充/线框三视图、后端数据补齐、Three.js 与 Molstar 的选型依据 |
| [反应机理 3D 可视化方案](reaction-mechanism-viz-plan.md) | 开发、教师 | 断键/成键动画的设计基线、渲染引擎取舍（D-R1）与接口契约草案 |
| [反应机理 3D 可视化模块](reaction-mechanism-viz-module.md) | 开发、教师 | 帧生成与键状态语义、播放器复用取舍、Agent 联动与降级矩阵 |
| [反应机理 3D 可视化更新规划](reaction-mechanism-viz-update-plan.md) | 开发 | 模块登记、文档同步顺序、P1–P6 阶段划分与待办清单 |
| [习题模块](quiz-module.md) | 开发、教师 | 题目数据模型、判分口径与练习流程 |
| [torch 移除方案评估](h8-torch-removal-evaluation.md) | 项目负责人、开发 | 云端模式是否移除 sentence-transformers 以避免 torch 的权衡分析 |
| [无模型降级作答](offline-fallback.md) | 开发、运维、教师 | 模型不可用时以知识库原文作答；就绪语义、越界拒答与实测门槛 |
| [体验测试报告](ux-report-2026-10-26.md) | 开发、教师 | 真实页面体验问题清单（P0/P1/P2）、复现步骤与修复建议 |
| [安全与隐私基线](security-privacy.md) | 项目负责人、开发与运维 | 数据最小化、密钥、工具安全和事件响应要求 |
| [前后端逻辑接口基线](interface-contract.md) | 前后端与 Agent 开发人员 | 实现前统一语义；后续由 OpenAPI 和契约测试定稿 |
| [决策登记表](decision-register.md) | 项目负责人、开发与运维 | 集中登记未决事项、实测缺口与文档回填项 |

## 文档维护规则

- 每个模块的开发、更新在独立分支上进行，规则见[开发流程与分支规范](development-workflow.md)。
- 发布能力前，应将目标描述更新为经测试和验收的实际行为。
- API、配置键、端口、模型标识和运维目标只记录经实现或服务方文档确认的值。
- 内容范围、模型、依赖、数据来源或外部服务发生变化时，更新相关文档并保留评审记录。
- 将未决事项显式登记为待决策，不使用猜测值填充生产配置；统一登记在[决策登记表](decision-register.md)。
- 模块行为变化时同步更新对应文档，不留"代码已改、文档未改"的中间状态。
