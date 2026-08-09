## 1. 脚手架与工程接入

- [x] 1.1 在 monorepo 新增 `packages/mobile`（Expo + TypeScript strict），加入 workspace 可识别脚本
- [x] 1.2 配置 Android 应用标识、权限，以及用户配置 HTTP 局域网时所需的 cleartext 策略
- [x] 1.3 接入 Expo Router：Server 配置、登录、目标相册、上传队列、分享批量确认、浏览相关路由骨架
- [x] 1.4 编写 `packages/mobile/README.md`（preflight 后 install / 跑 Android / **仅本地打 APK**）
- [x] 1.5 更新 `openspec/project.md` 与（如需要）根 README；不改 AGENTS 路由表除非新增 canonical 命令

## 2. mobile-session

- [x] 2.1 实现 Server base URL 配置读写（支持 `http://` 局域网），持久化
- [x] 2.2 首次无配置时强制进入配置页；配置后做连通性探测
- [x] 2.3 已配置但不可达时强制进入配置/修复页，阻断业务请求
- [x] 2.4 实现登录/登出：`POST /api/auth/login`，Bearer token 存 SecureStore
- [x] 2.5 封装 API client：自动附加 `Authorization`，解析 `{ success, data, error }`
- [x] 2.6 未登录守卫：受保护路由重定向到登录

## 3. mobile-target-album

- [x] 3.1 拉取顶层相册与一层作品集，渲染可选择 UI
- [x] 3.2 写入当前 `targetAlbumPath`，并持久化「最近目标」
- [x] 3.3 无目标时禁用开始上传 / 分享批量确认提交

## 4. mobile-upload-queue

- [x] 4.1 实现队列状态模型与持久化（沙箱路径、文件名、大小、字节进度、状态、目标、tus 续传信息）
- [x] 4.2 实现泵送：默认并发 2（上限 3）、全局暂停、单项暂停/继续/取消/重试
- [x] 4.3 接入 tus 上传到 `{baseUrl}/files/`，metadata 含 `filename`、`targetAlbumPath`，带 Bearer
- [x] 4.4 实现应用内多选图片/视频 → 复制到沙箱 → 入队
- [x] 4.5 实现上传队列 UI（进度、错误、完成概况）
- [x] 4.6 保证切换 Activity/页面与进程重启后队列进度可恢复并续传
- [x] 4.7 为队列泵送/持久化恢复补充可运行单测（不依赖真机 Intent）

## 5. android-share-intake（仅入站）

- [x] 5.1 配置 Android intent-filter：`image/*`、`video/*` 的 single + multiple（不做外发分享 UI/API）
- [x] 5.2 实现分享落地解析：content URI → 沙箱副本；部分失败可展示
- [x] 5.3 实现批量确认页：文件列表、可剔除、目标相册；**确认前不入队、不上传**
- [x] 5.4 用户确认后调用同一入队 API 并开始泵送
- [x] 5.5 处理未登录分享：暂存待确认列表 → 登录后回到确认页
- [ ] 5.6 真机验证冷启动/热启动入站分享

## 6. mobile-browse（紧接分享上传主路径）

- [x] 6.1 顶层相册列表页
- [x] 6.2 相册详情：直属媒体网格 + 作品集入口
- [x] 6.3 作品集媒体网格
- [x] 6.4 图片大图查看、视频播放（只读）
- [x] 6.5 浏览与上传队列页可互相导航，且不打断上传进度恢复契约

## 7. 上传稳定性打磨（浏览之后）

- [ ] 7.1 大视频/弱网失败重试与错误文案复查
- [ ] 7.2 会话过期后保留队列并引导重新登录续传
- [ ] 7.3 回归：Activity 切换、杀进程重开、分享批量确认全路径

## 8. Parallelization Plan

- [x] 8.1 可并发：`2.*` session 与路由骨架完成后的 `3.*` target UI（API client 接口由主 agent 先定）
- [x] 8.2 可并发：`4.7` 队列单测与 `5.1` Manifest 配置；`5.2+` 依赖 `4.1` 入队接口
- [x] 8.3 `6.*` 浏览可在 `4.*` 队列持久化接口稳定后与 `5.*` 收尾部分并行，但产品顺序上分享确认主路径应先可演示
- [x] 8.4 必须串行：tus 选型验证 → `4.3`；`7.*` 在 `6.*` 之后

## 9. Architecture Verification

- [ ] 9.1 `bash scripts/preflight.sh` 后 `pnpm test`（服务端无回归）
- [x] 9.2 mobile `typecheck` / 单元测试绿灯
- [ ] 9.3 真机：首次启动强制配置；错误 IP 强制重配；局域网 HTTP 登录成功
- [ ] 9.4 真机：应用内多选上传；入站多图/视频批量确认后上传；取消确认不上传
- [ ] 9.5 真机：上传中切换页面/Activity 进度不丢；退出重开恢复续传
- [ ] 9.6 真机：相册/作品集浏览、看图、播视频
- [ ] 9.7 产出本地 APK 的文档步骤可复现
- [x] 9.8 `openspec validate android-mobile-share-upload` 通过；完成后再 archive
