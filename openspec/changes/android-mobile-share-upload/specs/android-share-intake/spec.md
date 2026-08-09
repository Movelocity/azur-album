## ADDED Requirements

### Requirement: Register inbound Android share intents for images and videos
Android 应用 SHALL 注册**入站**系统分享接收，支持单文件与多文件，MIME 覆盖 `image/*` 与 `video/*`，使用户可在其他应用的分享面板中选择 Azur Album。客户端 MUST NOT 在本期实现将内容分享到外部应用的能力。

#### Scenario: Appear in share sheet for multiple images
- **GIVEN** 用户在系统相册选中多张图片并打开分享面板
- **WHEN** 系统列出可接收应用
- **THEN** Azur Album 出现在列表中且可被选中

### Requirement: Resolve shared payloads into durable local files
收到分享后，客户端 SHALL 解析全部图片/视频条目，将内容复制到应用沙箱得到稳定本地路径，并保留原始文件名（若可得）。无法读取的条目 MUST 向用户报错且不影响其他成功条目进入确认列表。

#### Scenario: Copy shared content URIs to sandbox
- **GIVEN** 系统通过 `ACTION_SEND_MULTIPLE` 传入 2 个 `content://` 图片 URI
- **WHEN** 分享落地页完成解析
- **THEN** 应用沙箱中存在 2 个可读文件副本可供确认上传

#### Scenario: Partial failure still lists successes
- **GIVEN** 分享含 3 个文件且其中 1 个无法读取
- **WHEN** 解析完成
- **THEN** UI 展示 2 个可上传文件与 1 个失败原因

### Requirement: Batch confirm before enqueue and upload
分享落地后，客户端 SHALL 展示批量确认页（文件列表、可选剔除、目标相册）。仅当用户确认后，才允许将选定文件加入 `mobile-upload-queue` 并开始泵送。确认前 MUST NOT 自动入队或开始 tus 上传。

#### Scenario: User confirms batch then upload starts
- **GIVEN** 用户已登录，确认页展示 5 个可读文件且已选目标相册
- **WHEN** 用户确认上传
- **THEN** 这 5 个文件进入队列并开始泵送（若未全局暂停）

#### Scenario: Dismiss confirm without uploading
- **GIVEN** 确认页已展示分享文件
- **WHEN** 用户取消/返回且未确认
- **THEN** 不创建上传队列项，也不启动 tus

#### Scenario: Share while logged out
- **GIVEN** 用户未登录时收到图片分享
- **WHEN** 解析成功
- **THEN** 客户端保留待确认列表并引导登录；登录成功后回到批量确认页，仍须用户确认后才上传

### Requirement: Support cold and warm start share delivery
无论应用当时是否在运行，入站分享 SHALL 能打开批量确认流程，且在同一次分享会话内不丢失已解析的文件列表。

#### Scenario: Cold start from share
- **GIVEN** 应用未在运行
- **WHEN** 用户从其他 App 分享一段视频到 Azur Album
- **THEN** 应用启动并进入分享处理/批量确认流程

### Requirement: Ignore unsupported share payloads
纯文本、仅 URL、或不含图片/视频附件的分享 SHALL 被拒绝或提示不支持，且 MUST NOT 创建空的上传队列项。

#### Scenario: Text-only share
- **GIVEN** 其他应用分享纯文本
- **WHEN** Azur Album 被选为接收方（若系统仍投递）
- **THEN** 客户端提示不支持该类型，不入队
