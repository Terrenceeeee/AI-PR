# 实际开发中遇到问题

## Docker的配置

需要把docker/VPN的设置都做一些修改，而且还需要引入几个镜像
先检查docker是否连接：

```bash
docker version
docker compose version
```

而后检查基础项目是否连接

```bash
cd .....
Copy-Item .env.example .env
Copy-Item apps\api\.env.example apps\api\.env
Copy-Item apps\web\.env.example apps\web\.env

docker version  //验证docker是否初始化完成
docker compose version //检查（v2 版本，现在推荐的，已经集成进 docker 里）是否可用、输出版本号。
docker compose config //**确认配置没有写错，再启动容器**，避免直接 up 报错
docker compose up -d //根据 compose 配置拉镜像、创建并启动所有服务容器，放到后台跑
docker compose ps //查看当前目录下 compose 管理的容器状态：是否启动、端口映射、运行状态
```

出现错误就要及时排查，一般是在`config处/up -d 出现错误`，此时就要通过查询具体参数来确定错误位置，大概率出现`TcpTestSucceeded`false错误
一般是**Docker配置错误了**，导致Qdrant拉取失败后Compose中断，而非这两个镜像本身有问题，一般是Docker里的网络代理配置错误或者是VPN的网络配置出了问题，需要在Docker Desktop内部进行配置，配置Proxies,获取`ipconfig`, 为自身电脑的IP地址，而非它默认的，且需要在Docker Desktop栏和Container栏均输入`http://自己的IP地址:7890`，改完需要APPLY&RESTART，还需要在VPN软件中打开允许局域网连接，代理端口别变,而后在终端中重来一遍`pull qdrant/qdrant:v1.15.4`,就可以重新再来一遍`docker compose up -d`，然后继续执行即可.
3306端口一般会被MySQL服务占用，我们需要修改成宿主机的端口3307，只需要将修改API/根目录的端口即可，其他的别动，改完端口号需要返回根目录执行`docker compose up -d`,可以看到redis/mysql/qdrant全部都是状态healthy的，而后pnpm dev(启动前后端),**分别在不同的目录启动：前端Pnpm dev启动在web目录/总目录下，然后在网页中就可以看见是否有成功运行；检查后端就需要在api目录下进行输入pnpm dev，而后输出了`Mapped {/api/auth/register, POST} route Nest application successfully started`等的类似文本，而后在新的一个powershell终端中执行针对于特定功能的一系列测试**：

`测试注册成功是否返回201`

```bash
$body = @{
  email = "phase23@example.com"
  password = "SecurePass123!"
  displayName = "Terrence"
} | ConvertTo-Json

$response = Invoke-WebRequest `
  -Method Post `
  -Uri http://localhost:3000/api/auth/register `
  -ContentType "application/json" `
  -Body $body

// 查看状态码:$response.StatusCode
// 预计返回201
// 查看响应内容：$response.Content | ConvertFrom-Json | Format-List
// 预计返回：
id          : 生成的 UUID
email       : phase23@example.com
displayName : Terrence
role        : USER
createdAt   : ...
```

`查看API响应是否有passwordHash`：

```bash
$response.Content
返回值中只允许有id/email/display/role... 绝不允许有password类出现
```

`重复邮箱是否409`:使用重复的$body注册，重复发送请求，然后使用后端的代码发送指令：

```bash
try {
  Invoke-WebRequest `
    -Method Post `
    -Uri http://localhost:3000/api/auth/register `
    -ContentType "application/json" `
    -Body $body
} catch {
  [int]$_.Exception.Response.StatusCode
  $_.ErrorDetails.Message
}
```

**预期返回409，和message:Email is already registered**

`非法输入返回400`
1和3的结合用法：

```bash
$invalidBody = @{
  email = "not-an-email"
  password = "123"
  displayName = "A"
} | ConvertTo-Json

try {
  Invoke-WebRequest `
    -Method Post `
    -Uri http://localhost:3000/api/auth/register `
    -ContentType "application/json" `
    -Body $invalidBody
} catch {
  [int]$_.Exception.Response.StatusCode
  $_.ErrorDetails.Message
}
```

**4000，Request validation failed**

`数据库是否为Argon2id哈希`:在根目录执行

```bash
docker compose ps //Docker正常

docker compose exec mysql mysql `
  -upr_sentinel `
  -pchange-me-app-password `
  -D pr_sentinel `
  -e "SELECT email, password_hash FROM users WHERE email = 'phase23@example.com';"
  // 查询刚注册的用户
  预期类似：
email                 password_hash
phase23@example.com   $argon2id$v=19$m=65536,t=
password类型必须是$argon2id$
```

## JWT的设计

用户登录并签发JWT(**JWT = JSON Web Token**，是登录成功后发给前端的一张「加密身份小票」,分为三部分：header(算法类型)/payload(身份信息/不可以放密码)/signature(签名))：

- 在对应的后端目录执行安装JWT依赖:

```bash
pnpm add @nestjs/jwt
pnpm list @nestjs/jwt
```

- 配置JWT的环境变量,在api目录下的.env文件输入：

```env
JWT_SECRET=请替换为随机密钥
JWT_EXPIRES_IN=1h
```

随机密钥生成需要在powershell中生成：

```bash
$bytes = New-Object byte[] 48
[Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
[Convert]::ToBase64String($bytes)
```

.env是在本地开发用的(绝对不可git提交)，而.env.example是给外界看的(可以git)，故需要在.env.example中再次写一次。**模板可以提交，但不能包含真实密钥。**

```env
JWT_SECRET=replace-with-a-long-random-secret //意为随机的
JWT_EXPIRES_IN=1h
```

- 创建登录dto：做出传输数据的规矩/规定
- 修改完dto就应该修改AuthService/AuthController/AuthModule,注册新增的登陆的功能部分
  - 用户输入错误信息后避免分别返回，应该一并返回Invalid email or password，**这是为了安全考虑，否则攻击者可以通过`用户枚举`筛选出来正确的密码/账户**

Authmode时刻读取Secret采用的是异步的registerAsync此类高效的API，原因是
ConfigService向来就是异步加载环境变量的，而register直接写就是同步一下就加载完了，异步可以解决这一问题

- JWT鉴权守卫

```
请求到达 NestJS
→ JwtAuthGuard.canActivate()
→ 读取 Authorization
→ 提取 Bearer Token
→ 验证 JWT 签名
→ 验证过期时间
→ 验证 Payload 基本结构
→ 根据 sub 查询数据库用户
→ 生成安全用户对象
→ 写入 request.user
→ 允许 Controller 执行
```

`验证token后仍要查询数据库`：JWT 负责证明“这个 Token 是服务器签发的”，数据库负责确认“这个用户现在仍有效”
并且要修改其他的相关文件：

- 创建一个CurrentUser装饰器：目的是有这个之后就可以直接应用该类别`@CurrentUser() user: AuthenticatedUser`,这样就可以无需让controller知道用户是如何放进请求对象的
  职责分离：
  Guard → 验证用户并设置 request.user
  Decorator → 从 request.user 取出用户
  Controller → 使用用户完成业务

```ts
// 导入创建参数装饰器的工具、执行上下文、未授权异常
import { createParamDecorator, ExecutionContext, UnauthorizedException } from '@nestjs/common';
// 导入之前守卫里定义好的扩展Request类型（里面包含user字段）
import { AuthenticatedRequest } from '../guards/jwt-auth.guard';

// 创建自定义参数装饰器 CurrentUser
export const CurrentUser = createParamDecorator(
  // 第一个参数 _data：装饰器传进来的自定义参数，这里我们不用，标记为unknown
  // 第二个参数 context：请求执行上下文，可以拿到request、controller信息
  (_data: unknown, context: ExecutionContext) => {
    // 从上下文取出http请求对象，指定为我们扩展后的AuthenticatedRequest类型
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    // 如果request上没有挂载user，说明守卫没放行、没有登录用户
    if (!request.user) {
      throw new UnauthorizedException('Authenticated user is unavailable');
    }

    // 返回 req.user（就是JwtAuthGuard挂载上去的AuthenticatedUser对象）
    return request.user;
  },
);
```

# PR Sentinel 架构与功能实现

本文按当前仓库代码说明 PR Sentinel 的系统组成、请求链路和实现细节。项目是一个 GitHub Pull Request 审核 MVP，不是生产级多 Agent 平台。面试问题与实际运行状态见 [Problem.md](Problem.md)。

## 1. 项目定位与技术栈

- **Web**：Vue 3 + TypeScript + Vite + Element Plus；Axios 封装 API 请求。当前是单页工作台，主要视图集中在 `App.vue`。
- **API**：NestJS 11，按 Auth、Users、GitHub、Review Tasks、Health、Database 模块划分；请求 DTO 使用 Zod 校验。
- **持久化**：Prisma 6 + MySQL 8.4；迁移文件纳入仓库。
- **审核**：OpenAI-compatible Chat Completions 单次 JSON 请求，或内建本地规则。
- **Compose 基础设施**：API、Nginx Web、MySQL、Redis、Qdrant。Redis 与 Qdrant 暂未参与实际审核计算，只被健康检查访问。

## 2. 高层结构与调用方向

```text
浏览器（Vue）
  └─ Axios + Bearer JWT
       └─ Nginx（Docker Web，/api 反向代理）
            └─ NestJS API
                 ├─ Auth / JwtAuthGuard / Users
                 ├─ ReviewTasks ── GithubService ── api.github.com
                 │      └─ ReviewEngine ── OpenAI-compatible API（可选）
                 │                       └─ 本地 Diff 规则（无模型密钥时）
                 ├─ Health ── MySQL / Redis / Qdrant
                 └─ PrismaService ── MySQL
```

本机开发时，Vite 直接运行在开发服务器，API 默认监听 3000，并允许来自 `http://localhost:5173` 的 CORS 请求。Compose 部署时，Nginx 提供静态前端并把 `/api/` 转发到 API 容器；API 的 3000 端口不映射到宿主机。

## 3. 后端模块职责

### 应用入口与公共配置

`main.ts` 创建 Nest 应用、增加全局 `/api` 前缀、启用 CORS 和关闭钩子，再监听 `PORT`（默认 3000）。`AppModule` 全局加载 ConfigModule 并注册功能模块。请求体参数由 `ZodValidationPipe` 校验；失败返回 400，并包含字段错误信息。

### 用户注册、登录与认证

1. `POST /api/auth/register` 接收邮箱、密码和显示名。Zod 对邮箱 trim/小写化并验证格式，对密码和显示名限制长度，拒绝多余字段。
2. `AuthService` 使用 Argon2id 对密码进行单向哈希；`UsersService` 创建用户。邮箱唯一索引冲突被转换为 409 `Email is already registered`。
3. 返回体仅选出用户公开字段，不返回密码哈希。
4. `POST /api/auth/login` 按邮箱查询用户，使用 Argon2 verify；用户不存在或密码错误统一返回 `Invalid email or password`。成功后签发一小时 Bearer JWT，payload 包含 `sub`、邮箱和角色。
5. 受保护接口由 `JwtAuthGuard` 解析 Bearer Header、验证签名/过期时间/payload，并按 `sub` 查询数据库用户。Guard 将公开用户对象写入 `request.user`；`@CurrentUser()` 装饰器提供给 Controller 使用。
6. `GET /api/auth/me` 用于验证当前 Token 并返回当前用户公开信息。Web 将 Token 存于 `localStorage`，每次请求由 Axios interceptor 自动附加 Authorization Header。

验证 Token 后仍查数据库，可及时拒绝已删除账户并读取最新用户资料；代价是每个受保护请求增加一次数据库查询。

### GitHub PR 访问

`GithubService.parsePullRequestUrl()` 只接受规范的 HTTPS `github.com/{owner}/{repo}/pull/{number}` 链接，并拒绝用户名、密码、端口、错误路径和非正数 PR 编编号。用户输入不会成为 HTTP 请求主机；服务端固定请求 `https://api.github.com`，可附加服务端 `GITHUB_TOKEN`。

GitHub 请求设置 API 版本、Accept 和 User-Agent，超时为 15 秒。将不可达、超时、404、服务端错误和速率限制分别映射为 API 异常；GitHub 速率限制转为 429 并尽可能返回等待秒数。

- PR Preview 并行请求 PR 元数据、Diff、以及 `per_page=100` 的变更文件。返回作者、分支、head SHA、增删行数和文件 patch。
- 文件内容接口再次确认目标路径确属该 PR 的变更文件，拒绝已删除文件；路径分段编码后，以 PR head SHA 请求 GitHub contents API。仅接受 base64 文本文件，超过 1 MB 拒绝。
- GitHub 控制器本身要求 JWT 身份验证。

### 审核任务与引擎

`POST /api/review-tasks` 要求 JWT。服务端先从 GitHub 拉取 PR 信息，再由可信 GitHub 响应生成任务标题、仓库信息和 PR 编号，用户 ID 从 Guard 注入的当前用户取得，不依赖客户端传入身份或仓库元数据。

随后任务进入 Redis 队列（Redis 不可用时使用同进程内存回退），Worker 异步执行一次审核：

1. 创建 `AgentRun(RUNNING)`，写入 `RUN_STARTED` 事件。
2. 获取 PR Preview，并将 Diff 字符串截取到最多 40,000 字符。
3. 若存在 `OPENAI_API_KEY`，调用 `{OPENAI_BASE_URL}/chat/completions`，默认模型 `gpt-4o-mini`，要求 JSON Object 响应，温度 0.1，超时 30 秒。提示词将 Diff 视为不可信输入并要求仅报告可操作缺陷。
4. 若没有模型密钥，扫描 GitHub 返回的文件 patch 中新增行，匹配少数硬编码凭据、`eval()` 和疑似动态 SQL 模式。每条 finding 记录文件、行号、类别、严重级别、建议和固定置信度。
5. 两种路径输出都经过 Zod schema 检查：严重级别/类别枚举、文案长度、finding 数量（最多 50）、行号和 confidence 范围。
6. 成功时在 Prisma 事务中创建 Report 与 Findings、更新 Run 和 Task 为 `SUCCEEDED`、写 `RUN_COMPLETED`。模型字段记录模型名，规则模式记录 `local-rules-v1`。
7. 失败时将 Run、Task 更新为 `FAILED`，保存有限长度错误消息并写 `RUN_FAILED`；Controller 查询任务后将失败状态返回页面展示。

本地规则的 overall score 由 100 分开始按 INFO/LOW/MEDIUM/HIGH/CRITICAL 分别扣 1/3/8/18/30 分，最低为 0。该数值只是简单启发式分数，不代表校准后的质量评分。

当前已实现 Redis/in-process 异步 worker、提交限流、报告人工复核和分步骤 Agent event trace；尚未实现模型重试、分布式幂等、SSE、Tool Registry、多步推理或 RAG。队列具有内存回退和死信记录，但仍不是多实例生产级消息平台。

### 任务列表和报告读取

- `GET /api/review-tasks?page=1&pageSize=20`：Zod 将分页参数转为正整数，pageSize 上限 100；只查当前用户任务，按创建时间倒序，并附带最新报告简要统计。
- `GET /api/review-tasks/:id`：通过 `id + userId` 联合查询，避免用户读取他人任务；只返回最新报告和 Findings。
- Findings 按严重级别、创建时间排序。
- 报告、Findings 和执行信息属于不同数据表，避免把业务请求、尝试过程和审核输出混成一个字段。

## 4. API 路由清单

| 方法  | 路由                                         | 认证 | 用途                                          |
| ----- | -------------------------------------------- | ---- | --------------------------------------------- |
| POST  | `/api/auth/register`                         | 否   | 创建账户并返回脱敏用户信息                    |
| POST  | `/api/auth/login`                            | 否   | 校验密码并签发 JWT                            |
| GET   | `/api/auth/me`                               | 是   | 验证 Token 并获取当前用户                     |
| POST  | `/api/github/pull-requests/preview`          | 是   | 获取 PR 元数据、Diff 和最多 100 个文件 patch  |
| POST  | `/api/github/pull-requests/file-content`     | 是   | 读取 PR 变更列表中的受限文本文件              |
| POST  | `/api/review-tasks`                          | 是   | 创建限流受控的异步审核任务                    |
| GET   | `/api/review-tasks`                          | 是   | 查询当前用户任务分页列表                      |
| GET   | `/api/review-tasks/:id`                      | 是   | 查询当前用户任务和最新报告                    |
| PATCH | `/api/review-tasks/reports/:reportId/review` | 是   | 保存报告人工复核状态和说明                    |
| GET   | `/api/health/live`                           | 否   | 进程存活检查，不检查外部服务                  |
| GET   | `/api/health/ready`                          | 否   | 检查 MySQL、Redis、Qdrant；任一不可用返回 503 |

## 5. 前端交互实现

`App.vue` 管理登录/注册视图、当前用户、任务列表、审核创建、任务详情及 Findings 展示。启动时若本地有 Token，就调用 `/auth/me` 验证；失败则清除 Token 并返回登录页。注册成功后前端继续执行登录，之后拉取任务列表。

创建任务时 POST PR URL，等待 API 返回后刷新列表、打开详情并显示状态。Axios 将 API 错误映射为用户可读消息。生产构建由 Nginx 托管 `dist`，单页路由 fallback 到 `index.html`；`/api/` 请求反向代理到 API 容器。

## 6. 数据模型关系

Prisma Schema 定义用户/审核状态枚举及六类核心实体：

```text
User 1 ── N ReviewTask 1 ── N AgentRun 1 ── N AgentEvent
                         │         └── 1 ReviewReport 1 ── N ReviewFinding
                         └────────────────── N ReviewReport
```

- **User**：邮箱唯一，保存密码哈希、昵称、角色及时间戳。
- **ReviewTask**：用户提交的 PR 审核业务记录、当前状态、失败原因与当前 Run。
- **AgentRun**：一次审核执行尝试；包含 attempt、状态、预算/用量、checkpoint 和错误信息等扩展字段。当前代码使用的主要是状态、开始/结束时间和错误消息。
- **AgentEvent**：某次 Run 的事件序列，`(runId, sequence)` 唯一。当前实际只写运行开始、完成、失败事件。
- **ReviewReport**：一次 Run 的摘要、总分、finding 数和模型名称；runId 唯一。
- **ReviewFinding**：报告中的严重级别、类别、说明、文件位置、建议、置信度和证据字段。

外键及索引支持用户任务列表、状态/时间筛选、Run 状态和报告 Finding 查询；相关运行/报告/finding 子记录配置级联删除。用户外键使用 Restrict，避免删除仍有关联任务的用户。

## 7. 健康检查与 Docker Compose

Compose 使用单一 bridge 网络和命名卷保存 MySQL、Redis、Qdrant 数据。MySQL 健康后，Redis 和 Qdrant 也健康，API 才启动；API 镜像启动命令先执行 `prisma migrate deploy` 再运行编译产物。Web 的启动依赖 API healthcheck 成功，宿主机默认通过 `http://localhost:8080` 访问 Nginx。

需注意：API readiness 主动检查 MySQL、Redis、Qdrant，但审核代码只依赖 MySQL；Redis、Qdrant 当前不是业务运行时依赖，却会成为 API 部署门槛。Compose 下 GitHub/模型密钥读仓库根目录 `.env`；本机 API 配置从 API 目录和仓库根目录加载 `.env`。

## 8. 安全边界

- 密码使用 Argon2id 哈希；认证 Token 有效期一小时，敏感字段不返回给浏览器。
- Controller/Service 依据 Guard 注入的用户 ID 隔离任务数据。
- GitHub PR URL 使用固定 API 主机，文件路径限制在 PR 自身变更列表内。
- 模型提示词将 Diff 标为不可信内容；模型没有代码执行或仓库写入工具。
- Web 把 JWT 放在 localStorage，存在 XSS 下 Token 暴露风险；服务端使用一个共享 GitHub Token，不是用户独立 OAuth 授权。
- 模型响应经结构校验，但输出真实性、finding 的文件路径/行号与 Diff 一致性仍需验证和人工复核。

## 9. 端到端流程

```mermaid
sequenceDiagram
    participant U as 用户浏览器
    participant W as Vue / Nginx
    participant A as NestJS API
    participant G as GitHub API
    participant M as 模型 API（可选）
    participant DB as MySQL

    U->>W: 输入 PR URL 并提交
    W->>A: POST /api/review-tasks + Bearer JWT
    A->>A: Guard 验证 JWT 并装载当前用户
    A->>G: 验证 URL 后读取 PR 元数据
    G-->>A: PR 信息
    A->>DB: 创建 ReviewTask
    A->>DB: 创建 RUNNING AgentRun 和 RUN_STARTED
    A->>G: 获取 Diff 与 changed files
    alt 配置模型密钥
        A->>M: 单次 JSON Chat Completion
        M-->>A: JSON 审核结果
    else 无模型密钥
        A->>A: 对新增 Diff 行执行有限本地规则
    end
    A->>A: Zod 校验审核结果
    A->>DB: 事务保存 Report/Findings 并更新状态
    A-->>W: 返回任务与最新报告
    W->>A: GET /api/review-tasks/:id
    A->>DB: 按 taskId + userId 查询
    A-->>W: 返回最新报告与问题列表
    W-->>U: 展示状态、摘要、分数和 findings
```

## 10. 当前已验证状态

截至 2026-12-23，本机 `pnpm build` 已通过，前端与后端均可完成构建；`pnpm test` 与现有 GitHub URL parser 测试通过；前端 Lint 已收敛为零警告门禁。Docker Compose 已将核心 API 强依赖收敛为 MySQL，并对 API 镜像构建增加了依赖完整性校验，但因当前环境 Docker Desktop daemon 未运行，尚未现场验证容器迁移、数据库启动和前端代理的端到端结果。详细边界和面试表达见 [Problem.md](Problem.md)。

## 11. 交付成熟度与后续演进

当前项目已经具备可演示的端到端闭环：

- 前端已具备登录、注册、恢复会话、任务列表、创建审核、报告详情、状态标签和 API 健康状态展示。
- 后端已具备 Zod 入参校验、Argon2id 密码、JWT 鉴权、用户任务隔离、GitHub 数据读取、结构化模型审核和本地规则降级。
- 数据层已具备 Task、Run、Event、Report、Finding 的关系模型和迁移脚本。
- Docker Compose 已将核心审核链路调整为只强依赖 MySQL；Redis/Qdrant 不再阻断前后端和审核主流程。
- 本机构建、类型检查、Lint 与现有测试已形成自动质量门禁。

已完成分布式幂等键持久化、Redis 处理锁、指数退避重试和 SSE 实时任务流。剩余生产化能力主要包括：向量检索、OAuth、多租户凭据隔离、可观测性、备份恢复演练和更完整的安全审计。当前异步队列、提交限流、人工复核和 Agent step trace 已具备 MVP 闭环。
