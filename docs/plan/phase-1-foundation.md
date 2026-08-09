# Phase 1：基础稳定化

**目标**：修复会阻断日常使用或导致数据不一致的缺陷，建立工程底线（测试、错误处理、部署配置）。
**预期周期**：2–3 周  
**准入标准**：本阶段完成后，现有主流程（注册/登录/上传/浏览/标签）应能在本地 Docker 环境稳定运行，不再出现 500 白屏或数据错乱。

---

## Task 1.1 修复 docker-compose.yml 环境变量语法错误

**问题描述**：`docker-compose.yml` 中 `PORT: ${PORT:-9130}}` 多了一个 `}`，实际解析为 `9130}`，会导致 Fastify 监听端口失败。

**验收标准**：
- `docker compose config` 不报错。
- `api` 服务启动后监听 `9130`（或 `${PORT}` 实际值）。
- worker 服务不再冗余传入 `PORT`（worker 不监听端口）。

**相关文件**：
- `docker-compose.yml`

---

## Task 1.2 视频播放支持 HTTP Range（可拖动进度条）

**问题描述**：当前 `/api/assets/:id/download` 直接流式返回完整文件，未处理 `Range` 请求。大视频无法 seek，Safari/移动端可能无法播放。

**验收标准**：
- 后端新增或复用下载接口支持 `Range: bytes=...`，返回 `206 Partial Content`。
- `VideoDetail.tsx` 与 `MediaLightbox.tsx` 的视频源使用支持 Range 的接口。
- 本地上传一个 500MB 视频，可在 Chrome/Safari 中拖动进度条并正常播放。
- 单元测试覆盖 Range 请求解析与响应头。

**相关文件**：
- `packages/server/src/routes/assets.ts`
- `packages/web/src/pages/VideoDetail.tsx`
- `packages/web/src/components/MediaLightbox.tsx`

---

## Task 1.3 认证会话可靠性（Token 刷新与 401 统一处理）

**问题描述**：
- `AuthContext.login` 未将 access token 写入 localStorage，与 `api.ts` 的读取逻辑不一致。
- access token 15 分钟过期后无自动刷新，所有 API 返回 401，页面停留在原界面。

**验收标准**：
- 登录/注册成功后 access token 写入 localStorage（同时保留 httpOnly refresh cookie）。
- `api.ts` 拦截 401，先调用 `/api/auth/refresh`，成功后重试原请求；刷新失败则清缓存并跳转 `/login`。
- `AuthContext.checkSession` 向后端拉取最新用户状态（含禁用/审批状态）。
- 首个用户自动 admin/active 时，注册页提示不再显示“等待管理员审批”。

**相关文件**：
- `packages/web/src/contexts/AuthContext.tsx`
- `packages/web/src/services/api.ts`
- `packages/web/src/pages/Register.tsx`

---

## Task 1.4 文件系统与数据库操作原子化

**问题描述**：相册/资源移动、重命名时先执行 `fs.rename` 再更新数据库事务。DB 失败时文件已移动但记录仍是旧路径，导致文件系统与数据库不一致。

**验收标准**：
- 移动/重命名流程改为：先开启事务 → 更新数据库路径 → 事务提交后执行文件系统移动。
- 创建相册时先 insert 再 mkdir；insert 失败不创建目录。
- 新增集成测试验证：DB 失败后文件路径保持不变。
- **最终一致性兜底**：若文件系统 rename 在 DB 提交后失败（如权限、磁盘满、用户手动改目录），记录错误并可触发该用户的扫描任务重建索引，将“DB 有记录但文件缺失”的资产标为 orphaned，将“文件存在但 DB 无记录”的文件重新导入。

**相关文件**：
- `packages/server/src/services/album-service.ts`
- `packages/server/src/services/asset-service.ts`
- `packages/server/src/workers/scan-worker.ts`

---

## Task 1.5 引入基础测试覆盖

**问题描述**：项目当前无任何测试，`pnpm test` 因找不到测试文件直接失败。长期迭代风险极高。

**验收标准**：
- 配置 vitest（server/web 分别配置）。
- server 端至少覆盖：健康检查、`/api/auth/register` 首个用户提升为 admin、`/api/assets/:id/download` Range 响应。
- web 端至少覆盖：`formatBytes` 工具函数、AuthContext 初始状态。
- `pnpm test` 在 CI 与本地均通过。
- 文档更新：在 `AGENTS.md` 说明测试命令。

**相关文件**：
- `packages/server/package.json`
- `packages/web/package.json`
- 新增 `*.test.ts` / `*.test.tsx`

---

## Task 1.6 全局错误处理与错误边界

**问题描述**：前端组件 render 异常导致整页白屏；后端未注册全局错误处理，异常响应格式不统一。

**验收标准**：
- 前端新增 `ErrorBoundary`，捕获任意 render 错误并展示友好降级 UI（含返回首页/重新加载按钮）。
- 后端注册 `setNotFoundHandler` 与 `setErrorHandler`，统一返回 `{ success: false, error: { code, message } }`。
- 路由参数（`:id` 等 UUID）在进入业务逻辑前校验，非法 UUID 返回 400 而非 500。
- tus 协议层错误也尽量包装为统一错误格式。

**相关文件**：
- `packages/web/src/App.tsx`（或新增 ErrorBoundary 组件）
- `packages/server/src/index.ts`
- 各路由文件 `packages/server/src/routes/*.ts`

---

## 阶段退出检查清单

- [ ] `docker compose up` / `make up` 能启动单 server 容器（SQLite + 媒体数据在 `./data`）。
- [ ] 注册、登录、创建相册、上传图片/视频、播放视频、打标签主流程手动跑通。
- [ ] 视频进度条可拖动。
- [ ] 登录 15 分钟后无感刷新或正确跳转。
- [ ] `pnpm test` 通过。
