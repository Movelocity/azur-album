# 本地开发首次启动

前置条件：Node.js 20+、pnpm 9+（与根 `packageManager` 一致）。Docker 仅在 `make up` 全量部署时需要。

## 固定序列

```bash
pnpm install
make service-up    # 自动创建 .env（若不存在），确保 ./data 目录存在
pnpm db:push       # 同步 SQLite schema（默认 ./data/azur.db）
make dev           # 后端（API + worker 子进程）+ 前端热重载
```

访问 http://localhost:9131（前端）；API 在 9130，由 Vite 代理 `/api` 与 `/files`。

## 日常开发

仅需 `make dev`。首次或重置数据后执行 `pnpm db:push`。

## 分项启动

仅在调试单端时使用：

```bash
make dev-server   # 后端 → 9130
make dev-web      # 前端 → 9131
```

## Docker 全量部署

```bash
make up      # 构建并启动 server → http://localhost:9130
make down    # 停止所有容器
```

## 停止依赖服务

```bash
make service-down
```

## 存储目录

`.env` 中 `DATA_DIR` 默认为 `./data`（可覆盖，见 `.env.example`）：

| 环境 | 实际路径 |
|------|----------|
| `make dev` | `<项目根>/data/`（相对路径在 `config.ts` 中解析为项目根，与进程 cwd 无关） |
| `make up`（Docker） | 容器内 `/data`，挂载自 `<项目根>/data/` |

SQLite 库文件默认：`{DATA_DIR}/azur.db`（可用 `DATABASE_PATH` 覆盖）。

媒体文件布局：

```
data/
├── azur.db
├── users/{username}/{album_path}/{filename}
├── cache/thumbnails/…
├── cache/keyframes/…
└── .uploads/          # tus 上传临时目录
```

修改 `DATA_DIR` 即切换 Azur 所管理的文件系统根目录，重启服务后在新路径下执行 scan 重建索引即可；文件本身由用户在文件系统中自行组织，应用不负责迁移。

管理员可在 Web **系统管理 → 存储与索引** 查看当前路径并触发 scan。
