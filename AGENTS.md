# AGENTS.md — Azur Album

自托管个人媒体相册。用户在文件系统层面保留完全掌控：顶层相册 + **作品集**（一层子目录）组织内容；单图/视频/作品集均有独立详情页。

## 执行原则

1. **单一路径**：每个任务只有一条 canonical 命令序列，禁止在等价命令间自行选择（如 `pnpm dev` vs `make dev`）。
2. **先预检后执行**：涉及开发/构建/测试前，先运行 `bash scripts/preflight.sh`；失败则按输出修复，不试探性重试。
3. **按需加载**：本文件仅含路由与边界；详细步骤读 `references/<topic>.md`，禁止凭记忆补全。
4. **规则即断言**：文档一致性由 `bash scripts/validate-agents.sh` 保障，修改路由表后必须跑通该脚本。

## 任务路由表

| 意图 | 触发词 | 执行（唯一路径） | 详情 |
|------|--------|------------------|------|
| 环境预检 | 任何开发/构建/测试任务开始前 | `bash scripts/preflight.sh` | — |
| 首次启动 | 新 clone、环境未就绪 | `pnpm install` → `make service-up` → `pnpm db:push` → `make dev` | [dev-bootstrap](references/dev-bootstrap.md) |
| 日常开发 | 改代码、本地调试 | `make dev` | [dev-bootstrap](references/dev-bootstrap.md) |
| 仅后端 | 调试 API/worker | `make dev-server` | [dev-bootstrap](references/dev-bootstrap.md) |
| 仅前端 | 调试 UI | `make dev-web` | [dev-bootstrap](references/dev-bootstrap.md) |
| 同步 schema | 编辑 `schema.ts` 后（本地） | `pnpm db:push` | [database](references/database.md) |
| 生产迁移 | 部署/发版 schema 变更 | `pnpm --filter @azur-album/server db:generate` → `db:migrate` | [database](references/database.md) |
| 构建 | build、打包 | `make build` | — |
| 类型检查 | typecheck | `make typecheck` | — |
| 测试 | test | `pnpm test` | — |
| 生产启动 | 本地跑 build 产物 | `make start` | [dev-bootstrap](references/dev-bootstrap.md) |
| Docker 部署 | 正式部署、NAS | `make up` | [dev-bootstrap](references/dev-bootstrap.md) |
| 停止容器 | 停 Docker | `make down` | [dev-bootstrap](references/dev-bootstrap.md) |
| 准备数据目录 | 确保 `./data` 存在 | `make service-up` | [dev-bootstrap](references/dev-bootstrap.md) |
| CLI 操作 | azur 命令、批量导入 | 先 `pnpm --filter @azur-album/cli build`，再执行 azur | [cli](references/cli.md) |
| Android 真机安装 | 打 APK、adb 推送、装到手机 | `make mobile-install` | [mobile](references/mobile.md) |
| 写代码 | 任何代码变更 | 遵循 [coding-standards](references/coding-standards.md) + [domain-constraints](references/domain-constraints.md) | 两文件 |
| 产品/API 设计 | 需求、接口、数据模型 | 读 PRD.md / TECH_DESIGN.md | [domain-constraints](references/domain-constraints.md) |

## 边界声明

| 禁止 | 原因 |
|------|------|
| 用 `pnpm dev` / `pnpm dev:server` / `pnpm dev:web` 替代 `make dev*` | make 是编排入口，行为与文档一致 |
| 用 `pnpm android:apk` / 手工 `gradlew`+`adb` 替代 `make mobile-install` | make 是编排入口，含镜像补丁与设备选择 |
| 用 `make db-push` 替代 `pnpm db:push` | 路由表 canonical 为 pnpm script |
| 本地开发走 `db:generate` + `db:migrate` | 仅生产迁移场景 |
| 自行启动 worker 进程 | server dev 自动拉起 worker 子进程 |
| 修改文件存储路径规则或相册=目录语义 | 见 domain-constraints |
| 在 Web 运行时修改 `DATA_DIR` 或绕过 `.env`/Docker volume | 存储根目录由部署配置指定，改路径后重启即可，无需自动迁移文件 |
| 在 AGENTS.md 重复 references 中的详细步骤 | 延迟与漂移来源 |

## references 索引

| 文件 | 内容 |
|------|------|
| [references/dev-bootstrap.md](references/dev-bootstrap.md) | 启动序列、端口、Docker |
| [references/database.md](references/database.md) | schema 变更（本地 vs 生产） |
| [references/cli.md](references/cli.md) | CLI 认证、命令、退出码 |
| [references/domain-constraints.md](references/domain-constraints.md) | 业务不变量、开发阶段 |
| [references/coding-standards.md](references/coding-standards.md) | 技术栈、目录结构 |
| [references/mobile.md](references/mobile.md) | Android APK 构建与 adb 安装 |
