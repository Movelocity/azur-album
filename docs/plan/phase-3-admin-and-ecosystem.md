# Phase 3：管理后台与生态工具

**目标**：补齐管理员能力、系统可观测性、命令行工具，让 Azur Album 从“个人可用”走向“可运维、可批量管理”。  
**预期周期**：3–4 周  
**准入标准**：管理员可通过 Web 管理用户和查看存储统计；CLI 能独立完成导入/扫描/统计等运维操作。

---

## Task 3.1 用户管理前端页面

**问题描述**：后端已提供用户列表、审批、禁用 API，但 Web 端没有管理员用户管理界面。

**验收标准**：
- 新增 `/admin/users` 页面（仅 admin 可访问）。
- 展示用户列表：用户名、状态（pending/active/disabled）、角色、注册时间、存储使用。
- 支持对 pending 用户“批准”，对 active 用户“禁用/启用”。
- 实现 `DELETE /api/users/:id`（后端缺失），删除用户时物理删除其 `/data/users/{username}` 目录及数据库记录。
- 删除操作需二次确认，并提示数据不可恢复。

**相关文件**：
- `packages/server/src/routes/users.ts`
- `packages/server/src/services/user-service.ts`（如不存在则新建）
- `packages/web/src/App.tsx`
- 新增 `packages/web/src/pages/admin/Users.tsx`

---

## Task 3.2 存储统计前端页面

**问题描述**：后端已实现 `/api/stats/storage` 与 `/api/users/:id/stats`，前端无展示页面。

**验收标准**：
- 新增 `/admin/stats` 页面，展示：
  - 总存储空间、图片/视频数量、用户数。
  - 按用户分列的存储占用 Top 10。
  - 近 30 天上传趋势（可选，首期可仅展示总数）。
- 普通用户可在个人设置页查看自己的存储统计（调用 `/api/users/me/stats` 或等价端点）。
- 数据可视化使用轻量图表库（优先使用项目已有依赖，避免引入重型库）。

**相关文件**：
- `packages/server/src/routes/stats.ts`
- `packages/web/src/App.tsx`
- 新增 `packages/web/src/pages/admin/Stats.tsx`

---

## Task 3.3 Admin 扫描/导入增强

**问题描述**：
- `admin import` 只匹配顶层文件，不递归子目录。
- 导入源路径未限制在 `DATA_DIR` 内，且缺少边界限制。
- `scan worker` 不识别文件内容变化，也不清理空相册。

**验收标准**：
- `POST /api/admin/import` 支持递归导入子目录。
- 源路径必须位于 `DATA_DIR` 下，绝对路径超出范围时返回 400。
- scan worker 支持按 mtime/checksum 识别已变化的文件并更新 metadata。
- 扫描后若相册为空且非用户手动创建，可清理空相册（需可配置开关）。
- 扫描任务结果返回新增/更新/删除/跳过的数量统计。

**相关文件**：
- `packages/server/src/routes/admin.ts`
- `packages/server/src/workers/scan-worker.ts`

---

## Task 3.4 命令行工具 CLI（packages/cli）

**问题描述**：PRD/TECH_DESIGN/AGENTS.md 均要求提供 Linux CLI，但 `packages/cli` 完全未创建。

**验收标准**：
- 新建 `packages/cli`，技术栈与 server 一致（Node.js + TypeScript）。
- 至少实现以下命令：
  - `azur users list`：列出用户及状态。
  - `azur users create <username>`：创建用户并设置密码/管理员状态。
  - `azur import <sourceDir> --user <username>`：批量导入目录到用户相册。
  - `azur scan --user <username>`：触发扫描任务并等待结果。
  - `azur keyframes --user <username>`：为视频生成关键帧。
  - `azur stats`：输出存储统计。
- CLI 通过 API Key 或管理员账号认证，不直接操作数据库。
- 提供 `--help` 与退出码规范（成功 0，业务错误 1，系统错误 2）。

**相关文件**：
- 新增 `packages/cli/package.json`
- 新增 `packages/cli/src/index.ts`
- 新增 `packages/cli/src/commands/*.ts`
- `pnpm-workspace.yaml`
- `AGENTS.md`

---

## Task 3.5 相册共享权限

**问题描述**：PRD/TECH_DESIGN 设计了 `album_shares` 表，支持相册级共享（readonly/editor），当前未实现。

**验收标准**：
- 数据库新增 `album_shares` 表：album_id、user_id、role（readonly/editor）、created_at。
- 后端 API：
  - `POST /api/albums/:id/shares`：添加共享用户。
  - `GET /api/albums/:id/shares`：列出共享。
  - `DELETE /api/albums/:id/shares/:userId`：移除共享。
- 权限中间件支持：只读共享用户可查看/下载，不可修改/删除；editor 可上传/编辑标签/删除自己上传的资源。
- 前端 `AlbumDetail` 提供“共享管理”按钮，弹出用户选择器。

**相关文件**：
- `packages/server/src/db/schema.ts`
- `packages/server/src/routes/albums.ts`
- `packages/server/src/middleware/auth.ts`
- `packages/web/src/pages/AlbumDetail.tsx`

---

## Task 3.6 结构化日志与可观测性

**问题描述**：生产环境仍启用 `pino-pretty`；worker 用 `console.log`；无审计日志与限流。

**验收标准**：
- 生产环境（`NODE_ENV=production`）使用 JSON 结构化日志，禁用 `pino-pretty`。
- worker 改用 pino logger，与 API 日志格式一致。
- 配置 BullMQ `removeOnComplete`/`removeOnFail`，避免 Redis 无限堆积。
- API 进程监听 SIGTERM/SIGINT，优雅关闭 Fastify、DB Pool、Redis、BullMQ。
- （可选）为管理员操作（用户审批/删除、导入、扫描）写审计日志到 `audit_logs` 表或单独日志流。

**相关文件**：
- `packages/server/src/index.ts`
- `packages/server/src/workers/index.ts`
- `packages/server/src/queues/index.ts`
- `packages/server/src/config.ts`

---

## 阶段退出检查清单

- [x] `/admin/users` 可审批、禁用、删除用户。
- [x] `/admin/stats` 可查看全局存储统计。
- [x] `pnpm --filter @azur-album/cli build` 成功，CLI 命令可执行。
- [x] 相册可共享给其他用户并区分 readonly/editor 权限。
- [x] 生产日志为 JSON，worker 不再输出 console.log。

*完成时间：2026-07-31*  
*验证：`pnpm typecheck && pnpm test && pnpm build` 全部通过。*
