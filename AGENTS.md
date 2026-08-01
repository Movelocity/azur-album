# AGENTS.md — Azur Album

## 项目概述
自托管的个人媒体相册管理工具。用户在文件系统层面保留完全掌控，以 `用户名/多级相册名` 目录结构组织相册。

## 技术栈
- **Web 前端**: React 19 + Vite + TypeScript + Material UI
- **后端**: Fastify (Node.js) + TypeScript
- **数据库**: PostgreSQL
- **缓存/队列**: Redis + BullMQ
- **媒体处理**: ffmpeg + sharp
- **上传**: tus 协议（@tus/server）
- **部署**: Docker Compose

## 项目结构
```
azur-album/
├── packages/
│   ├── server/          # Fastify API + tus 上传 + BullMQ worker
│   ├── web/             # React Web 前端
│   └── cli/             # Linux CLI 工具
├── docker-compose.yml
├── PRD.md               # 产品需求文档
├── TECH_DESIGN.md       # 技术方案设计
└── AGENTS.md            # 本文件
```

## 本地开发环境搭建

### 1. 前置条件
- Node.js 20+
- pnpm 9+（与 `packageManager` 字段保持一致）
- Docker（用于启动 PostgreSQL 和 Redis）

### 2. 首次启动
```bash
# 1. 复制环境变量模板
cp .env.example .env

# 2. 启动 PostgreSQL 和 Redis（不构建 server 镜像）
make service-up

# 3. 推送数据库 schema
pnpm db:push

# 4. 启动开发服务（同时启动 server 和 web）
pnpm dev
```

### 3. 日常开发
```bash
pnpm dev              # server（API + worker 子进程）+ web 热重载
pnpm dev:server       # 同 pnpm dev（server 会自动拉起 worker）
pnpm dev:web          # 仅启动前端热重载
```

也可以使用 Makefile：
```bash
make dev          # server（API + worker 子进程）+ web
make dev-server   # 仅 server（含 worker 子进程）
make dev-web      # 仅前端
make build        # 构建所有包
make db-push      # 推送数据库 schema
make typecheck    # 类型检查
make service-up   # 仅启动 postgres + redis（不构建，本地开发预热）
make up           # 启动全部 Docker 服务（含 server，需要时构建镜像）
make service-down # 停止 Docker 服务（同 make down）
```

### 4. 数据库变更流程
- 编辑 `packages/server/src/db/schema.ts`
- 直接同步：`pnpm db:push`
- 或生成并执行迁移：
  ```bash
  pnpm --filter @azur-album/server db:generate
  pnpm --filter @azur-album/server db:migrate
  ```

## 常用命令
```bash
pnpm dev              # 启动所有开发服务
pnpm dev:server       # 仅启动后端
pnpm dev:web          # 仅启动前端
pnpm build            # 构建所有包
pnpm start            # 启动生产版后端（需先 build）
pnpm db:push          # 推送数据库 schema
pnpm typecheck        # 类型检查
pnpm test             # 运行测试
```

## CLI（packages/cli）

构建：
```bash
pnpm --filter @azur-album/cli build
```

认证方式（二选一）：
- 服务 API Key：`--api-key <key>` 或环境变量 `AZUR_API_KEY`（需同时设置服务端 `AZUR_API_KEY`）
- 管理员账号：`--username <user> --password <pass>` 或环境变量 `AZUR_USERNAME` / `AZUR_PASSWORD`

常用命令：
```bash
# 用户管理
azur users list --api-key $AZUR_API_KEY
azur users create alice --password changeme --admin --api-key $AZUR_API_KEY

# 批量导入（--album 缺省时使用源目录名）
azur import /mnt/photos --user alice --album 旅行/2024 --api-key $AZUR_API_KEY

# 扫描并等待完成
azur scan --user alice --api-key $AZUR_API_KEY

# 为用户所有视频生成关键帧
azur keyframes --user alice --api-key $AZUR_API_KEY

# 存储统计
azur stats --api-key $AZUR_API_KEY
```

退出码：
- `0`：成功
- `1`：业务错误（API 返回错误、参数校验失败等）
- `2`：系统错误（网络异常、未配置认证等）

## 编码规范
- 使用 pnpm workspace 管理 monorepo
- 所有代码使用 TypeScript strict 模式
- 使用 @/ 路径别名
- 数据库操作使用 Drizzle ORM
- API 返回统一格式：{ success, data, error }
- 文件路径使用相对路径存储，运行时拼接绝对路径

## 关键约束
- 文件存储路径规则：/data/users/{username}/{album_path}/{filename}
- 缓存路径与原始资源路径保持一致
- 相册 = 真实目录，不是虚拟概念
- 关键帧队列并发固定为 1（低功耗模式）
- 新用户注册后 status=pending，需管理员审批

## 开发阶段
Phase 1: 项目脚手架 + 数据库 schema + 认证
Phase 2: 相册管理 + 资源上传（tus）+ 缩略图
Phase 3: 搜索筛选 + 标签 + 下载导出
Phase 4: 视频关键帧 + 存储统计
Phase 5: React Native 客户端 + CLI

## 参考文档
- PRD.md — 完整产品需求
- TECH_DESIGN.md — 技术架构、API 设计、数据模型
