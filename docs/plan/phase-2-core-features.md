# Phase 2：核心功能闭环

**目标**：把 PRD 中定义的核心功能补齐到可用状态，让用户能完整管理相册、高效发现资源、可靠导出数据。  
**预期周期**：3–4 周  
**准入标准**：普通用户日常使用的关键路径不再依赖“后台已实现但前端未暴露”的隐藏能力。

---

## Task 2.1 相册管理前端完整化（重命名/删除/设置封面）

**问题描述**：后端已实现相册的 PATCH/DELETE，但前端 `AlbumList.tsx` 只提供了创建相册入口，无法重命名、删除、设置封面。

**验收标准**：
- `AlbumList` 每个相册卡片提供操作菜单：重命名、删除、设为封面。
- 删除相册前弹窗确认，并提示“相册内资源将变为未分类/孤儿资源”。
- 设置封面时可选当前相册内任一资源；封面通过 `/api/albums/:id/cover` 正确展示。
- 重命名后相册 URL/路径同步更新，页面不 404。
- 移动端同样可完成上述操作。

**相关文件**：
- `packages/web/src/pages/AlbumList.tsx`
- `packages/web/src/services/api.ts`
- `packages/server/src/services/album-service.ts`

**备注**：子相册功能已明确不需要，本任务仅针对单层相册。

---

## Task 2.2 独立搜索端点与搜索页面

**问题描述**：TECH_DESIGN 定义了 `GET /api/search`，但当前搜索能力散落在 `GET /api/assets` 的查询参数里，前端也仅支持相册内按文件名过滤。

**验收标准**：
- 后端新增 `GET /api/search?q=&type=&tagIds=&dateFrom=&dateTo=&sort=&page=&limit=`。
- 支持按文件名、标签、类型（image/video）、日期范围、排序（时间/文件名/大小）。
- 前端新增 `/search` 页面，展示全局搜索结果，图片点击进 Lightbox，视频点击进入 `VideoDetail`。
- 搜索为空时展示空状态与搜索建议。
- 给 `assets.filename`、`assets.mime_type` 添加数据库索引以提升性能。

**相关文件**：
- `packages/server/src/routes/assets.ts` 或新增 `packages/server/src/routes/search.ts`
- `packages/server/src/db/schema.ts`
- `packages/web/src/App.tsx`
- 新增 `packages/web/src/pages/Search.tsx`

---

## Task 2.3 相册打包下载

**问题描述**：PRD 要求支持整个相册打包下载，当前前端批量下载是循环触发单文件下载，浏览器会拦截或只保存第一个。

**验收标准**：
- 后端新增 `POST /api/albums/:id/download`（或 `/api/albums/:id/export`），生成 ZIP 流并返回。
- 支持选择是否包含子目录结构（按相册名组织）或平铺。
- 前端 `AlbumDetail` 工具栏提供“下载相册”按钮，调用打包接口。
- 大相册支持流式 ZIP（不一次性全部读入内存）。
- 异步大打包可生成文件后通过通知/下载链接返回（可选，首期可同步）。

**相关文件**：
- `packages/server/src/routes/albums.ts`
- `packages/server/src/services/album-service.ts`
- `packages/web/src/pages/AlbumDetail.tsx`

---

## Task 2.4 上传可靠性提升

**问题描述**：tus 上传存在同名覆盖、filename 安全校验缺失、配额未检查、session 未按文档使用 Redis 等问题。

**验收标准**：
- `filename` 做安全校验：过滤 `/`、`\`、空字符、控制字符；超长文件名截断。
- 目标文件冲突时采用唯一命名策略（如追加 `(1)`、UUID 后缀或覆盖确认），避免静默覆盖。
- 上传前检查用户存储配额，超限返回清晰错误。
- （可选）将 tus session 从文件存储迁移到 Redis，支持多实例部署。
- 上传成功后刷新页面时局部追加新资源，而非全量重新拉取。

**相关文件**：
- `packages/server/src/services/tus-service.ts`
- `packages/server/src/services/asset-service.ts`
- `packages/web/src/components/FileUpload.tsx`
- `packages/web/src/pages/AlbumDetail.tsx`

---

## Task 2.5 媒体处理健壮性

**问题描述**：视频缩略图取 0s 首帧常为黑帧；ffmpeg 无超时；关键帧分辨率与文档不符；缩略图生成存在并发竞态。

**验收标准**：
- 视频缩略图从第 1 秒或首个关键帧截取，避免黑帧。
- 视频元数据（duration、width、height）在 `extractMetadata` 中持久化到 `assets.metadata`。
- `ffmpeg`/`ffprobe` 调用统一加超时（默认 60s，可配置）。
- 关键帧输出尺寸改为 320px 长边 WebP（与 TECH_DESIGN 一致）或更新文档说明 640px 的理由。
- 缩略图生成加文件锁/原子写入，避免并发重复生成。
- `/api/albums/:id/cover` 缩略图不存在时返回 placeholder 200 而非 500。

**相关文件**：
- `packages/server/src/services/asset-service.ts`
- `packages/server/src/utils/keyframe-extractor.ts`
- `packages/server/src/routes/assets.ts`
- `packages/server/src/routes/albums.ts`

---

## Task 2.6 标签体验完善

**问题描述**：标签详情页点击视频只打开 Lightbox，不会进入 `VideoDetail`；颜色选择器无障碍提示缺失。

**验收标准**：
- `Tags.tsx` 标签下的资源按类型区分：图片点击打开 Lightbox，视频点击跳转 `/albums/:albumId/video/:assetId`。
- 标签颜色选择器添加 `aria-pressed` / `role="radio"` 语义。
- 标签保存/删除错误展示后端具体错误信息。

**相关文件**：
- `packages/web/src/pages/Tags.tsx`
- `packages/web/src/components/MediaLightbox.tsx`

---

## 阶段退出检查清单

- [ ] 前端可完成相册创建、重命名、删除、设置封面。
- [ ] `/search` 页面可按文件名/标签/类型/日期搜索全站资源。
- [ ] 相册可一键打包下载。
- [ ] 上传同名文件有保护策略，超出配额有提示。
- [ ] 新上传视频缩略图不再黑帧，duration 正确显示。
- [ ] 标签页可正确打开视频详情。
