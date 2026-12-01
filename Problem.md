# PR Sentinel：项目注意事项与面试准备

本文记录当前 MVP 的实际能力、限制，以及面试中需要能够解释的设计取舍。不要把尚未实现的能力描述成已完成。

## 当前版本实际做到了什么

- 注册、登录、Argon2id 密码哈希、JWT Bearer 认证、`/auth/me`。
- 用户创建 GitHub PR 审核任务；后端校验 PR URL 并从 GitHub 获取 PR 信息，不相信客户端提交的 owner/repository/number/title。
- 后端可获取 Diff、变更文件 patch 和受限的 PR 文件内容。
- 单次同步审核：配置 OpenAI-compatible API 时请求模型 JSON 输出并用 Zod 验证；没配置密钥时执行有限的本地规则检查，报告标记为 `local-rules-v1`。
- MySQL 持久化 `ReviewTask`、`AgentRun`、`AgentEvent`、`ReviewReport`、`ReviewFinding`。API 按当前认证用户过滤任务列表和详情。
- Vue 工作台提供注册/登录、任务创建、列表、详情、finding 展示和退出登录。

## 面试演示前检查

1. 使用 `docker compose ps` 确认依赖容器正常，`/api/health/ready` 返回依赖状态。
2. API 和 Web 分别启动后，在 UI 注册演示账号。
3. 用浏览器确认要演示的 PR 存在并对 API 凭据可读。若仓库私有，在后端 `.env` 配置只读 GitHub Token；404 既可能是 PR 不存在，也可能是私有仓库没有权限。
4. 若演示 LLM，确认服务端 `OPENAI_API_KEY`、模型和网络可用；否则明确说明当前展示的是有限规则模式，不要称它为 LLM 结果。
5. 检查 `git status`，确认 `.env`、令牌、用户数据和 `node_modules` 没有进入提交。
6. 密钥或密码曾经出现在聊天、截图、终端录屏或 Git 历史时，应轮换。面试录屏不要展示密钥或 JWT。

## 已知限制与可改进点

- **同步执行**：创建任务会等待 GitHub 与 LLM 请求，容易受网络、超时和平台请求时限影响。下一步可用 BullMQ 将 task 与 worker 解耦，增加有限重试、幂等和取消。
- **规则模式覆盖有限**：只检查少数高信号模式，会误报、漏报；分数是简单风险扣分，不是代码质量的统计学评分。它不能代替人工审查或完整安全扫描。
- **LLM 输出不确定**：Zod 只保证结构，不保证事实正确。应把 finding 的证据和 Diff 行号展示给用户，做人审；需要用固定数据集评估 precision/recall 和误报率。
- **Diff 截断**：模型输入最多 40,000 字符；GitHub 文件列表当前读取最多 100 条。大型 PR 需要分页、分片/摘要和预算控制，避免静默漏检。
- **只读文件限制**：文件读取只接受 PR 文件列表中的路径，使用 PR head SHA 定位内容；文件大小限制 1 MB。大型/二进制文件不能按普通文本处理。
- **私有仓库访问**：目前采用服务端单一 `GITHUB_TOKEN`，不是每个用户的 GitHub OAuth 授权。多租户部署不能共享高权限 token；应最小授权、定期轮换并审计访问。
- **Token 存储**：Web 演示版将 JWT 放在 `localStorage`，实现简单但若出现 XSS 会有被读取风险。正式产品应评估 HttpOnly/Secure/SameSite Cookie、CSRF 防护和 CSP。
- **限流/滥用保护**：处理了 GitHub 429，但尚无应用层登录/创建任务限流、配额、账单和全局并发控制。
- **Agent 能力**：当前不是自主 ReAct Agent；没有 Tool Registry/Dispatcher、多步规划或 checkpoint。配置模型时是一次结构化 Diff 审核请求。
- **RAG 与向量库**：Qdrant 在 Compose 和 readiness 检查中，但当前审核链路没有 embedding、知识文档入库或检索，因此不能声称已实现 RAG。
- **异步实时体验**：当前没有 SSE 时间线、事件游标断线恢复或取消接口。数据库有基础 run/event 记录，但事件只记开始/结束，不是完整 Agent step trace。
- **自动化质量**：目前有 GitHub URL parser 单元测试和构建/lint；还应补 Service/Controller/前端组件/数据库集成测试、越权测试及外部 API mock。
- **前端包体积**：当前 Element Plus 全量引入导致生产构建提示 JS chunk 超过 500 KB。后续可配置按需组件导入和路由级动态加载，降低首屏资源；当前不影响构建和功能。
- **线上安全与运维**：当前没有 OAuth、邮件验证、密码找回、审计日志、生产级 secrets manager、迁移回滚策略、指标/告警、备份恢复演练。

## 面试问题及回答提纲

### 1. 为什么用 Task、Run、Event、Report 分开建模？

Task 表示用户的一次业务审核；Run 表示一次实际执行（未来可重试而不覆盖历史）；Event 是运行过程的可追溯记录；Report 和 Finding 是输出结果。这样可以保留重试、执行状态和报告历史，而不是把所有信息塞进一个 JSON 字段。

### 2. 为什么不让前端传用户 ID 或仓库信息？

用户 ID 从验证后的 JWT 对应数据库用户中取得；仓库 owner/name/PR number/title 从 GitHub PR URL 和 API 响应生成。客户端值不可信，详情查询也把 `id` 和 `userId` 同时放入数据库条件，避免 IDOR。

### 3. 密码是怎么保存的？为什么不是加密？

用 Argon2id 单向哈希，验证时用 Argon2 verify。密码不需要被还原，所以不使用可逆加密。还应讨论参数成本、登录限流和凭证轮换。

### 4. JWT Guard 如何工作？

从 Bearer Header 提取 Token，验签和有效期，再按 `sub` 查当前用户，最后把安全字段放到请求上下文。Guard 不直接信任客户端用户信息。JWT 被盗仍可重放，所以要缩短有效期并安全保存。

### 5. 如何避免 PR URL 造成 SSRF？

只允许精确的 `https://github.com/{owner}/{repo}/pull/{number}` 形式；服务端请求主机固定为 `api.github.com`，不把用户输入拼成请求 host。还对文件路径做列表归属校验。

### 6. LLM 输出如何保证可用？

用 system 指令要求 JSON，再解析并通过 Zod schema；枚举、长度、数量、置信度等都有约束。结构合法不等于结论正确，仍需证据、人工复核和 benchmark。

### 7. 如何防 Prompt Injection？

Diff 被视为不可信数据，指令中明确禁止遵从 Diff 内文本；当前 MVP 不向模型提供 Shell、SQL 或仓库写入工具，限制模型输出为 findings JSON。未来仍需对工具参数做 allowlist、权限和预算控制，并测试恶意注释/README。

### 8. 为什么保留本地规则模式？

让项目在没有外部模型凭证或网络时仍可演示端到端链路；报告明确标记 `local-rules-v1`，不伪装成 AI。其代价是覆盖有限，会漏报/误报，不能代替模型或人工审查。

### 9. 为什么下一步应引入队列？

当前创建请求同时等待 GitHub 与模型，延迟和失败会占用 HTTP 请求。队列可立即返回 task id，由 worker 执行，结合状态机、重试、幂等和退避策略提高可靠性。代价是引入最终一致性和更多运维复杂度，所以 MVP 暂缓。

### 10. 如何衡量审核质量？

准备人工标注的 Golden Dataset，按 finding 级别匹配 precision、recall、F1，并分别统计安全/bug 等类别；记录模型、提示词、成本、延迟和 token。不能只看“找到的问题数量”，因为误报会降低可用性。

### 11. 如何处理大型 PR？

当前有截断和页数限制，可能遗漏尾部内容。生产实现需分页拉取 changed files，按文件/块分片，优先级排序和预算控制，保存每个 chunk 的覆盖信息，并在报告中明确未分析范围。

### 12. 如果让你再做两天，优先做什么？

先补 API 单元/集成和越权测试；然后接入 BullMQ 实现异步 worker 与重试；再做 SSE 可恢复 timeline；最后建立小型 Golden Dataset 验证规则/模型效果。优先顺序由可靠性和用户可见价值决定，而不是先堆多 Agent 名词。

## 诚实的项目介绍建议

“我做了一个 Vue + NestJS 的 GitHub PR 审核 MVP：JWT/Argon2 认证，服务端校验 PR 并读取 Diff，审核可切换 OpenAI-compatible 结构化输出或本地规则模式，Zod 验证结果后把 task/run/event/report/finding 存进 MySQL，页面按用户权限展示报告。为了控制实习项目复杂度，当前审核是同步单次调用，暂未做队列、RAG、SSE 和多步 Agent；我能解释各自解决的问题，以及下一步如何逐步加上并用 benchmark 验证。”
