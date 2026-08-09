# Azur Album · OpenSpec 项目上下文

## 定位

自托管个人媒体相册。用户在文件系统层面保留完全掌控：顶层相册 + **作品集**（一层子目录）组织内容；Web / CLI / Android 共用同一 Fastify API 与 tus 上传。

## 技术栈

- 包管理：pnpm workspace monorepo
- 语言：TypeScript strict
- Web：React 19 + Vite + Material UI（`packages/web`）
- Server：Fastify + SQLite + Drizzle + tus（`packages/server`）
- CLI：Node.js（`packages/cli`）
- 移动端（本 change 引入）：React Native / Expo Android（`packages/mobile`）

## 文档权威顺序

1. **`AGENTS.md`** — 任务路由与边界（开发命令唯一路径）
2. **`PRD.md` / `TECH_DESIGN.md`** — 产品与架构权威
3. **`references/`** — 领域约束与编码规范细则
4. **`openspec/`** — 变更提案与能力规格（本目录）

行为契约冲突时：以已归档进 `openspec/specs/` 的 capability 为准，并用 change 提案更新；领域不变量仍以 `references/domain-constraints.md` 为准。

## 关键不变量（摘要）

- 相册 = 真实目录；作品集仅一层（`parent_id` 非空）
- 文件路径：`{DATA_DIR}/users/{username}/{album_path}/{filename}`
- API 响应：`{ success, data, error }`
- 上传：tus `/files/`，metadata 含 `filename`、`targetAlbumPath`
- 认证：JWT Bearer 或 cookie；RN 客户端使用 Bearer

## 验证命令

```bash
bash scripts/preflight.sh
make typecheck
pnpm test
make build
```

## 当前阶段

- Web + Server 核心能力已可用
- Active change：[`android-mobile-share-upload`](./changes/android-mobile-share-upload/) — Android RN 客户端一期：局域网可配 Server、入站分享批量确认上传、进度恢复、基础浏览；仅本地 APK；不做外发分享
