# 本地开发首次启动

前置条件：Node.js 20+、pnpm 9+（与根 `packageManager` 一致）、Docker（PostgreSQL + Redis）。

## 固定序列

```bash
pnpm install
make service-up    # 自动创建 .env（若不存在），启动 postgres + redis
pnpm db:push       # 同步 schema
make dev           # 后端（API + worker 子进程）+ 前端热重载
```

访问 http://localhost:9131（前端）；API 在 9130，由 Vite 代理 `/api` 与 `/files`。

## 日常开发

仅需 `make dev`。postgres/redis 未运行时先 `make service-up`。

## 分项启动

仅在调试单端时使用：

```bash
make dev-server   # 后端 → 9130
make dev-web      # 前端 → 9131
```

## Docker 全量部署

```bash
make up      # 构建并启动 server + postgres + redis → http://localhost:9130
make down    # 停止所有容器
```

## 停止依赖服务

```bash
make service-down
```
