# Azur Album 技术方案设计

> 版本：v0.1  
> 日期：2026-07-30  
> 对应 PRD：v0.2

---

## 1. 总体架构

```mermaid
graph LR
    subgraph 客户端
        A[Web React]
        B[React Native Android]
        C[Linux CLI]
    end

    subgraph 服务端
        D[Fastify API]
        E[tus 上传服务]
        F[BullMQ Worker<br/>缩略图/关键帧/扫描]
        G[(PostgreSQL)]
        H[(Redis)]
        I[ffmpeg]
    end

    A -->|HTTPS / tus| D
    B -->|HTTPS / tus| D
    C -->|API Key / Token| D
    D --> G
    D --> H
    E --> H
    F --> G
    F --> H
    F --> I
```

### 1.1 核心组件

| 组件 | 技术 | 职责 |
|------|------|------|
| Web 前端 | React + Vite | 浏览器访问、相册管理、上传、浏览 |
| Android 客户端 | React Native | 批量上传、系统分享接收、本地/U盘导入 |
| Linux CLI | Node.js + yargs | Agent 批量导入、扫描、用户管理 |
| API 服务 | Fastify (Node.js) | REST API、认证、权限、业务逻辑 |
| 上传服务 | tus 协议（`@tus/server`） | 断点续传、大文件上传 |
| 任务队列 | BullMQ + Redis | 缩略图、关键帧、目录扫描的异步任务 |
| 数据库 | PostgreSQL | 用户、相册、资源、标签、索引 |
| 缓存/Session | Redis | tus session、任务队列、限流 |
| 媒体处理 | ffmpeg + sharp | 关键帧提取、缩略图生成 |
| 部署 | Docker Compose | 一键自托管 |

---

## 2. 文件存储与目录结构

### 2.1 实体目录

所有用户媒体文件按真实目录结构存放，用户可以直接在文件系统里管理。

```
/data
├── users
│   ├── alice
│   │   ├── 旅行
│   │   │   ├── 2024
│   │   │   │   ├── IMG_001.jpg
│   │   │   │   └── VID_001.mp4
│   │   │   └── 2023
│   │   └── 作品集
│   └── bob
│       └── 家庭
└── cache
    ├── thumbnails
    │   └── alice
    │       └── 旅行/2024/IMG_001.jpg.webp
    └── keyframes
        └── alice
            └── 旅行/2024/VID_001.mp4
                ├── 0.webp
                ├── 1.webp
                ├── 2.webp
                ├── 3.webp
                └── 4.webp
```

### 2.2 路径规则

- 用户根目录：`/data/users/{username}`
- 顶层相册相对路径：`{顶层相册名}`，如 `漫画`、`旅行`
- **作品集**（作品目录）相对路径：`{顶层相册名}/{作品集名}`，如 `漫画/进击的巨人`、`旅行/2024京都`
- UI 创建作品集 = 在父相册下 `mkdir` 子目录 + 插入 `parent_id` 非空的 `albums` 记录
- 向作品集上传/移入图片 = 文件位于 `{顶层相册}/{作品集名}/{filename}`
- 更深层级目录可由 scan 索引，但 UI 首期仅暴露一层作品集
- 缓存路径与原始资源相对路径保持一致，便于移动/删除时同步清理。

### 2.3 路径变更同步

- 相册重命名/移动：物理移动目录，同时更新 `Asset.relative_path` 和所有缓存目录。
- 资源删除：物理删除文件，并级联删除缓存。
- 扫描任务：对比文件系统与数据库索引，补齐新增、标记缺失。

---

## 3. 数据模型

### 3.1 实体关系

```mermaid
erDiagram
    USER ||--o{ ALBUM : owns
    ALBUM ||--o{ ALBUM : "parent/作品集"
    USER ||--o{ ASSET : owns
    USER ||--o{ TAG : owns
    ALBUM ||--o{ ASSET : contains
    ASSET ||--o{ ASSET_TAG : tagged
    TAG ||--o{ ASSET_TAG : tagged
    ASSET ||--o{ KEYFRAME_CACHE : has
```

### 3.2 表结构

#### `users`

| 字段 | 类型 | 说明 |
|------|------|------|
| id | uuid PK | |
| username | varchar unique | 登录名 |
| email | varchar unique | 可选 |
| password_hash | varchar | bcrypt / argon2 |
| role | enum('admin','user') | |
| status | enum('pending','active','disabled') | 新用户 pending，需审批 |
| root_path | varchar | 用户文件根目录 |
| storage_quota | bigint | 配额（字节），0 表示无限制 |
| created_at | timestamptz | |
| updated_at | timestamptz | |

#### `albums`

| 字段 | 类型 | 说明 |
|------|------|------|
| id | uuid PK | |
| owner_id | uuid FK | |
| parent_id | uuid FK nullable | 自引用；`null` = 顶层相册，`非 null` = **作品集**（作品目录），仅在父相册详情页展示 |
| name | varchar | 相册名 |
| relative_path | varchar | 相对用户根目录的路径 |
| cover_asset_id | uuid FK nullable | |
| created_at | timestamptz | |
| updated_at | timestamptz | |

唯一索引：`(owner_id, relative_path)`

#### `assets`

| 字段 | 类型 | 说明 |
|------|------|------|
| id | uuid PK | |
| owner_id | uuid FK | |
| album_id | uuid FK | |
| filename | varchar | 原始文件名 |
| relative_path | varchar | 相对用户根目录的完整路径 |
| file_size | bigint | 字节 |
| mime_type | varchar | |
| checksum | varchar | sha256 |
| file_mtime | timestamptz | 文件修改时间 |
| metadata | jsonb | EXIF、宽高、时长等 |
| status | enum('pending','indexed','ready','error','orphaned') | |
| created_at | timestamptz | |
| updated_at | timestamptz | |

唯一索引：`(owner_id, relative_path)`  
索引：`(owner_id, album_id)`、`(owner_id, status)`、`(owner_id, created_at)`

#### `tags`

| 字段 | 类型 | 说明 |
|------|------|------|
| id | uuid PK | |
| owner_id | uuid FK | |
| name | varchar | |
| color | varchar nullable | Material 标签色 |

唯一索引：`(owner_id, name)`

#### `asset_tags`

| 字段 | 类型 | 说明 |
|------|------|------|
| asset_id | uuid FK | |
| tag_id | uuid FK | |

PK：`(asset_id, tag_id)`

#### `keyframe_caches`

| 字段 | 类型 | 说明 |
|------|------|------|
| id | uuid PK | |
| asset_id | uuid FK | |
| interval_index | smallint | 区间序号 |
| cache_path | varchar | 缓存文件相对路径 |
| selected_frame_time | float | 代表帧所在秒数 |
| status | enum('pending','ready','error') | |
| created_at | timestamptz | |

唯一索引：`(asset_id, interval_index)`

#### `album_shares`（可选 v0.3）

| 字段 | 类型 | 说明 |
|------|------|------|
| album_id | uuid FK | |
| user_id | uuid FK | 被共享用户 |
| permission | enum('readonly','editor') | |

---

## 4. 认证与权限

### 4.1 认证

- 采用 **JWT Access Token + Refresh Token**。
- Web 端 Refresh Token 存 httpOnly cookie；RN 端存 SecureStorage。
- 密码使用 **argon2id** 哈希。

### 4.2 注册与审批

```mermaid
sequenceDiagram
    participant U as 新用户
    participant S as Fastify
    participant DB as PostgreSQL
    participant A as 管理员

    U->>S: POST /auth/register
    S->>DB: 创建用户，status=pending，role=user
    S-->>U: 注册成功，等待审批
    A->>S: POST /users/{id}/approve
    S->>DB: status=active
    U->>S: POST /auth/login
    S-->>U: 登录成功，返回 Token
```

### 4.3 权限校验

- 普通用户只能访问自己拥有的资源；
- 管理员可调用用户管理、审批、系统扫描等接口；
- 相册共享在 v0.3 实现，通过 `album_shares` 扩展。

---

## 5. API 设计

### 5.1 认证

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/auth/register` | 注册 |
| POST | `/api/auth/login` | 登录 |
| POST | `/api/auth/refresh` | 刷新 Token |
| POST | `/api/auth/logout` | 退出 |
| GET | `/api/auth/me` | 当前用户 |

### 5.2 用户管理（管理员）

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/users` | 用户列表 |
| POST | `/api/users/:id/approve` | 审批通过 |
| POST | `/api/users/:id/disable` | 禁用 |
| DELETE | `/api/users/:id` | 删除用户及数据（高危） |
| GET | `/api/users/:id/stats` | 用户存储统计 |

### 5.3 相册

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/albums` | 获取顶层相册列表（`parent_id = null`）或完整树（`?tree=1`） |
| POST | `/api/albums` | 创建相册；带 `parentId` 时在父目录下创建**作品集**（mkdir + DB） |
| GET | `/api/albums/:id` | 相册详情，含 `children`（作品集）与元数据 |
| PATCH | `/api/albums/:id` | 重命名/移动/设置封面 |
| DELETE | `/api/albums/:id` | 删除相册及内容 |
| GET | `/api/albums/:id/assets` | 相册内**直属**媒体（不含作品集内资源） |
| GET | `/api/albums/:id/children` | 作品集列表（可选，亦可合并在详情响应） |

**前端路由**（Web）：

| 路径 | 页面 | 说明 |
|------|------|------|
| `/albums` | `AlbumList` | 仅顶层相册 |
| `/albums/:id` | `AlbumDetail` | 作品集卡片 + 直属媒体；可「创建作品集」 |
| `/albums/:parentId/series/:childId` | `SeriesDetail` | 作品集阅读页 |
| `/albums/:albumId/photo/:assetId` | `PhotoDetail` | 单张图片详情 |
| `/albums/:albumId/video/:assetId` | `VideoDetail` | 视频详情 |

### 5.4 资源

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/assets` | 资源列表（支持筛选排序） |
| GET | `/api/assets/:id` | 资源详情 |
| PATCH | `/api/assets/:id` | 修改标签/相册 |
| DELETE | `/api/assets/:id` | 删除资源 |
| POST | `/api/assets/:id/move` | 移动资源到目标相册 |
| GET | `/api/assets/:id/download` | 原文件下载 |
| GET | `/api/assets/:id/thumbnail` | 缩略图 |
| GET | `/api/assets/:id/keyframes` | 关键帧列表 |
| DELETE | `/api/assets/:id/keyframes` | 释放该视频关键帧缓存 |

### 5.5 标签

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/tags` | 标签列表 |
| POST | `/api/tags` | 创建标签 |
| PATCH | `/api/tags/:id` | 重命名/改色 |
| DELETE | `/api/tags/:id` | 删除标签 |
| POST | `/api/assets/:id/tags` | 批量添加/移除标签 |

### 5.6 搜索

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/search` | 通用搜索筛选 |

Query 参数：`album`, `tags`, `type(image|video)`, `dateFrom`, `dateTo`, `q`（文件名）, `sort`, `page`, `limit`。

### 5.7 上传

- tus 端点：`/files/`
- 上传元数据必须包含：`filename`, `userId`, `targetAlbumPath`。
- 上传完成后，服务端回调创建 `Asset` 记录，并将文件移动到目标相册路径，随后派发缩略图/关键帧任务。

### 5.8 扫描与导入（管理员/CLI）

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/admin/scan` | 触发目录重新扫描 |
| GET | `/api/admin/scan/:jobId` | 扫描任务状态 |
| POST | `/api/admin/import` | 从服务器本地路径导入 |

---

## 6. 上传流程

```mermaid
sequenceDiagram
    participant C as 客户端
    participant T as tus 服务
    participant R as Redis
    participant A as Fastify
    participant DB as PostgreSQL
    participant Q as BullMQ

    C->>T: POST /files/ (metadata: filename, targetAlbumPath)
    T->>R: 创建 upload session
    loop 断点续传
        C->>T: PATCH /files/{id}
        T->>R: 更新 offset
    end
    T-->>A: 上传完成回调
    A->>DB: 创建 Asset 记录，status=pending
    A->>Q: 派发 thumbnail / keyframe 任务
    A-->>C: 完成响应
```

---

## 7. 关键帧提取流程

### 7.1 任务触发

- 上传完成后自动加入 `keyframe` 队列；
- 队列并发数固定为 **1**（低功耗模式）；
- 用户可在设置中关闭关键帧功能。

### 7.2 算法实现

```mermaid
flowchart TD
    A[读取视频时长] --> B[在时间线上均匀采样 M 帧]
    B --> C[对每帧降维<br/>8x8/16x16 或 perceptual hash]
    C --> D[使用 K-Means 聚为 K 类<br/>K = 目标关键帧数]
    D --> E[每类取最接近簇中心的帧]
    E --> F[按时间排序输出 K 张关键帧]
    F --> G[写入 keyframe_caches]
```

**采样策略（可配置）**：

| 视频时长 | 目标关键帧数 K | 最大采样帧数 M |
|----------|----------------|----------------|
| < 30s | 3 | 30 |
| 30s - 5min | 5 | 60 |
| 5min - 30min | 5 | 120 |
| > 30min | 5 | 200 |

**实现细节**：

- 用 `ffmpeg` 按时间均匀抽取候选帧；
- 对候选帧做降维（例如下采样到 8×8 或 16×16，再展平为特征向量）；
- 使用 K-Means（K = 目标关键帧数）聚类，初始化可采用 k-means++；
- 对每个簇，选择距离簇中心最近的帧作为代表；
- 最终按时间顺序输出 K 张关键帧，并用 `sharp`/`ffmpeg` 生成 320px 长边 WebP 缓存。

> 聚类的好处是避免在场景切换边界处选到模糊的过渡帧，同时保证关键帧覆盖视频的主要内容片段。

---

## 8. 任务队列设计

使用 **BullMQ** 管理异步任务。

| 队列 | 任务 | 并发 | 优先级 |
|------|------|------|--------|
| `thumbnail` | 图片缩略图生成 | 2 | 高 |
| `keyframe` | 视频关键帧提取 | 1 | 中 |
| `scan` | 目录扫描与索引更新 | 1 | 低 |

**Worker 设计**：

- 与 API 服务共用代码库，通过启动命令区分角色：
  - `npm run start:api`：启动 Fastify；
  - `npm run start:worker`：启动 BullMQ worker；
- Docker Compose 中分别运行不同服务副本。

---

## 9. Linux CLI 设计

CLI 作为独立 Node.js 包 `azur-album-cli`，通过服务账号 Token 调用 API。

```bash
# 导入本地目录到指定用户相册
azur-album import /mnt/photos --user alice --album 旅行/2024

# 重新扫描索引
azur-album scan --user alice

# 用户管理
azur-album users list
azur-album users approve bob

# 关键帧
azur-album keyframes generate --user alice --video 旅行/2024/VID_001.mp4

# 统计
azur-album stats --user alice
```

---

## 10. Docker Compose 部署

```yaml
services:
  api:
    image: azur-album:latest
    command: npm run start:api
    ports:
      - "3000:3000"
    environment:
      - DATABASE_URL=postgres://...
      - REDIS_URL=redis://redis:6379
      - STORAGE_ROOT=/data
    volumes:
      - ./data:/data

  worker:
    image: azur-album:latest
    command: npm run start:worker
    environment:
      - DATABASE_URL=postgres://...
      - REDIS_URL=redis://redis:6379
      - STORAGE_ROOT=/data
    volumes:
      - ./data:/data

  postgres:
    image: postgres:16-alpine
    volumes:
      - pg_data:/var/lib/postgresql/data

  redis:
    image: redis:7-alpine

volumes:
  pg_data:
```

---

## 11. 关键技术与实现建议

| 问题 | 建议方案 |
|------|----------|
| 断点续传 | tus 协议，`@tus/server` + `@tus/file-store` 或自定义 Redis store |
| 图片缩略图 | `sharp` 生成 WebP，长边 640/320 双尺寸 |
| 视频时长/元信息 | `ffprobe` 获取时长、宽高、旋转信息 |
| 目录扫描 | `fast-glob` 或 Node `fs.walk`，结合 `file_mtime` 增量更新 |
| 任务队列 | BullMQ，低并发、可重试、可监控 |
| 配置管理 | 环境变量 + `config` 表（可选） |
| 日志 | `pino` 结构化日志 |

---

## 12. 风险与注意事项

1. **文件系统直接操作**：用户/CLI 删除或移动文件后，数据库索引会不一致，需要定期扫描或监听文件系统事件（inotify/fswin）。
2. **缓存一致性**：相册移动、重命名必须同时更新缓存目录，建议封装成事务或幂等任务。
3. **ffmpeg 安全**：处理用户上传视频有潜在风险，建议限制输入文件大小、超时时间，并在容器内运行。
4. **低功耗保证**：Keyframe Worker 并发固定为 1，必要时可通过 `nice` 或 cgroup 限制 CPU。
5. **大目录扫描**：首次扫描可能很慢，建议提供进度反馈与后台扫描能力。

---

## 13. 下一步

1. 确定技术栈版本并初始化 monorepo（`apps/web`、`apps/mobile`、`apps/server`、`apps/cli`）；
2. 设计并实现数据库 migration；
3. 实现用户注册/登录/审批；
4. 集成 tus 上传并打通 Asset 创建流程；
5. 实现关键帧 Worker；
6. 搭建 Docker Compose 开发环境。
