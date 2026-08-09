## Why

Web 与 Server 已具备相册管理与 tus 断点续传；PRD 将 **React Native Android 客户端** 列为下一平台能力。手机侧高频路径是 **从其他 App 分享图片/视频进 Azur Album 上传**，同时用户仍需要在手机上浏览已入库内容。当前完全缺少移动端。

本 change 交付 Android 一期客户端：**入站分享上传 + 基础浏览**（不做外发分享）。不要求改动服务端契约；发布形态为本地 APK。

## What Changes

- 新增 monorepo 包 `packages/mobile`（Expo / React Native，**Android only**）。
- 支持配置自托管 Server base URL（含局域网 `http://`）；**首次打开**或**当前配置连不上服务**时强制进入配置。
- 支持登录/登出，JWT 存 SecureStore；认证仅用 Bearer。
- 支持选择目标相册路径（顶层或 `{顶层}/{作品集}`），并记忆最近目标。
- 实现上传队列：默认并发 **2**、进度、暂停/继续、失败重试、tus 断点续传；**切换 Activity / 退出重开后进度可恢复**。
- 支持 Android **入站**系统分享（`image/*`、`video/*`，单/多文件）：解析后进入**批量确认页**，用户确认后才入队并开始上传。
- 应用内多选上传作为补充入口。
- 入站分享与队列打通后，立刻交付**基础浏览**（相册列表、相册/作品集网格、图片与视频查看）。
- 提供 README：本地运行、打 **本地 APK**（不规划应用商店/EAS 发布渠道）。
- **不做**：把内容分享到外部 App；iOS；U 盘目录导入；完整标签/搜索管理（浏览期可后置）。
- 不引入服务端 **BREAKING** API。

## Capabilities

### New Capabilities

- `mobile-session`：Server URL（含局域网）、连通性门禁、登录会话、Bearer。
- `mobile-target-album`：选择/记忆上传目标相册路径。
- `mobile-upload-queue`：上传队列、并发 2、进度持久化与恢复、tus。
- `android-share-intake`：入站分享接收 → 批量确认 → 入队上传（不含外发分享）。
- `mobile-browse`：基础浏览（相册列表、网格、图片/视频查看）。

### Modified Capabilities

- （无）`openspec/specs/` 尚无既有 capability；服务端行为不变。

## Architecture Impact

- 复用 Server：登录、相册/资源列表、媒体文件 URL、tus `/files/`（`filename` + `targetAlbumPath`）。
- 上传与 Web 状态机对齐，但不共享 DOM `File`；队列所有权在 mobile 进程内 + 本地持久化。
- 入站分享与浏览均为 `packages/mobile` 职责；**不实现** Android `ACTION_SEND` 外发。
- 发布仅本地 APK；cleartext 局域网访问需在 Android 网络安全配置中显式允许。
- 测试：队列持久化/泵送单测 + 真机分享/恢复/浏览验收；服务端既有测试保持绿灯。

## Impact

- 新增：`packages/mobile/**`、mobile README、根 README 链接（如需要）
- 依赖：Expo、Expo Router、SecureStore、入站分享、image picker、媒体浏览组件、tus 客户端
- 不改：`packages/server` 上传/API 契约（除非 RN tus 兼容缺陷）
- 范围外：外发分享、应用商店发布、iOS、U 盘导入、管理端能力
