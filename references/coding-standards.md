# 编码规范

| 项 | 规范 |
|----|------|
| 包管理 | pnpm workspace monorepo |
| 语言 | TypeScript strict 模式 |
| 路径别名 | `@/` |
| ORM | Drizzle ORM |
| 前端 | React 19 + Vite + Material UI |
| 移动端 | Expo / React Native（Android，`packages/mobile`） |
| 后端 | Fastify (Node.js) |
| 上传 | tus 协议（@tus/server） |
| 媒体处理 | ffmpeg + sharp |
| 队列 | SQLite jobs 表（进程内 worker 轮询） |

## 项目结构

```
azur-album/
├── packages/
│   ├── server/     # Fastify API + tus 上传 + SQLite job worker
│   ├── web/        # React Web 前端
│   ├── mobile/     # Expo React Native Android 客户端
│   └── cli/        # Linux CLI 工具
├── docker-compose.yml
├── PRD.md
├── TECH_DESIGN.md
└── AGENTS.md
```
