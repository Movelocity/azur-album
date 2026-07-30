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

## 常用命令
```bash
pnpm dev              # 启动所有开发服务
pnpm dev:server       # 仅启动后端
pnpm dev:web          # 仅启动前端
pnpm build            # 构建所有包
pnpm typecheck        # 类型检查
pnpm test             # 运行测试
```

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
