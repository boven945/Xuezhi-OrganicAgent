/**
 * 后端接口契约的 TypeScript 镜像。
 *
 * ## 这里的每个字段都必须与后端一致
 *
 * 权威来源是 `backend/app/api/models.py`，本文件由
 * `docs/interface-contract-verification.md` 记录的实测OpenAPI 导出核对而来。
 * **不得凭印象增删字段**——后端加字段而此处不加，TypeScript 不会报错，
 * 只会静默丢数据；此处加而后端没有，则运行时得到 `undefined`。
 *
 * 核对方式（后端可跑时）：
 *
 * ```bash
 * PYTHONPATH=backend python -c "
 *   import json
 *   from app.api.app import create_app
 *   print(json.dumps(create_app().openapi()['components']['schemas'], ensure_ascii=False))
 * "
 * ```
 */

/** 请求状态。枚举值取自 `app.api.models.RequestStatus`。 */
export type RequestStatus = 'processing' | 'completed' | 'partial' | 'failed'

/**
 * 来源定位类型。
 *
 * 用枚举而非自由文本是后端的设计意图（见 `SourceLocator` 的 docstring）：
 * 前端可据此决定渲染方式——页码与章节号的排版不同。
 */
export type SourceLocatorKind = 'section' | 'page' | 'chapter' | 'unknown'

/** 单条知识来源。 */
export interface SourceItem {
  source_id: string
  title: string
  /** 章节号、页码等。定位方式随来源而异，故为自由文本。 */
  locator: string
  locator_kind: SourceLocatorKind
  version: string
  /**
   * 审核状态。**恒为 `unknown` 而非 `approved`**——
   * 后端刻意不写审核结论，因为那是人的判断而非系统能断言的事实。
   * 前端据此提示「内容待审核」，不得渲染成「已认证」。
   */
  review_status: string
}

/** 联网检索的可点击来源——补充参考，非讲义依据，不参与答案生成。 */
export interface WebSourceItem {
  title: string
  url: string
  snippet: string
  provider: string
}

/** 联网来源检索结果；网络失败时后端仍返回 200 + `live:false`。 */
export interface WebSourceSearchResponse {
  query: string
  sources: WebSourceItem[]
  live: boolean
  message: string
}

/** 一次工具调用的记录。 */
export interface ToolInvocation {
  /** 工具名，取值受后端工具白名单限制。 */
  tool: string
  ok: boolean
  /** 失败时的错误码；`null` 表示无错误。 */
  error_code: string | null
}

/** 统一错误响应中的错误体。 */
export interface ApiError {
  code: string
  /** 面向学生的文案。**已由后端脱敏**，不含内部路径与上游原文。 */
  message: string
  retryable: boolean
  request_id: string
}

/** 组件健康状态。 */
export interface ComponentStatus {
  /** `chem` / `llm` / `rag` / `speech`。 */
  name: string
  ready: boolean
  /** 简短说明。**不含异常堆栈**（后端刻意只给异常类名）。 */
  detail: string
  /**
   * 子能力开关。**判断能力可用性请用这个，不要解析 `detail`**。
   *
   * 实测踩过：`speech` 的 detail 形如 `"tts=就绪 fay=未启用"`，
   * 判断"数字人是否可用"就得 `detail.includes('fay=就绪')`
   * —— 那把展示文案变成了契约，文案一改前端就静默失效。
   *
   * 已知键：`tts`（语音合成）、`fay`（数字人）。
   */
  caps?: Record<string, boolean>
}

/** `GET /health` 响应。 */
export interface HealthResponse {
  /**
   * 取值 `ok` / `degraded` / `not_ready`。
   *
   * **实测踩过（2026-10-05）**：原先这里写的是
   * `healthy` / `degraded` / `unhealthy`——**后端从未返回过这些值**。
   * 后端 `routes.py` 实际产出 `ok`（全好）/ `degraded`（部分降级）
   * / `not_ready`（llm 未就绪），只有 `degraded` 恰好对上。
   *
   * 后果：后端一切正常时，徽章因落到 `default` 分支而**一直显示
   * 「检查中」**（实测 60 秒不熄灭）——学生第一眼看到的是
   * 一个坏掉的状态灯，而不是"服务正常"。
   *
   * 改后端更危险：`/ready` 等探针已依赖现有取值。
   * 故**以实际响应为准**，并由 health.spec 锁住。
   */
  status: string
  ready: boolean
  components: ComponentStatus[]
  schema_version: string
}

/** 同步问答响应。 */
export interface AnswerResponse {
  request_id: string
  status: RequestStatus
  /** 学生可读的答复正文。这是主交付（`architecture.md` §6）。 */
  explanation: string
  sources: SourceItem[]
  /**
   * 可视化提示。当前恒为空数组——`frontend-viz` 模块未实现。
   * 契约保留以免将来破坏性变更。
   */
  visualization: VisualizationHint[]
  tool_invocations: ToolInvocation[]
  steps: number
  elapsed_seconds: number
  error: ApiError | null
  schema_version: string
}

/** 可视化提示。当前后端不产出。 */
export interface VisualizationHint {
  kind: string
  data: Record<string, unknown>
  source: string | null
}

/**
 * 语音合成的状态。与后端 `SpeechResult.stage` 一一对应。
 *
 * **四态而非布尔**：前端要区分「用户主动关闭」（正常选择，
 * 不该显示错误样式）与「服务故障」（该提示）。合并成布尔会丢掉这个区分。
 *
 * - `ready`：有音频，可播放
 * - `disabled`：已关闭——**正常状态，不提示错误**
 * - `not_configured`：缺配置，可提示但不报错
 * - `unavailable`：服务故障
 */
export type SpeechStage = 'ready' | 'disabled' | 'not_configured' | 'unavailable'

/**
 * 语音合成响应（`POST /api/v1/speak`）。
 *
 * 契约见 `docs/speech-module-verification.md`。要点：
 * - **两阶段**：本接口只返回 `audio_id` 与 `audio_url`，
 *   音频须另请求 `audio_url` 取。后端刻意不base64 内联
 *   （体积 +33%、浏览器无法单独缓存）。
 * - `audio_url` 由服务端给出，**前端不拼路径**。
 * - 失败时**仍返回 200**，状态在 `stage` 里——语音是纯增强能力，
 *   不可用时文本答复照常交付。
 */
export interface SpeechResponse {
  request_id: string
  stage: SpeechStage
  available: boolean
  audio_id: string | null
  audio_url: string | null
  /** 面向学生的简短说明，可直接展示。 */
  reason: string
  /** 文本是否被截断——学生应知道「还有内容」。 */
  truncated: boolean
  char_count: number
  digital_human_delivered: boolean
}

/** 分子式解析响应。 */
export interface MoleculeResponse {
  request_id: string
  ok: boolean
  /**
   * 分子性质。形状随 `verification` 层级而变——
   * 语法级解析拿不到性质，故**不可假设某字段必然存在**。
   */
  properties: Record<string, unknown> | null
  structure: Record<string, unknown> | null
  functional_groups: FunctionalGroup[]
  /**
   * 解析层级，取值形如 `syntax` / `validity` / `properties` / `groups`。
   * 前端据此提示「能信到什么程度」——这比直接显示结果更诚实。
   */
  verification: string
  notes: string[]
  warnings: string[]
  error: ApiError | null
  schema_version: string
}

/**
 * 官能团命中项。
 *
 * 注意后端只返回 `matched=true` 的项（已修缺陷，见验证文档 §5.2），
 * 故 `matched` 恒为 `true`；保留字段是为了将来可能返回未命中项。
 */
export interface FunctionalGroup {
  name: string
  smarts: string
  atom_indices: number[]
  matched: boolean
}

// ---------------------------------------------------------------------------
// SSE 事件契约
// ---------------------------------------------------------------------------

/**
 * SSE 事件名。
 *
 * 取值实测自后端 `AgentLoop.EVENT_*` 常量，经API 层转发后
 * 与此处逐一对应。**新增事件必须同步此处**，否则前端会静默忽略。
 */
export type StreamEventName = 'meta' | 'stage' | 'tool' | 'source' | 'delta' | 'result' | 'error' | 'done'

/**
 * 建流首事件。
 *
 * **它不触碰任何模型或向量库**，故后端完全不可用时也能发出——
 * 这保证「连接成功但无响应」这种最坏情况不会发生，前端能立刻
 * 拿到 `request_id` 并渲染加载态。
 */
export interface MetaEvent {
  request_id: string
  schema_version: string
  note?: string
}

/** 阶段进展。 */
export interface StageEvent {
  /** `thinking` / `tool` / 后续可能的阶段名。 */
  stage: string
  message?: string
  step?: number
}

/** 工具完成事件。 */
export interface ToolEvent {
  index: number
  tool: string
  ok: boolean
  error_code: string | null
}

/**
 * 知识来源事件。
 *
 * 在检索工具成功后发出，故前端可**增量**显示来源，
 * 不必等最终 `result`。
 */
export interface SourceEvent {
  sources: RawSource[]
}

/**
 * 后端 Agent 层产出的原始来源。
 *
 * 与 `SourceItem` 的差异：Agent 层用 `edition`（版次）而
 * API 契约用 `version`；Agent 层还有 `scope`（课标层级）而
 * API 契约无此字段。前端**不应直接消费本类型**——
 * 请用 `api/client.ts` 的转换函数。
 */
export interface RawSource {
  source_id: string
  title: string
  edition?: string
  version?: string
  locator?: string
  scope?: string
}

// ---------------------------------------------------------------------------
// 反应机理动画（reaction-mechanism/v1）
// ---------------------------------------------------------------------------

/**
 * 单帧中的单个原子。
 *
 * **不含半径**：坐标来自后端 RDKit 构象（Å），半径在前端按元素查表
 * （见 `viz/ReactionPlayer.ts` 的 `COVALENT_RADII`）——这样机理帧体
 * 积更小，且半径本就是纯渲染参数，不该进契约。
 */
export interface MechanismAtom {
  index: number
  element: string
  x: number
  y: number
  z: number
}

/** 单帧中的单根键。 */
export interface MechanismBond {
  a: number
  b: number
  /**
   * 当前帧键级（可为小数，如 C=C→C–C 的 2→1 插值中途出现 1.5）。
   * 风格化插值，非量子化学结果（决策 D-R3）。
   */
  order: number
  /** 键状态：`intact` 存在性不变 / `breaking` 反应物有产物无 / `forming` 反之。 */
  state: 'intact' | 'breaking' | 'forming'
  /** 当前帧不透明度（0~1）：断键 1→0、成键 0→1。 */
  opacity: number
}

/** 单帧：原子坐标 + 键状态 + 高亮原子。 */
export interface MechanismFrame {
  t: number
  atoms: MechanismAtom[]
  bonds: MechanismBond[]
  /** 参与断键/成键的原子索引（恒为同一集合，逐帧一致）。 */
  highlight_atoms: number[]
}

/** 反应机理动画完整数据（后端 `data` 字段）。 */
export interface ReactionMechanismData {
  schema: string
  reaction_id: string
  name: string
  /** 过渡讲解（教材口径的断键/成键叙述）。 */
  transition_note: string
  /** 高亮提示。 */
  highlight_note: string
  frame_count: number
  fps: number
  /** 反应物原子 index → 产物原子 index（通常恒等）。 */
  atom_map: Record<string, number>
  frames: MechanismFrame[]
}

/**
 * 反应机理动画响应。
 *
 * 沿用分子端点的 `ok` 信封。注意两种失败路径（实测）：
 * - HTTP 200 + `ok=false`：如 `reaction_not_found`（未收录，前端退回文本讲解）；
 * - HTTP 503（`api_component_unavailable`）：RDKit 缺失，`request()` 会**抛**
 *   `ApiRequestError` 而非返回本信封。组件须同时处理这两种。
 */
export interface ReactionMechanismResponse {
  request_id: string
  ok: boolean
  error: ApiError | null
  data: ReactionMechanismData | null
}

/**
 * 反应清单项（`GET /api/v1/reaction/list` 的 `data` 元素）。
 *
 * 只含菜单所需字段（id / name / topic / grade / status）；
 * 断键成键与 SMILES 等详情由 `/mechanism` 端点提供。
 */
export interface ReactionSummary {
  id: string
  name: string
  topic: string
  grade: string
  /** `draft` / `approved`。前端可据此对未审反应做弱提示（不强制）。 */
  status: 'draft' | 'approved'
}

/**
 * 反应清单响应。沿用 `ok` 信封。
 *
 * 不依赖 RDKit：库文件缺失时 `data=[]` 且 `ok=true`（降级），
 * 故本函数**不抛** `ApiRequestError`，正常返回信封，由调用方判断 `data`。
 */
export interface ReactionListResponse {
  request_id: string
  ok: boolean
  error: ApiError | null
  data: ReactionSummary[] | null
}

/**
 * 文本增量。
 *
 * **须追加而非覆盖**——每个 delta 只是一小片。
 */
export interface DeltaEvent {
  text: string
}

/** 最终结果。字段与 `AnswerResponse` 的对应部分一致。 */
export type ResultEvent = Pick<
  AnswerResponse,
  'request_id' | 'status' | 'explanation' | 'sources' | 'tool_invocations' | 'steps' | 'elapsed_seconds'
> & { schema_version: string }

/** 流内错误。 */
export interface ErrorEvent {
  request_id: string
  code: string
  message: string
  retryable: boolean
}

/** 流结束标记。 */
export interface DoneEvent {
  request_id: string
}

/** 事件名到载荷的映射。用于让 `parseSseChunk` 获得类型安全。 */
export interface StreamEventPayloads {
  meta: MetaEvent
  stage: StageEvent
  tool: ToolEvent
  source: SourceEvent
  delta: DeltaEvent
  result: ResultEvent
  error: ErrorEvent
  done: DoneEvent
}

// ---------------------------------------------------------------------------
// 习题练习（feat/quiz-practice）
//
// 权威来源是 `backend/app/quiz/routes.py` 与 `backend/app/quiz/models.py`。
// 判分是**确定性**的（与模型无关），讲解是**可降级**的
// （LLM 不可用时退化为题库解析 + 教材片段）。
// ---------------------------------------------------------------------------

/** 题型。取值须与后端 `QuestionType` 的 value 完全一致。 */
export type QuizQuestionType = 'choice' | 'fill' | 'truefalse'

/** 单道习题。 */
export interface QuizQuestion {
  id: string
  type: QuizQuestionType
  topic: string
  chapter: string
  stem: string
  /** 选择题选项；填空/判断为 `null`。 */
  options: string[] | null
  /** 标准答案。选择=选项字母；填空=可接受答案（用 `|` 分隔）；判断=`true`/`false`。 */
  answer: string
  explanation: string
  difficulty: number
  related_chunk_ids: string[]
  status: string
  source: string
}

/** `GET /api/v1/quiz/questions` 响应。 */
export interface QuizListResponse {
  total: number
  index_version: string
  questions: QuizQuestion[]
}

/** 单条作答。 */
export interface QuizAnswerItem {
  id: string
  submitted: string
}

/** `POST /api/v1/quiz/submit` 请求。 */
export interface QuizSubmitRequest {
  answers: QuizAnswerItem[]
}

/** 单题判分结果。 */
export interface QuizResultItem {
  id: string
  /** 题目是否存在。不存在时 `ok` 恒为 false。 */
  found: boolean
  ok: boolean
  type: QuizQuestionType
  /** 标准答案（回传，便于前端直接展示）。 */
  answer: string
  options: string[] | null
  explanation: string
}

/** `POST /api/v1/quiz/submit` 响应。 */
export interface QuizSubmitResponse {
  total: number
  correct: number
  results: QuizResultItem[]
}

/** `POST /api/v1/quiz/explain` 请求。 */
export interface QuizExplainRequest {
  id: string
  submitted: string
}

/**
 * 错题讲解响应。
 *
 * `llm_explanation` 在模型不可用时为 `null`，前端据此提示
 * 「暂无法生成智能讲解，已展示题库解析」。
 */
export interface QuizExplainResponse {
  explanation: string
  remedy_texts: string[]
  llm_explanation: string | null
  llm_available: boolean
}
