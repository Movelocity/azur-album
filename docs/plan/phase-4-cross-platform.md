# Phase 4：跨平台客户端与高级特性

**目标**：将 Azur Album 从 Web 工具扩展为个人媒体中心，覆盖移动端与桌面端场景，并引入高级媒体管理特性。  
**预期周期**：4–6 周（可与 Phase 3 部分并行）  
**准入标准**：用户可在手机 App 上完成浏览、上传、标签管理；系统支持回收站、EXIF 地图等高级能力。

---

## Task 4.1 React Native Android 客户端

**问题描述**：PRD 明确要求 React Native Android 客户端，当前完全未启动。

**验收标准**：
- 新建 `packages/mobile`，使用 React Native + Expo 或纯 RN（需与团队技术栈对齐）。
- 实现核心页面：登录、相册列表、相册详情（网格）、图片 Lightbox、视频播放、标签页。
- 支持从手机相册选择多张图片/视频上传（使用 tus 协议）。
- 共享底层 API 调用逻辑：可复用 `packages/web/src/services/api.ts` 中的接口定义，或抽取到新的 shared 包。
- 提供 README 说明本地运行、打包 APK 流程。

**相关文件**：
- 新增 `packages/mobile/package.json`
- 新增 `packages/mobile/src/App.tsx`
- 新增 `packages/mobile/src/screens/*.tsx`
- `pnpm-workspace.yaml`
- `AGENTS.md`

---

## Task 4.2 图片独立详情页

**问题描述**：当前图片只有 Lightbox，没有类似 `VideoDetail` 的独立详情页展示 EXIF、拍摄时间、文件大小等元数据。

**验收标准**：
- 新增 `/albums/:albumId/photo/:assetId` 页面。
- 展示：原图、缩略图、文件名、文件大小、分辨率、拍摄时间（从 EXIF 或 metadata）、导入时间、所属标签。
- 提供“下载原图”、“编辑标签”、“删除资源”操作。
- 从相册网格点击图片进入详情页，而非直接打开 Lightbox；Lightbox 保留作为快速浏览入口。

**相关文件**：
- `packages/web/src/App.tsx`
- 新增 `packages/web/src/pages/PhotoDetail.tsx`
- `packages/web/src/components/MediaCard.tsx`
- `packages/web/src/components/MediaLightbox.tsx`

---

## Task 4.3 EXIF 元数据与地图

**问题描述**：当前 `assets.metadata` 只存储图片宽高，未提取 EXIF 拍摄时间、GPS、相机型号等。

**验收标准**：
- 上传图片时提取 EXIF：`DateTimeOriginal`、`Make`、`Model`、`GPSLatitude/GPSLongitude`、`Orientation`。
- 将 `DateTimeOriginal` 作为资源“拍摄时间”展示，优于数据库 `createdAt`。
- 新增 `/map` 页面（可选），在地图上展示带 GPS 的照片。
- 视频 duration/width/height 已在 Phase 2 完成，本任务补充 EXIF 提取。

**相关文件**：
- `packages/server/src/services/asset-service.ts`
- `packages/server/src/utils/exif-extractor.ts`（新建）
- `packages/web/src/pages/PhotoDetail.tsx`
- 新增 `packages/web/src/pages/Map.tsx`

---

## Task 4.4 回收站与软删除

**问题描述**：当前删除资源/相册是物理删除，无恢复能力。

**验收标准**：
- `assets` 表新增 `deleted_at` 字段（或新建 `recycle_bin` 表）。
- 删除资源时移至回收站，保留 30 天后自动清理。
- 前端新增“回收站”页面，可恢复或彻底删除。
- 回收站中的资源不参与搜索、相册展示、存储统计（或单独统计）。
- 相册删除逻辑同步支持软删除。

**相关文件**：
- `packages/server/src/db/schema.ts`
- `packages/server/src/services/asset-service.ts`
- `packages/server/src/services/album-service.ts`
- 新增 `packages/web/src/pages/RecycleBin.tsx`

---

## Task 4.5 PWA 支持

**问题描述**：PRD 提到 PWA，当前未实现 Service Worker、离线缓存、manifest。

**验收标准**：
- 生成 `manifest.json`，支持“添加到主屏幕”。
- 使用 Vite PWA 插件注册 Service Worker。
- 离线时可浏览已缓存的相册列表与缩略图（至少最近访问的内容）。
- 上传等写操作在离线时排队，恢复网络后自动重试（可选，首期可仅支持离线浏览）。

**相关文件**：
- `packages/web/vite.config.ts`
- `packages/web/index.html`
- 新增 `packages/web/public/manifest.json`
- 新增 `packages/web/src/sw.ts`

---

## Task 4.6 桌面端拖拽与键盘快捷键

**问题描述**：桌面端浏览大量资源时操作效率可进一步提升。

**验收标准**：
- 相册详情页支持拖拽文件到浏览器直接上传。
- Lightbox 支持键盘导航：← → 切换、Esc 关闭、空格播放/暂停视频。
- 相册内支持多选（Shift 连选、Ctrl/Cmd 点选），批量删除/下载/打标签。
- 快捷键在 UI 中提供提示（如 `?` 打开快捷键帮助）。

**相关文件**：
- `packages/web/src/pages/AlbumDetail.tsx`
- `packages/web/src/components/MediaLightbox.tsx`
- `packages/web/src/components/FileUpload.tsx`

---

## 阶段退出检查清单

- [ ] Android App 可登录、浏览相册、上传、播放视频。
- [ ] 图片有独立详情页展示 EXIF 信息。
- [ ] 删除的资源进入回收站，可恢复或彻底删除。
- [ ] Web 可“添加到主屏幕”并离线浏览已缓存内容。
- [ ] 桌面端支持拖拽上传与键盘快捷键。
