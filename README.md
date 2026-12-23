# PR Sentinel

> 面向代码评审团队的 GitHub Pull Request 审核工作台：用户认证、PR 元数据读取、模型/规则审查、结构化报告、持久化追踪和用户工作台一体化。

## 当前交付成效

- ✅ Vue 3 + TypeScript 前端已完成登录、任务列表、创建审核、报告详情和实时 API 状态展示。
- ✅ NestJS + Prisma + MySQL 完成用户、任务、运行、事件、报告和 findings 的持久化。
- ✅ 支持 OpenAI-compatible 模型审查；未配置模型时自动降级为本地规则审查。
- ✅ 严格校验 GitHub PR 地址和模型输出；任务详情按 `taskId + userId` 隔离。
- ✅ 本机质量门禁已覆盖 build、lint 与测试；API 的 GitHub URL 单元测试覆盖有效地址、假域名、Issue 路径和非法 PR 编号。
- ✅ Docker Compose 提供一键启动入口；API 核心启动只依赖 MySQL，Redis/Qdrant 不再阻断代码审核主链路。

> **当前能力**：审核通过 Redis/in-process 异步队列执行，支持幂等提交、分布式处理锁、指数退避重试和 SSE 实时状态；提交包含用户级限流；报告支持人工复核；完整运行步骤和 LLM 请求事件可追踪。

PR Sentinel 是一个面向实习生面试展示的 GitHub Pull Request 审核 MVP。用户注册/登录后提交 PR 地址，服务端读取 PR 元数据和 Diff，执行有限规则检查或调用 OpenAI-compatible Chat Completions，最后将任务、运行、事件、报告和问题保存到 MySQL，并在 Vue 页面查看结果。

## MVP 范围

- Vue 3 + TypeScript + Element Plus 单页工作台：注册、登录、任务列表、创建审核、查看报告。
- NestJS API：Argon2id 密码哈希、JWT 身份验证、Zod 请求/模型输出校验、任务归属检查。
- GitHub：校验 GitHub PR URL，读取 PR 元数据、Diff 和变更文件 patch；可按需读取属于该 PR 的文件。
- 审核：设置 `OPENAI_API_KEY` 时调用兼容 OpenAI Chat Completions 的模型；未设置时使用本地规则检查，并在报告中标记 `local-rules-v1`。
- Prisma + MySQL：持久化用户、任务、运行、事件、报告和 finding。
- Compose：MySQL、Redis、Qdrant。当前 MVP 仅实际使用 MySQL；Redis、Qdrant 为后续扩展基础设施。

审核请求目前同步完成，适合本地演示和小型面试项目，不是生产级长任务系统。

## 本地启动（Windows PowerShell）

### Docker 一键启动（推荐交付方式）

只需安装 Docker Desktop，在仓库根目录执行（无需本机安装 Node.js/pnpm）：

```powershell
docker compose up --build
```

等待 MySQL 健康检查、API 自动迁移及启动完成后，访问 <http://localhost:8080>。
Nginx 托管前端，并把 `/api` 转发到容器内 API；API 不占用宿主机 3000 端口。
首次构建需要访问 Docker Hub、npm 和 Debian 软件源。后台运行可用 `docker compose up --build -d`。

可选配置放在**根目录 `.env`**（Compose 不读取 `apps/api/.env`）：

```dotenv
WEB_PORT=8080
JWT_SECRET=请替换为随机长字符串
GITHUB_TOKEN=
OPENAI_API_KEY=
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4o-mini
```

不提供 `.env` 也能使用本地演示默认配置启动；未设置 JWT_SECRET 时 API 每次启动生成新密钥，重启后需要重新登录。
默认数据库密码仅供本地演示，公开部署前应自行修改。已有数据库卷的密码不会随 `.env` 自动更新。
如果数据库密码包含 URL 特殊字符，需要将 Compose 中 DATABASE_URL 的密码部分进行 URL 编码。
MySQL/Redis/Qdrant 仍保留原开发端口映射；端口冲突可在根 `.env` 设置 MYSQL_PORT、REDIS_PORT 等。

查看状态与日志：

```powershell
docker compose ps
docker compose logs -f api
docker compose down
```

`down` 保留数据库卷；不要使用 `down -v`，除非明确要删除所有本地业务数据。
若拉镜像报代理拒绝连接，先确认 Docker Desktop 配置的代理正在运行；本项目不会自动修改宿主机代理。

### 本机开发模式

从仓库根目录 `D:\qianduan\AI-PR` 执行：

```powershell
Copy-Item .env.example .env
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/web/.env.example apps/web/.env
```

编辑 `apps/api/.env`，至少将 `JWT_SECRET` 改成随机长值。可在 PowerShell 生成：

```powershell
$secretBytes = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Fill($secretBytes)
[Convert]::ToBase64String($secretBytes)
```

把输出写入 `JWT_SECRET=`。不要把真实 `.env`、GitHub Token 或模型 API Key 提交到 Git。

然后在仓库根目录运行：

```powershell
pnpm install
docker compose up -d
pnpm prisma:generate
pnpm db:migrate
pnpm dev
```

- Web：<http://localhost:5173>
- API liveness：<http://localhost:3000/api/health/live>
- API readiness：<http://localhost:3000/api/health/ready>

停止 Web/API：在运行 `pnpm dev` 的窗口按 `Ctrl+C`。停止基础设施但保留数据：`docker compose down`。不要随意加 `-v`，它会删除本地数据库卷。

## GitHub 与模型配置

公开仓库通常不需要 `GITHUB_TOKEN`，但未认证的 GitHub API 限额较低。私有仓库需要在 `apps/api/.env` 配置有目标仓库只读权限的 fine-grained token（Pull requests: read、Contents: read），并重启 API。

LLM 是可选的。默认走本地有限规则检查，不会伪称模型审核。启用 OpenAI-compatible API 时在 `apps/api/.env` 设置：

```dotenv
OPENAI_API_KEY=你的服务端密钥
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4o-mini
```

兼容供应商需支持 `/chat/completions` 和 JSON response format。模型密钥只放后端环境，不放进前端 `.env`。配置后重启 API。

## API 概览

认证：

- `POST /api/auth/register` — 注册，返回脱敏用户数据。
- `POST /api/auth/login` — 登录，返回 Bearer JWT。
- `GET /api/auth/me` — 验证登录身份。

审核任务（需要 `Authorization: Bearer <token>`）：

- `POST /api/review-tasks`，Body `{ "prUrl": "https://github.com/owner/repo/pull/123" }`。先做用户提交限流并读取 PR 元数据，再创建 `QUEUED` 任务、异步入队执行。
- `GET /api/review-tasks?page=1&pageSize=20` — 当前用户的任务列表。
- `GET /api/review-tasks/:id` — 当前用户的任务详情、最新报告和 Agent event trace。
- `GET /api/review-tasks/:id/events` — SSE 实时推送任务状态；可携带 `access_token` 查询参数用于浏览器 EventSource。
- 创建任务请求可附加 `Idempotency-Key: 唯一键`；同用户重复提交会返回原任务。
- `POST /api/github/pull-requests/preview` — 返回 PR 元数据、Diff、最多 100 个变更文件 patch。
- `POST /api/github/pull-requests/file-content` — 读取该 PR 变更列表内、未删除且不超过 1 MB 的文件。
- `PATCH /api/review-tasks/reports/:reportId/review` — 人工复核报告，Body `{ "status": "APPROVED|REJECTED|NEEDS_CHANGES", "note": "可选说明" }`。

任务创建是同步接口；网络或 GitHub 查询失败会返回相应错误。审核过程失败时，任务会保存 `FAILED` 状态及原因供详情检查。

## 开发检查

```powershell
pnpm build
pnpm lint
pnpm test
pnpm prisma:validate
```

## 数据流

```text
Vue 工作台 → JWT 认证 API → 校验 GitHub PR URL → GitHub API 读取 PR/Diff
    → LLM JSON 审核（可选）/本地规则检查 → Zod 校验 → Prisma 保存 task/run/event/report/findings
    → 用户归属过滤后的列表和详情
```

更完整的范围说明、已知限制和面试问题见 [Problem.md](Problem.md)。

## 审核请求处理

审核请求会先创建 `QUEUED` 任务并立即返回，由 Redis 队列或同进程内存回退工作器异步执行；页面每 3 秒刷新状态。当前队列未提供多副本任务所有权、分布式重试和死信管理，不应直接等同于生产级消息平台。
