# 从零搭建：一步步跑起整个项目

> 本文面向**第一次拿到这个仓库**的人。按顺序执行，每一步都给出「做什么 / 怎么验证 / 失败怎么办」。
> 不需要知道项目背景，也不需要提前装齐所有依赖。
>
> **导航**：[README（项目总览）](../README.md) · [文档总览](README.md) · [配置清单](config-deployment-checklist.md) · [本机运行指南](local-run-guide.md) · [本地 qwen 运行时](local-qwen-runtime.md)
>
> 最后核对：2026-11-30。命令在 Git Bash（Windows）与 Linux/macOS shell 中均可执行。

## 先选路线

| 路线 | 能做到什么 | 代价 | 适合谁 |
| --- | --- | --- | --- |
| **A：先看网页** | 网页、分子 3D、问答（知识库原文摘录，标 `partial`） | 约 25 分钟 + 100MB 下载 | 只想先看看界面/评审演示 |
| **B：完整体验** | 在路线 A 基础上，问答由模型归纳、带来源 | 路线 A + 约 5GB 权重下载 | 要验证完整问答链路 |

两条路线共用步骤 1–5；路线 A 到步骤 6A 结束，路线 B 继续步骤 6B。
**不要跳过步骤 5**：索引不在仓库里，漏掉它 `sources` 会恒为空。

---

## 步骤 1：准备工具

需要三样东西：

| 工具 | 用途 | 验证命令 |
| --- | --- | --- |
| Git | 拿代码 | `git --version` |
| Docker Desktop（Linux 容器后端）或 Linux Docker | 后端镜像 + 前端容器 | `docker --version && docker compose version` |
| Python 3.12（仅路线 B 需要） | 下载模型、启动 llama.cpp | `python3 --version` |

Docker 必须能正常拉取镜像；后端镜像首次构建会下载约 700MB 依赖。
Windows 上若 Docker Desktop 未切到 Linux 容器，构建会失败——先在托盘图标里切换。

> 前端不需要本机 Node：compose 用 `node:22-alpine` 容器。本机开发才需要 Node 20.19+ 或 22.12+，依据见[部署与运维手册](deployment-operations.md)。

---

## 步骤 2：拿到代码

```bash
git clone https://github.com/boven945/Xuezhi-OrganicAgent.git
cd Xuezhi-OrganicAgent
```

验证：

```bash
ls README.md docker-compose.yml .env.example
```

三个文件都在即正确。后续所有命令都在仓库根目录执行。

---

## 步骤 3：准备配置

```bash
cp .env.example .env
```

Windows PowerShell 用 `Copy-Item .env.example .env`。

`.env` 已被 `.gitignore` 排除，**不会**被提交。模板里默认模型端点是本机
`http://127.0.0.1:8080/v1`，本地模式**不需要密钥**，留空即可。

> 若你已有旧版 `.env`（里面写着云端盘古 `api.modelarts-maas.com`），请改用新模板——
> compose 会优先读 `.env` 的值，旧端点会让本地模型一直连不上。
> 逐键含义见[配置与部署清单](config-deployment-checklist.md) §2；变量来源见[接口契约](interface-contract.md)。

---

## 步骤 4：构建后端镜像

```bash
docker build -f backend/tests/Dockerfile.test -t xuezhi-chem-test .
```

首次构建约 20 分钟（含 torch 554MB、triton 248MB）。验证：

```bash
docker images | grep xuezhi-chem-test
```

**失败怎么办**

- 下载超时：`Dockerfile.test` 已设 `PIP_DEFAULT_TIMEOUT=180 / PIP_RETRIES=8`，重试一次通常能过。
- 校验和不匹配（代理返回损坏包）：删除对应构建缓存层后重建，不要忽略错误。
- 不要用 `docker build -q` 只看镜像 ID——实测会在改完 Dockerfile 后误用旧镜像，详见[容器化运行验证](container-runtime-verification.md) §3。

这个镜像同时用于测试与演示，内含 RDKit 2026.3.6，所以分子解析在容器里可用，不必在本机装 RDKit。

---

## 步骤 5：下载嵌入模型（RAG 必需）

嵌入模型不在仓库里（约 96MB），需要先下载到 `data/models/`：

```bash
python3 -m pip install -U huggingface_hub
hf download BAAI/bge-small-zh --local-dir data/models/bge-small-zh
```

验证：

```bash
ls -lh data/models/bge-small-zh/pytorch_model.bin    # 约 95.8 MB
```

**失败怎么办**

- `hf: command not found`：先 `python3 -m pip install -U huggingface_hub`；旧版本可用 `huggingface-cli download BAAI/bge-small-zh --local-dir data/models/bge-small-zh`。
- 连不上 huggingface.co：配置可用代理后重试；如所在网络只能访问社区镜像，可设置 `HF_ENDPOINT` 指向镜像源（非官方，可用性不保证）。
- 不要改用 chromadb 内置的嵌入函数：它是英文模型，中文检索排序会颠倒，实测依据见[中文嵌入模型验证报告](embedding-model-verification.md) 与 [RAG 验证](rag-verification.md)。

---

## 步骤 6：构建知识库索引（**最容易漏**）

语料 JSON 在仓库里，但向量索引是派生产物、被 `.gitignore` 排除，必须显式构建：

```bash
docker compose run --rm api python -m scripts.build_index
docker compose run --rm api python -m scripts.build_index --check-only
```

第二步期望看到 **41 条**。

**为什么不能省**：没有索引时 `search_knowledge` 恒返回 `no_match`，前端 `sources` 恒为空——服务看起来正常，但「答案有依据」这个核心卖点失效。这个缺陷曾真实发生过，根因分析见[知识库实现与验证](knowledge-base-implementation.md)。

- 必须用 `python -m scripts.build_index`，直接执行脚本会缺 `sys.path`。
- 语料变更后要重建；更多约定见[知识库内容治理](knowledge-base.md) 与[配置清单](config-deployment-checklist.md) §6。

---

## 步骤 7A：路线 A——先看网页

```bash
docker compose up -d
```

访问：

| 地址 | 期望 |
| --- | --- |
| http://127.0.0.1:5173 | 网页打开，可见问答、分子可视化、学习实验室 |
| http://127.0.0.1:8000/health | 200，`status` 为 `ok` 或 `degraded` |
| http://127.0.0.1:8000/docs | API 文档，12 个端点 |

在网页问「苯酚为什么具有弱酸性？」：
路线 A 会以 `【本地检索模式】` 开头、`status=partial`，但 `sources` 有内容。
**这是设计内的降级，不是故障**——模型没起时直接展示知识库原文，见[无模型降级作答](offline-fallback.md)。

到这一步，路线 A 已完成。停止服务：`docker compose down`。

---

## 步骤 7B：路线 B——完整体验（模型归纳 + 来源）

### 7B-1 下载 qwen 权重

官方公开仓库 `Qwen/Qwen2.5-7B-Instruct-GGUF`，Q4_K_M 量化，两个分片：

```bash
hf download Qwen/Qwen2.5-7B-Instruct-GGUF \
  --include "qwen2.5-7b-instruct-q4_k_m*.gguf" \
  --local-dir data/models
```

验证：

```bash
ls -lh data/models/qwen2.5-7b-instruct-q4_k_m-*.gguf
# 3.99 GB + 690 MB
```

**只需指定第一个分片**启动，llama.cpp 会自动发现第二个，不要合并、不要改名。
这是 Apache-2.0 官方权重，与本地环境无关；原选型与实测见[本地 qwen 推理运行时](local-qwen-runtime.md)。

### 7B-2 在本机启动 llama.cpp server

```bash
python3 -m pip install "llama-cpp-python[server]==0.3.30" starlette_context
QWEN_PYTHON=python3 bash scripts/run-local-qwen.sh
```

保持这个终端运行。脚本使用 `--chat_format chatml-function-calling`——
**这个参数不能省**，否则工具调用会以 `<tool_call>` 原文落在正文里，Agent 拿不到标准 `tool_calls`。
完整参数说明与两项验证命令（普通问答 + 工具调用）见[本地 qwen 运行时](local-qwen-runtime.md) §4–5。

### 7B-3 让后端连上本机模型

compose 默认把 `MAAS_BASE_URL` 设为 `http://host.docker.internal:8080/v1`，
并配置了 `extra_hosts`，因此容器能访问宿主 8080。若已在步骤 3 用了新 `.env`，无需再改：

```bash
docker compose up -d
# 若之前已起过，重启 api 以重新读取环境变量
docker compose restart api
```

验证：网页问答不再是 `【本地检索模式】` 开头，`status=completed`，`sources` 非空。
若仍是降级答复，按下面顺序排查：

1. 步骤 7B-2 的终端是否还在运行；
2. `curl -s --noproxy '*' http://127.0.0.1:8080/v1/models` 是否返回模型列表；
3. `.env` 是否残留旧的云端端点（compose 优先读 `.env`）；
4. `docker compose logs api` 里是否有连接超时。

> 本机代理可能劫持 `127.0.0.1`，curl 必须加 `--noproxy '*'`。
> 更多网络陷阱见[本地 qwen 运行时](local-qwen-runtime.md) §5 与[本机运行指南](local-run-guide.md)。

---

## 步骤 8：验收清单

| 检查项 | 命令/位置 | 期望 |
| --- | --- | --- |
| 索引条数 | `docker compose run --rm api python -m scripts.build_index --check-only` | 41 |
| 服务健康 | `curl -s --noproxy '*' http://127.0.0.1:8000/health` | 200，`status=ok` 或 `degraded` |
| 可接流量 | `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8000/ready` | 200 |
| 问答与来源 | 网页提问，或 `POST /api/v1/ask` | `sources` 非空；路线 B 标 `completed` |
| 分子解析 | `POST /api/v1/molecule {"smiles":"Oc1ccccc1"}` | `functional_groups` 含酚羟基、不含醇羟基 |
| API 契约 | `python -m scripts.export_openapi --check`（仓库根执行） | 无漂移 |
| 前端 | http://127.0.0.1:5173 | 问答、3D 分子、学习实验室均可打开 |

`/ready` 在「模型不可用但知识库可用」时**仍是 200**，`/health` 会如实标 `degraded`——
这是 Kubernetes readiness（能否接流量）语义，不是「完全健康」，依据见[无模型降级作答](offline-fallback.md) §6。

---

## 常见问题速查

| 现象 | 先查哪里 |
| --- | --- |
| 5173 打不开 | `docker compose ps` 看 web 是否起来；`docker compose logs web` |
| `sources` 恒为空 | 回到步骤 6，索引没建；见[配置清单](config-deployment-checklist.md) §10 |
| 答复以「本地检索模式」开头 | 模型未连上，见步骤 7B；[离线降级说明](offline-fallback.md) |
| `/health` 里 `chem.ready=false` | 镜像是否用 `Dockerfile.test` 构建；见[容器化运行验证](container-runtime-verification.md) |
| 嵌入模型下载失败 | 步骤 5 的代理/镜像；[嵌入模型验证报告](embedding-model-verification.md) |
| 容器内连不上 8080 | `.env` 是否残留旧端点；`extra_hosts` 是否生效，见步骤 7B-3 |
| 想在本机（不用 Docker）跑 | [本机运行指南](local-run-guide.md)，但本机 RDKit 受系统策略影响时以容器为准 |

---

## 跑通之后读什么

| 你的目标 | 下一篇 |
| --- | --- |
| 理解组件边界与数据流 | [系统架构与组件职责](architecture.md) |
| 改代码、提交 PR | [开发流程与分支规范](development-workflow.md) |
| 准备演示/答辩 | [面向大众的项目介绍](project-intro-public.md) |
| 部署到服务器或云平台 | [部署与运维手册](deployment-operations.md) |
| 查配置键的合法取值 | [配置与部署清单](config-deployment-checklist.md) |
| 全部文档索引 | [文档总览](README.md) |

> 能力边界：当前不支持图片/手写公式识别，知识库是项目自编讲义（41 条、21 主题），
> 内容尚未经化学教师审核。详见[产品范围与验收标准](product-scope.md) 与 [README](../README.md)「当前范围与限制」。
