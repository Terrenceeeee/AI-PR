# PR Sentinel：面试准备与运行状态

本文只描述仓库中实际存在的实现。架构、模块和数据流详见 [Architecture.md](Architecture.md)；这里集中记录能否运行、已知边界和面试回答提纲，避免重复讲解实现细节。

## 当前可运行性（2026-12-02）

**源码构建和静态检查通过，本机完整业务启动尚未验证成功；当前 Docker Compose 不能正常提供 Web/API。**

本次实际检查结果：

- `pnpm build`：通过；API Nest 构建和 Web TypeScript/Vite 构建均成功。Web 有约 995 KB 的 JS bundle 体积警告，不是构建失败。
- `pnpm lint`：通过。
- `pnpm test`：通过；API 现有 7 个 GitHub URL parser 测试通过。Web 当前没有测试文件，使用 `--passWithNoTests` 通过。
- `docker compose config --quiet`：通过，只说明 Compose 配置能解析，不代表镜像或服务已成功运行。
- `docker compose ps -a`：MySQL、Redis、Qdrant healthy；API 容器反复重启，Web 处于 Created，尚未对外提供服务。
- API 容器日志报 `ERR_INVALID_PACKAGE_CONFIG`，指出镜像内 Prisma 包的 `package.json` 无效/为空；因此迁移命令尚未运行完成，API 健康检查失败，依赖 API 健康状态的 Web 也无法启动。
- 尝试无缓存构建时，Docker 网络访问 Debian/npm/Prisma 下载源不稳定（出现 Debian `502`、npm/Prisma `ECONNRESET`）。这会阻止重新构建修复后的镜像。不要把网络错误误判为应用代码构建错误。

**结论**：可以说“本地代码构建、Lint 和已有测试通过；Docker 镜像运行链路当前有 Prisma 安装损坏及外部下载源不稳定问题，端到端启动还未通过”。不要说“Docker 一键启动已验证成功”。数据库卷仍保存数据，不要用 `docker compose down -v` 作为排错方式。

## 面试演示前检查

网络和镜像问题解决并成功构建后，才按 `docker compose up --build` 启动并访问 `http://localhost:8080`。首先执行 `docker compose ps`，再分别检查 `docker compose logs api`、`docker compose logs web`。API 活跃检查为 `/api/health/live`，依赖就绪检查为 `/api/health/ready`；后者还会检查 Redis 和 Qdrant。

演示前还需：

1. 在 UI 注册演示用户，确认登录、任务创建、列表和详情链路。
2. 选一个可公开访问的 GitHub PR；私有仓库依赖 API 侧的只读 GitHub Token。GitHub 404 也可能意味着仓库不可见。
3. 要演示模型结果时，确认 API 环境中的 `OPENAI_API_KEY`、模型名、Base URL 与出网能力；否则明确说明使用 `local-rules-v1`，它只是有限规则检查。
4. Docker Compose 使用仓库根目录 `.env` 配置密钥；本机开发环境的 API 可从 `apps/api/.env` 加载。不要提交实际密钥、JWT 或用户数据。
5. 确认 JWT Secret 在重启间稳定，否则旧 Token 会失效；当前 Compose 在未配置时为进程生成随机 Secret。

## 当前边界与可改进方向

- **审核是同步的**：创建任务的 HTTP 请求等待 GitHub 和模型调用。后续可引入 BullMQ/worker、有限重试、幂等和取消机制，但这会带来最终一致性和部署复杂度。
- **不是自主 Agent，也没有 RAG**：模型路径是单次 JSON 格式的 Diff 审核；没有多步规划、工具调度、Embedding 或向量检索。
- **规则覆盖很窄**：本地模式只检测少数 Diff 新增行模式。得分是按严重度扣分的简单启发式分数，并非经过校准的代码质量指标。
- **输入有上限**：Diff 截取 40,000 字符；GitHub 文件列表请求最多 100 条；文件内容上限 1 MB。大型 PR 可能没有完整覆盖。
- **模型输出需要人审**：Zod 验证字段类型和范围，不证明结论真实，也不验证模型给出的路径/行号确实对应 Diff。需要证据展示、覆盖率提示及人工标注集评估。
- **GitHub 凭证是服务端共享配置**：当前没有每个用户独立 OAuth 授权；多租户生产系统应采用最小权限、凭据隔离、审计和轮换。
- **浏览器 Token 放在 localStorage**：实现简单，但 XSS 可读取；生产方案需评估安全 Cookie、CSRF 与 CSP。
- **基础设施与实际使用不完全一致**：Redis 目前只用于 readiness 检查；Qdrant 目前只用于 Compose 和 readiness 检查，审核链路没有使用它们。可在确认无后续需求后移除，或真正接入队列/向量检索。
- **自动化测试不足**：当前 API 测试仅覆盖 PR URL 解析的 7 种有效/无效情况；Web 没有测试，尚缺 Service/Controller、越权、数据库集成和外部 API mock 测试。
- **其他生产能力未实现**：无登录/任务限流、OAuth、邮箱验证、找回密码、审计、指标告警、备份恢复演练和生产级密钥管理。

## 面试问题与回答要点

### 1. 请介绍项目做了什么，以及一条审核请求如何完成？

Vue 工作台通过 Axios 调 NestJS API；JWT Guard 识别用户后，后端解析并校验 GitHub PR URL，向 GitHub 读取 PR 元数据和 Diff。审核器选择 OpenAI-compatible 单次 JSON 审核，或无模型密钥时使用本地规则。输出经 Zod 校验后写入 MySQL 的 Task/Run/Event/Report/Finding，前端再按当前用户查询并展示结果。当前同步执行，不是异步 Agent 系统。

### 2. Task、Run、Event、Report、Finding 为什么分表？

Task 表示一次业务请求，Run 表示一次执行尝试，Event 是执行事件，Report 表示某次执行的审核总结，Finding 表示报告中的单条问题。拆分使状态、尝试和 findings 可查询，也为以后重试保留模型；当前只实现基础开始/成功/失败事件，并没有完整步骤追踪。

### 3. 登录密码与 JWT 如何处理？

密码用 Argon2id 哈希，登录时 verify；不保存可逆密码。登录成功签发包含 `sub`、邮箱、角色的 JWT，客户端用 Bearer 发送。Guard 验签和校验 payload 后再查询用户，构造安全用户对象给 Controller。邮箱或密码错误统一返回，降低账号枚举信息泄露。

### 4. 为什么 Guard 验证 JWT 后仍查询数据库？代价是什么？

JWT 验签证明令牌由服务签发且未过期；数据库查询确认用户仍存在，并得到当前的公开用户资料。代价是每个受保护请求多一次数据库读取、降低 JWT 完全无状态的优势；可考虑短期缓存，但要处理缓存失效和用户禁用的一致性。

### 5. 如何限制 SSRF 与文件越权？

只接受 HTTPS、精确主机 `github.com` 和限定路径格式的 PR URL；请求 API 时主机固定为 `api.github.com`。文件内容读取先验证路径属于该 PR 的变更文件、拒绝删除文件，再用 PR head SHA 读取。仍可继续加强 URL/重定向策略、路径边界测试和 GitHub 响应校验。

### 6. 怎样保证模型输出安全、可用？

提示词要求把 Diff 当作不可信输入并仅返回 JSON；JSON 解析后由 Zod 限定枚举、长度、finding 数量和置信度范围。它只能保证结构，不能保证事实。应要求可定位证据、核对路径/行号、展示人工复核状态，并用人工标注集测 precision/recall/F1。

### 7. 本地规则的作用和局限是什么？

无模型密钥时也可以演示完整数据流。规则扫描 Patch 中新增行的少数硬编码凭据、`eval`、可疑 SQL 拼接模式。命中可能误报、未命中也不代表安全；得分按 finding 严重级别扣分，只是启发式信号。

### 8. 为什么现在没有用 Redis 和 Qdrant？它们为何影响 readiness？

它们是后续扩展的基础设施；目前代码只在 readiness 检查 Redis ping 和 Qdrant health，并未用于任务队列、缓存或向量检索。Compose 将 API 依赖设为它们 healthy，因此任一未就绪会阻止 API 启动。这是部署上的额外耦合，应按 MVP 的真实依赖决定是否保留。

### 9. 为什么任务创建是同步的？下一步怎样改？

同步链路实现简单、便于 MVP 展示，但请求时长受 GitHub/模型延迟影响，并占用 API 连接。下一步让 API 创建 task 后立即返回 ID，BullMQ worker 执行，配合状态机、退避重试、幂等键、超时和取消，再用轮询或 SSE 推送状态。需要处理重复消费和最终一致性。

### 10. 大型 PR 和审核预算如何处理？

目前 Diff 限 40,000 字符，变更文件最多取 100 条，文件内容限 1 MB，可能截断或漏检。可分页读取、按文件/块切分和排序、设定 Token/费用预算、记录实际覆盖范围，并在报告中明确未分析内容，而不是静默给出“完整审查”印象。

### 11. 如何测试安全和业务正确性？

现有 7 个单测验证 PR URL 接受/拒绝场景。下一步给 GitHub、LLM 和 Prisma 加 mock/测试数据库，覆盖注册重复邮箱、认证失效、用户间任务隔离、模型格式异常、事务回滚、速率限制以及前端加载/失败态；在 CI 中跑 build/lint/test。

### 12. 当前项目能运行吗？Docker 为什么失败？

如实回答：本机 `pnpm build`、`pnpm lint` 和 `pnpm test` 已通过，但 Web 没有测试文件；Compose 语法检查通过。当前容器中 API 因 Prisma 包清单损坏而重启，Web 依赖 API 健康检查所以没有启动。重建时外部 Debian/npm/Prisma 下载源又发生 502/连接重置，因此 Docker 一键启动尚未验证成功。不要把 Compose 配置解析成功说成应用已经可用。

### 13. 如果有两天继续开发，优先级是什么？

先确保一键构建和启动稳定，添加 Docker CI 验证；随后补任务隔离和外部失败路径测试；接着做异步队列/超时重试，再提供可恢复的 SSE 状态流；最后建设 Golden Dataset 衡量审核质量。先提高可复现性和正确性，再扩大 Agent/RAG 的复杂度。

### 14. 平时用AI辅助开发，如何保证代码质量？

- 加设严格约束：代码风格和当前的项目是相同的，代码风格不同会导致当前项目的代码质量参差不一，而且会导致后续的维护不易，后端要用ZodDTO僬侥，密码用argon2哈希，邮箱重复直接抛一个ConfilctException,不要进行加入额外的依赖，还需要加一个入参边界说明，同时设置单元测试
- 进行静态&类型检查，逻辑保证通顺，生成代码结束后让AI自己检查复述一遍，出现错误立马修改，尤其是一些情况下会出现重复依赖，空指向，数据库/运行时校验，必要时采用一个LLM生成，再来另一个LLM评测
- 禁止LLM生成一堆`as unknown as any`这样的类型模糊，必要时采用类型守卫/断言，所有外部入参都进行强制的Zod校验，数据库侧查看有没有include/select导致过度查询，而且需要确认所有的数据库的密码都需要在env读取，且env内的SECRET_PASSWORD/PASSWORDHash永远不可以被外界查询到
- 安全层：需要的接口是否都挂载了JwtAuthGuard，角色判断是否正确，能否越权访问他人的数据库，不可以写在死代码中，密码用argon2/bcrypt哈希
- Docker配置：严格检查端口映射是否正确，服务名/网络都需要正确；nginx代理proxy_pass路径必须规范复核，镜像构建时刻确定没有把本地密钥打包进去
- 测试层：要 Service 方法（登录、注册、权限判断），让 AI 写完业务同时配套写 jest 单测
  测试用例至少包含：正常成功、参数非法、权限不足、重复数据

- ai写的代码不要一次性打断提交，切成小的commit，一个功能一个提交，便于回滚版本，错误订正，commit message写清楚，方便后面出问题直接回滚到具体的地方；Git暂存区记得要多查看，防止提交/暂存了一些我们不需要提交的文件，防止提交一些忽略文件等造成不必要的错误
- 长期提升：建立自己项目的 “知识库“
  把项目固定的样板代码、模块模板、异常规范、nginx 模板、prisma 最佳实践，保存起来。
  后续让 AI**基于样板续写**，而不是从零生成，一致性和质量会稳定很多。
  比如你现在的：Zod 管道、Jwt 守卫、CurrentUser 装饰器、AuthService 模板，都可以作为基准。

## 一分钟项目介绍

“这是一个 Vue 3 + NestJS 的 GitHub PR 审核 MVP。用户通过 Argon2id/JWT 认证后提交 PR URL；后端限定 GitHub 地址并读取 PR Diff，调用 OpenAI-compatible 模型做单次结构化审核，或在没有模型密钥时执行有限本地规则。结果经 Zod 校验后保存到 MySQL，并按用户身份展示任务和 findings。当前实现同步、没有 RAG/多步 Agent，基础构建和 lint 测试已通过；Docker 镜像在 Prisma 依赖和构建网络方面仍需修复验证。”
