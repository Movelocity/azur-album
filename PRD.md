# Azur Album 产品需求文档（PRD）

> 版本：v0.2（已补充关键实现决策）  
> 日期：2026-07-30  
> 状态：待进入详细技术设计

---

## 1. 产品定位

Azur Album 是一款**个人自用、自托管的媒体相册管理工具**，面向个人用户、作品集整理者与家庭/小团队媒体分类场景。核心目标是：

- 让用户在文件系统层面保留对媒体资源的完全掌控；
- 以 `用户名/多级相册名` 的目录结构组织相册，避免 Immich 等工具导致的存储路径混乱；
- 支持 Web、Android 及 Linux CLI 访问；
- 开源、低功耗、可自托管。

---

## 2. 目标用户与场景

| 用户 | 场景 |
|------|------|
| 个人用户 | 旅行、生活照片与视频的分类、检索、备份 |
| 创作者 / 作品集 | 按项目/客户/时间多级目录管理素材 |
| 家庭 / 小团队 | 多用户权限下共享相册，互不干扰 |
| Agent / 自动化 | 通过 Linux CLI 批量导入、扫描、管理资源 |

---

## 3. 目标平台

| 平台 | 形态 | 说明 |
|------|------|------|
| Web | React Web | 主要入口，支持桌面与移动端浏览器 |
| Android | React Native App | 批量上传、接收系统分享、本地/U盘导入 |
| Linux | CLI + Web | 提供命令行，方便脚本与 Agent 批量操作 |
| macOS / Windows | Web（PWA 可选） | 暂用浏览器访问，后续可视情况补充原生客户端 |

---

## 4. 核心功能需求

### 4.1 上传导入

- **浏览器上传**：Web 端拖拽/选择文件夹批量上传；
- **React Native 上传**：
  - 应用内批量选择上传；
  - 接收 Android 系统分享（其他应用分享到 Azur Album）；
  - 从本地目录或 U 盘目录导入；
- **断点续传**：采用 [tus](https://tus.io/) 协议（Web 用 `tus-js-client`，RN 用 `react-native-tus`）；服务端基于 Fastify 的 tus 实现；
- 上传 session 临时存 **Redis**，支持中断后恢复；
- 上传过程显示进度、速度、剩余时间；
- 上传时指定目标相册路径（`用户名/相册A/相册B`）。

### 4.2 服务端导入与扫描

- 支持通过 **Linux CLI** 从服务器本地目录、挂载目录或 U 盘批量导入；
- 支持触发目录**重新扫描**（re-index），将文件系统变化同步到数据库索引；
- 数据库中维护一层**媒体路径索引**，避免文件量大时反复扫盘；
- 索引损坏或需要重建时可手动/定时重新扫描。

### 4.3 相册管理

- 相册 = 磁盘上真实目录，路径规则：`{user}/{album}/{sub-album}/...`；
- 支持在 UI 中创建、重命名、移动、删除相册，并同步改动底层目录；
- 相册可设置封面；
- 支持多层级嵌套，UI 以网格或树形展示；
- 资源移动或删除时，其生成的缩略图、关键帧缓存必须同步移动/清理。

### 4.4 标签分类

- 支持为照片/视频添加自定义标签；
- 支持按标签筛选、交叉筛选（多标签“且/或”）。

> **TBD**：标签是否写入文件 EXIF/XMP，还是仅存在数据库？

### 4.5 搜索筛选

- 按相册路径、标签、文件名、文件类型、日期范围筛选；
- 照片瀑布流 + 相册网格双视图；
- 结果支持排序（时间、文件名、大小、导入时间）。

> **TBD**：是否支持 EXIF 地点、相机型号、镜头等元数据搜索？

### 4.6 多用户权限

- 两种角色：**管理员**、**普通用户**；
- 第一个注册的用户自动成为管理员；
- 后续新用户注册后需管理员审批通过才能登录；
- 每位用户默认拥有独立根目录；
- 支持相册级共享/权限控制（只读、可编辑）。

> **TBD**：相册共享是否跨用户可见？管理员是否可查看所有用户内容？

### 4.7 下载导出

- 支持单文件、多选文件、整个相册打包下载；
- 导出时可选是否包含原图/原视频；
- 保持目录结构导出，方便用户直接在文件系统使用。

### 4.8 存储空间查看

- 系统可查看各相册、各视频资源占用的存储空间；
- 提供总体容量与剩余空间概览。

---

## 5. 视频关键帧（核心差异化功能）

### 5.1 功能目标

用户无需点开视频即可通过关键帧序列了解视频大致内容。

### 5.2 处理策略（低功耗模式）

- 后台按**可接受速度**逐条提取关键帧；
- **禁止大批量并发**：队列单线程/低并发，CPU/IO 占用可控；
- 用户可设置是否启用关键帧整理；
- 资源移动或删除时，关键帧缓存文件同步跟随；
- 系统资源不足时，用户可：
  1. 手动释放关键帧缓存；
  2. 关闭关键帧整理功能。

### 5.3 关键帧提取算法（初版）

1. 在视频时间线上**均匀采样若干候选帧**（数量可配置，限制上限以控制计算量）；
2. 对每帧做**降维**（如下采样到 8×8 或 16×16，提取颜色/亮度特征向量）；
3. 使用**聚类算法**（如 K-Means，聚类数 K 等于期望关键帧数）对候选帧特征进行聚类；
4. 从每个簇中选择**最接近簇中心**的帧，作为该内容片段的代表；
5. 按时间顺序输出最终的关键帧序列。

> 相比“分区取均值”，聚类能避免在场景切换边界处选到模糊的过渡帧，同时保证关键帧覆盖视频的主要内容片段。采样数和聚类数保持较小，适合低功耗后台队列。

### 5.4 关键帧存储

- 关键帧以缩略图形式存储于独立缓存目录（如 `.cache/keyframes/{user}/{relative_path}`）；
- 缓存结构与原目录结构保持一致，便于移动/删除时同步清理；
- 输出格式建议 **WebP**（体积更小）或 **JPEG**，分辨率可配置（默认 320px 长边）。

---

## 6. 媒体格式支持

| 类型 | 当前支持 | 未来可能扩展 |
|------|----------|--------------|
| 图片 | JPEG、PNG、WebP、GIF 等常见格式 | RAW、HEIC、Live Photo |
| 视频 | MP4、MOV、WebM 等常见格式 | — |
| 转码 | 暂不做 | 视需求后续评估 |

---

## 7. 设计与体验

- 整体风格：**Material Design**；
- 主布局：**相册网格**；
- 交互：照片瀑布流、相册分类、Material 卡片与浮动操作按钮；
- 响应式，优先适配桌面与平板，兼顾手机。

---

## 8. 技术架构

### 8.1 技术栈

| 层 | 技术 |
|---|---|
| Web 前端 | React |
| Android 客户端 | React Native |
| 后端 | Fastify（Node.js） |
| 数据库 | PostgreSQL |
| 缓存 / 上传 session | Redis |
| 文件存储 | 本地文件系统（按目录结构组织） |
| 关键帧提取 | ffmpeg（后台队列） |
| 断点续传 | tus 协议 |

### 8.2 部署

- 服务端以 **Docker Compose** 部署；
- 默认包含服务：`app`（Fastify）、`postgres`、`redis`、`worker`（ffmpeg 关键帧任务）；
- 客户端通过局域网 Web 访问；Android 使用 React Native 客户端；
- 项目开源。

### 8.3 隐私与安全

- 访问权限控制；
- 管理员审批新用户；
- 无强制云端处理；
- 可选审计日志（TBD）。

---

## 9. 数据模型（初稿）

```text
User
  ├── id, username, role(admin|user), status(pending|active|disabled)
  ├── password_hash, root_path, storage_quota
  └── created_at

Album
  ├── id, owner_id, parent_id, name, relative_path
  └── cover_asset_id

Asset
  ├── id, owner_id, album_id, filename, relative_path
  ├── file_size, mime_type, checksum
  ├── created_at（EXIF/文件时间）, uploaded_at
  └── metadata（EXIF、尺寸、时长等 JSON）

Tag
  ├── id, name, owner_id
  └── AssetTag (asset_id, tag_id)

MediaPathIndex
  ├── id, owner_id, relative_path, asset_id, file_mtime, checksum
  └── last_scanned_at

KeyframeCache
  ├── id, asset_id, cache_path, interval_index, status
  └── created_at

UploadSession (Redis)
  ├── upload_id, user_id, target_path, offset, total_size, expires_at
```

---

## 10. Linux CLI 能力

为 Linux / Agent 场景提供命令行工具，至少支持：

```bash
azur-album import /path/to/source --user alice --album 旅行/2024
azur-album scan --user alice          # 重新扫描并更新索引
azur-album users list
azur-album users approve <username>
azur-album keyframes generate --user alice --video <path>
azur-album stats --user alice
```

CLI 通过调用后端 API 或直接操作数据库/文件系统实现（实现方式在技术设计阶段确定）。

---

## 11. 里程碑（建议）

| 阶段 | 目标 |
|------|------|
| MVP | Web 上传、目录相册、标签、基础搜索、多用户登录与审批、下载导出 |
| v0.2 | 视频关键帧后台提取、存储空间统计、Linux CLI |
| v0.3 | React Native 客户端、断点续传、相册共享权限细化 |
| v0.4 | 高级搜索、EXIF 地图、性能优化、开源发布 |

---

## 12. 剩余待确认问题

以下问题不影响大体架构，但需要在详细设计时确定：

1. 标签是否写入文件 EXIF/XMP，还是仅存在数据库？
2. 搜索是否支持 EXIF 地点、相机型号、镜头等元数据？
3. 相册共享是否跨用户可见？管理员是否可查看所有用户内容？
4. 是否支持回收站？删除是立即物理删除还是软删除？
5. 是否支持版本历史或重复文件检测？
6. 认证方式：JWT / Session？Token 有效期？
7. TLS/HTTPS：局域网自签名证书、反向代理（nginx/traefik）还是不加密？
8. 缩略图策略：图片缩略图与关键帧是否统一用同一套任务队列？
