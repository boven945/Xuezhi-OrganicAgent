# 本机运行指南

> **新人入口**：第一次拿到仓库请先看[从零搭建：一步步跑起整个项目](getting-started.md)。
> 本文只针对**已经配好环境**的本机开发，不覆盖模型权重下载与索引构建。
> 相关导航：[配置清单](config-deployment-checklist.md) · [本地 qwen](local-qwen-runtime.md) · [文档总览](README.md)

本文回答一个问题：**在当前这台Windows 机器上，怎么把项目跑起来、跑测试。**

2026-10-04 实测记录。所有结论都来自实跑，非推断。

## 1. 快速开始

```bash
# 环境自检（不启动服务，只报告哪些组件可用）
./scripts/run-local.sh --check

# 启动服务
./scripts/run-local.sh
# http://127.0.0.1:8000

# 换个端口 / 开发模式
./scripts/run-local.sh --port 9000
./scripts/run-local.sh --reload
```

首次使用先复制配置模板：

```bash
cp .env.example .env      # 本地 qwen 模式无需密钥
```

**没有 `MAAS_API_KEY` 也能启动** —— 服务会起来、`/health` 与 `/docs` 可用。
若知识库实测检索通过，问答返回 200 + `status=partial`（本地检索模式）；
两者都不可用才返回 503。详见[无模型降级作答](offline-fallback.md)。

## 2. 本机实测能跑什么

| 组件 | 状态 | 说明 |
| --- | --- | --- |
| fastapi / uvicorn / pydantic | ✅ | |
| **chromadb** | ✅ | **读写查询实测正常**（曾以为不可用） |
| sentence-transformers / torch | ✅ | |
| **langchain / langchain-openai** | ✅ | **包括流式 `.stream()`** |
| **rdkit.Chem** | ❌ **被拦** | Windows 应用控制策略按签名拦截 C++ 扩展 |

### 关于 RDKit 被拦

`rdchem.pyd` 被 Smart App Control / WDAC 拒绝加载，报错：

```
ImportError: DLL load failed while importing rdchem:
应用程序控制策略已阻止此文件。
```

**这不是缺依赖，重装无效**（换路径、换 Python 版本、换发行来源、
改用 conda-forge 均实测无效）。三种处置：

| 方案 | 适用 |
| --- | --- |
| **容器内跑完整后端** | **推荐**（决策 H20），化学能力完整可用，见下方 §2.1 |
| 关闭 Smart App Control | **不建议**——且**不可逆**：微软官方明确一旦关闭，不重置或重装 Windows 就无法重新开启 |
| 本机降级运行 | 服务正常，只是没有化学结构解析（见 §4） |

> **2026-10-26 校正**：上面「被拦」的结论来自 C: 盘上的旧 venv。项目专用 venv
> `.venv-xuezhi312`（位于 F: 盘）装的 rdkit 2026.3.6 **实测可真实
> `from rdkit import Chem` 并生成反应帧**，本机即可跑；容器路径仍是绕开系统策略的兜底。
> 不要从「C: 盘被拦」推导「所有环境都不可用」。

> **为何容器不受管辖**：WDAC / AppLocker 管辖的是 **Windows PE 可执行文件**，
> 对 WSL2 内的 **Linux ELF 二进制不生效**。Docker Desktop 的 WSL2 后端
> 因此天然不受该策略管辖。依据见 `container-runtime-verification.md` §4。

### 2.1 容器内启动服务（推荐路径）

**本机 Docker 已就绪**（实测 daemon 29.8.1，Linux 后端）。

```bash
# 启动（Git Bash 下必须加 MSYS_NO_PATHCONV=1，见下方陷阱）
MSYS_NO_PATHCONV=1 docker run --rm -p 8000:8000 \
  -e PYTHONPATH=/app \
  -e XUEZHI_CHROMA_PATH=/data/chroma \
  xuezhi-chem-test \
  python -m uvicorn app.api.app:app --host 0.0.0.0 --port 8000
```

启动后 `/health` 应报 `chem: ready=true`。前端无需改代码——
`VITE_BACKEND_URL` 已支持指向后端：

```bash
cd frontend && VITE_BACKEND_URL=http://127.0.0.1:8000 npm run dev
```

> **Git Bash 路径陷阱（实测踩过）**：向容器传Unix 路径环境变量时，
> Git Bash 会把它展平成 Windows 路径，容器内报
> `ModuleNotFoundError: No module named 'app'`：
>
> ```text
> PYTHONPATH=C:/Users/<REDACTED>/.workbuddy/binaries/PortableGit/versions/1.2.0/app
> ```
>
> **这不是镜像缺依赖**——加 `MSYS_NO_PATHCONV=1` 即可。
> 排查时先看容器内 `sys.path` 与 `os.environ` 的实际值，别急着重装依赖。

**演示前检查**：容器需提前启动；嵌入模型在容器内首次加载需数秒。
断网演示须经 `XUEZHI_EMBEDDING_PATH` 预置约 400MB 权重。

> **测"能否 import"要测到子模块。** 本项目第一轮自检只查了
> `import rdkit`（通过），但 `from rdkit import Chem` 失败——
> 前者只加载 Python 层，不触碰 C++ 扩展。
> 同理，`import chromadb` 通过不代表能用，须真跑一次
> `PersistentClient` + `add` + `query`。

## 3. 跑测试

```bash
# 本机（不用 Docker）
export PYTHONPATH=backend
.venv-xuezhi312/Scripts/python.exe -m pytest backend/tests/ -q

# 容器（完整环境）
docker build -t xuezhi-chem-test -f backend/tests/Dockerfile.test .
docker run --rm xuezhi-chem-test
```

### 两边的实测结果

| 环境 | 通过 | 跳过 | 失败 |
| --- | --- | --- | --- |
| **本机**（RDKit 被拦） | **443** | 51 | **0** |
| **容器**（RDKit 可用） | **579** | 36 | **0** |

差136 项是化学相关测试——本机跳过，容器正常执行。
**两边都是零失败**，这是关键：跳过不是掩盖问题。

### 跳过机制

`backend/tests/_env.py` 探测 RDKit 可用性，
`backend/tests/conftest.py` 按需跳过：

| 文件 | 机制 | 原因 |
| --- | --- | --- |
| `chem/test_engine.py`等 4 个 | `pytest_ignore_collect` | 文件**顶层**就 import RDKit，收集阶段即失败，`skipif` 来不及生效 |
| `agent/test_dispatcher.py::TestChemTools` 等 2 类 | `@pytest.mark.skipif` | 文件能收集，只是部分用例不适用 |

跳过原因在 `pytest -rs` 下可见，且会区分两种情况
（**被策略拦截** vs **未安装**）——处置完全不同。

> 刻意区分这两者：若笼统报"RDKit 不可用"，人会以为是缺依赖
> 去反复 `pip install`，而真正的原因是装也没用。

## 4. RDKit 不可用时的行为

服务**照常启动**，不做静默假装正常：

```json
GET /health →
{
  "status": "degraded",
  "ready": true,
  "components": [
    {"name": "chem", "ready": false, "detail": "ImportError"},
    {"name": "llm",  "ready": true,  "detail": "已配置"},
    {"name": "rag",  "ready": true,  "detail": "已加载"}
  ]
}
```

| 接口 | RDKit 不可用时|
| --- | --- |
| `GET /health` | ✅ 如实报告 `chem: ready=false` |
| `GET /docs` | ✅ 正常 |
| `GET /openapi.json` | ✅ 正常 |
| `POST /api/v1/ask` | ✅可用（Agent 降级为**仅知识检索**） |
| `POST /api/v1/ask/stream` | ✅ 可用 |
| `POST /api/v1/molecule` | ❌ 结构解析不可用 |

降级设计见 `app/api/deps.py::get_agent_loop`：
化学工具构造失败时**只挂知识检索工具**继续服务。
依据是 `architecture.md` §6「将文本回答设为主交付」。

## 5. 为此做的两处代码改动

### 5.1 `app/chem/__init__.py` 延迟导出 `engine`

**问题**：原来 `from .engine import ChemEngine, get_engine` 在顶层。
而 `app/api/errors.py` 需要 `app.chem.errors` 来透传 `chem_*` 错误码——
于是**任何** `import app.api.app` 都会连带触发 RDKit 加载，
RDKit 不可用时**整个 API 网关起不来**，连 `/health` 都无法
回答"化学组件不可用"这件事。

**改法**：用 :pep:`562` 的模块级 `__getattr__` 延迟导入。
`from app.chem import ChemEngine` 的用法**完全不变**，
但只有真正访问这两个名字时才导入 engine。

实测效果：
- 修复前：`import app.api.app` → ImportError
- 修复后：`/health` 正常返回 `chem: ready=False`

### 5.2 `app/api/deps.py` 化学工具降级

`get_agent_loop` 原来无条件调`build_chem_tools()`，
RDKit 不可用时抛 `ImportError` 导致 500 且无清晰提示。
现在捕获并降级，同时记日志说明实际启用了哪些工具。

## 6. 网络注意事项

本机**直连极慢（实测 30 kB/s），走代理约 1 MB/s，差 35 倍**：

```bash
export https_proxy=http://127.0.0.1:7897 http_proxy=http://127.0.0.1:7897
```

访问**本机**服务时要绕过代理，否则 curl 会返回 502：

```bash
curl --noproxy '*' http://127.0.0.1:8000/health
```

嵌入模型权重（约 400MB）默认在线下载，
**HuggingFace 直连在本机不通（实测 HTTP 000），须走代理**。
断网演示要预先下载并设`XUEZHI_EMBEDDING_PATH`。

## 7. 常见问题

| 现象 | 原因 | 处置 |
| --- | --- | --- |
| 启动报`应用程序控制策略已阻止此文件` | RDKit 被WDAC 拦 | 见 §2，容器内跑或接受降级 |
| `/ready` 返回 503 | 模型不可用**且**知识库实测检索未通过 | 看 `/health` 的组件明细与 `rag_verified` |
| 问答标 `partial`、正文以「本地检索模式」开头 | 模型不可用但知识库可用（不是故障，见 [无模型降级作答](offline-fallback.md)） | 需要模型归纳时启动本机 qwen；仅查原文可直接使用 |
| 问答报 `llm_not_configured` | 模型未配置且知识库也拿不到 | 填 `.env` 后重启，并检查索引 |
| 问答报 `llm_auth_failed` | 密钥无效 | 核对密钥 |
| 首次启动很慢 | 正在下载嵌入模型 | 设 `XUEZHI_EMBEDDING_PATH` 用本地权重 |
| 「判分练习」显示暂无题目 | 题库路径未找到（显式 `XUEZHI_QUIZ_PATH` 指向了不存在的文件） | 本机默认会自动读 `data/quizzes/candidates.json`；若设了变量请核对路径 |
| curl 返回 502 | 走了代理 | 加 `--noproxy '*'` |

## 8. 目录约定

| 路径 | 用途 |
| --- | --- |
| `.venv-xuezhi312/` | 本机 venv（Python 3.12.14，uv 装的） |
| `.env` | 本地配置（**已被 .gitignore 忽略**） |
| `.env.example` | 配置模板（可提交，**不得含真实密钥**） |
| `scripts/run-local.sh` | 启动脚本 |
| `backend/tests/_env.py` | 环境能力探测（RDKit 可用性） |
| `backend/tests/conftest.py` | pytest 钩子（按能力跳过） |

## 9. 关于外部方案的两点澄清

曾参考过"chromadb 分离部署"与"弃用 langchain_openai"两个方案，
理由都是 `uuid_utils.dll` 被拦。**实测该文件现已可导入**，
`langchain_openai` 也能正常构造 `ChatOpenAI`（含`streaming=True`），
两个方案**都不需要执行**。

若将来 `uuid_utils` 真的再次被拦，注意它是
`langchain-core` 与 `langsmith` 的**共同依赖**——
届时整个 LangChain 都会不可用，"只弃用 langchain_openai"不成立。
届时的正确做法是自己封装 OpenAI 兼容协议调用 MaaS。
