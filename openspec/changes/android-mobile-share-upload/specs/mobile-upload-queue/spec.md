## ADDED Requirements

### Requirement: Enqueue local media files
在已登录且已选择 `targetAlbumPath` 时，客户端 SHALL 接受一个或多个本地可读的图片/视频文件，创建上传队列项（状态 `pending`），并纳入同一队列 UI。

#### Scenario: Add multiple files from picker
- **GIVEN** 用户已登录且已选目标相册
- **WHEN** 用户从系统相册多选 3 个媒体文件
- **THEN** 队列新增 3 个 `pending` 项并显示文件名与大小

### Requirement: Upload via tus with required metadata
每个上传项 SHALL 通过 tus 协议上传到 `{baseUrl}/files/`，metadata MUST 包含 `filename` 与 `targetAlbumPath`，请求 MUST 携带 Bearer token（若服务端要求）。上传成功后该项状态为 `success`。

#### Scenario: Successful tus upload
- **GIVEN** 队列中有一个 `pending` 图片项
- **WHEN** 上传泵启动该项并完成 tus
- **THEN** 项状态变为 `success`，进度为 100%

#### Scenario: Metadata includes target path
- **GIVEN** 当前目标为 `旅行/2024京都`，文件名为 `IMG_1.jpg`
- **WHEN** 创建 tus upload
- **THEN** metadata 含 `filename=IMG_1.jpg` 与 `targetAlbumPath=旅行/2024京都`

### Requirement: Default concurrency is two
客户端 SHALL 默认将同时 `uploading` 的项数量限制为 **2**（可配置时仍不得超过 3）。当有空位且存在 `pending` 且未全局暂停时，MUST 自动泵送下一项。

#### Scenario: Pump respects default concurrency
- **GIVEN** 使用默认并发配置，队列有 5 个 `pending` 项
- **WHEN** 上传开始且无暂停
- **THEN** 同时最多 2 项为 `uploading`，其余保持 `pending`

### Requirement: Pause resume retry and cancel
用户 SHALL 能对单项或全局暂停/继续，对 `error` 项重试，以及对未完成项取消。暂停时 MUST NOT 新启动上传。

#### Scenario: Global pause stops pumping
- **GIVEN** 队列正在上传
- **WHEN** 用户打开全局暂停
- **THEN** 不再把新的 `pending` 项变为 `uploading`

#### Scenario: Retry failed item
- **GIVEN** 某项状态为 `error`
- **WHEN** 用户点击重试
- **THEN** 该项回到 `pending` 并重新进入泵送

### Requirement: Persist progress across activity and process restarts
客户端 SHALL 持久化未完成队列项的必要信息（至少：本地沙箱路径、文件名、大小、字节进度、状态、目标路径、tus 续传标识/URL 若有）。在应用内切换 Activity/页面时 MUST 不丢失进度展示与续传能力；用户退出应用后再次打开并恢复会话时，MUST 恢复队列并尝试从上次进度续传。

#### Scenario: Navigate away during upload
- **GIVEN** 某项正在 `uploading` 且进度为 40%
- **WHEN** 用户切换到浏览或其他 Activity/页面后返回队列页
- **THEN** 该项仍显示不少于离开前的进度，并继续上传或可续传

#### Scenario: Relaunch app mid-upload
- **GIVEN** 某大视频处于 `uploading` 且已有 tus offset
- **WHEN** 用户退出应用后再次打开并登录（或会话仍有效）
- **THEN** 该项仍在队列中，进度不从 0 重置，并尝试从上次 offset 续传

### Requirement: Show progress feedback
队列 UI SHALL 展示每项进度百分比与整体完成概况（例如已完成数/总数），并在出错时展示可读错误信息。

#### Scenario: Progress updates while uploading
- **GIVEN** 某项正在上传
- **WHEN** tus 报告字节进度
- **THEN** UI 更新该进度且不阻塞其他项展示
