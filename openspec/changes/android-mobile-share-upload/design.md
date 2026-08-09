## Context

Azur Album 已是可自托管的 Web + Fastify + tus 方案。决策已明确：Android 一期 = **入站分享上传 + 基础浏览**；不做外发分享；发布仅本地 APK；支持局域网 HTTP；上传并发默认 2；分享后须批量确认再传；切换 Activity / 杀进程重开后上传进度可恢复。

## Goals / Non-Goals

**Goals:**

- 本地可安装 APK：强制可配 Server（含局域网）、登录、选目标、上传队列、入站分享批量确认上传。
- 上传进度在 Activity 切换与应用退出重开后可恢复并续传。
- 入站分享与应用内选文件共用同一队列。
- 分享/队列主路径可用后，立刻交付基础浏览（列表 → 网格 → 图片/视频查看）。
- 其后继续打磨上传稳定性（大文件、失败边界、后台限制下的表现）。

**Non-Goals:**

- 将相册/资源 **分享到外部** App（outbound share）。
- iOS；应用商店 / EAS 正式发布渠道。
- U 盘目录导入；完整标签/搜索/管理；PWA。
- 修改服务端上传协议或 schema。
- 承诺系统杀后台后仍在无界面时偷偷传完（恢复与回前台续传即可）。

## Architecture Assessment

### Existing Design Reuse

| 现有能力 | 复用方式 |
|----------|----------|
| 登录 + JWT | Bearer + SecureStore |
| 相册/作品集/资源列表 API | 目标选择 + 浏览 |
| 原图/缩略图/视频文件路由 | 浏览与播放 |
| tus `/files/` | 上传 |
| Web 上传状态机 | RN 等价实现 |

### Boundaries and Ownership

```text
mobile-session     → baseUrl、连通性门禁、token
mobile-target-album→ targetAlbumPath
mobile-upload-queue→ 队列持久化、泵（并发默认 2）、tus
android-share-intake→ 仅入站 Intent → 批量确认 → enqueue
mobile-browse      → 只读浏览 UI（不改资源）
```

队列在确认前不得开始泵送分享批次。浏览不拥有上传状态，但可入口跳到队列页。

### Options and Rationale

见 Decisions（已按产品决策锁定）。

### Quality Attributes

- **安全**：token 仅 SecureStore；局域网 HTTP 仅用户显式配置后启用。
- **可靠**：分享先 copy 再确认上传；队列快照 + tus offset；Activity 切换不丢进度。
- **可部署**：本地 APK 文档化即可。

### Complexity and Exceptions

入站分享库可在 `expo-sharing` receive 与 `expo-share-intent` 间替换，对外行为不变。

## Decisions

1. **Expo（dev client / CNG）** — 便于 Intent、SecureStore、Router；仍打本地 APK。
2. **包路径 `packages/mobile`** — 留在 monorepo。
3. **范围：上传 + 入站分享 + 基础浏览；不做外发分享** — 浏览紧接在分享上传主路径之后。
4. **分享必须批量确认后才入队并开始传** — 禁止静默上传；确认页展示文件列表与目标相册。
5. **入队/分享解析后的文件先落沙箱** — 稳定路径支撑续传。
6. **tus 客户端以对接 `/files/` 为准** — 优先验证 `tus-js-client`，必要时换 RN 专用库。
7. **一期不强制 `packages/shared`** — 重复明显再抽。
8. **认证只用 Bearer**。
9. **Server 配置门禁**：首次无配置，或探测当前 base URL 不可达时，强制进入配置页（支持 `http://` 局域网）。
10. **上传并发默认 2**（上限仍不超过 3）。
11. **进度恢复是一期硬需求**：切换 Activity 不丢；退出应用再打开可恢复队列与 tus 进度。
12. **发布形态：仅本地 APK**。
13. **里程碑顺序**：脚手架/会话 → 目标相册 → 上传队列（含持久化）→ 入站分享批量确认 → **基础浏览** → 再打磨上传稳定性。

## Risks / Trade-offs

- [content URI 失效] → 到达后立刻 copy；失败项可在确认页剔除。
- [浏览与上传并行抢资源] → 浏览期默认不提高上传并发；大视频播放时队列可继续但保持并发 2。
- [局域网 cleartext] → 仅在用户配置 HTTP 时启用；配置页提示风险。
- [恢复后 token 过期] → 引导重新登录，队列项保留待续传。

## Migration Plan

- 纯新增客户端；无服务端迁移。
- 回滚：不安装/移除 APK 或去掉 `packages/mobile`。

## Open Questions

- （已决议）无阻塞问题。浏览网格密度、视频播放器用系统控件还是 expo-av，实现时按依赖成熟度选择，不改行为契约。
