# 数据库变更

Schema 定义：`packages/server/src/db/schema.ts`（SQLite / Drizzle）

默认库文件：`{DATA_DIR}/azur.db`（可用 `DATABASE_PATH` 覆盖）。

## 本地开发（唯一路径）

编辑 schema 后直接同步：

```bash
pnpm db:push
```

## 生产迁移（仅部署/发版场景）

本地开发**不要**走迁移路径。生产环境按序执行：

```bash
pnpm --filter @azur-album/server db:generate
pnpm --filter @azur-album/server db:migrate
```
