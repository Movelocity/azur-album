## ADDED Requirements

### Requirement: Choose target album path before upload
已登录用户 SHALL 能从服务端相册数据中选择上传目标路径：顶层相册，或一层作品集路径 `{top-level}/{series}`。未选择有效目标时，客户端 MUST NOT 开始上传。

#### Scenario: Select top-level album
- **GIVEN** 用户已登录且拥有顶层相册 `旅行`
- **WHEN** 用户选择 `旅行` 作为目标
- **THEN** 当前 `targetAlbumPath` 为 `旅行`

#### Scenario: Select series under album
- **GIVEN** 相册 `旅行` 下存在作品集 `2024京都`
- **WHEN** 用户选择该作品集
- **THEN** 当前 `targetAlbumPath` 为 `旅行/2024京都`

### Requirement: Remember last target album
客户端 SHALL 为当前用户持久化最近一次成功使用的 `targetAlbumPath`，并在下次进入目标选择或分享批量确认时预填（若该路径仍存在）。

#### Scenario: Prefill last target on share confirm
- **GIVEN** 用户上次上传目标为 `旅行/2024京都`
- **WHEN** 用户从系统分享进入批量确认页且仍已登录
- **THEN** 确认页默认展示该目标，用户可改选

### Requirement: Block upload when target missing
若当前无 `targetAlbumPath`，应用内选文件与分享批量确认的「开始上传」动作 MUST 被阻止并提示先选择相册。

#### Scenario: Share confirm without target
- **GIVEN** 批量确认页尚未选择目标相册
- **WHEN** 用户点击开始上传
- **THEN** 不入队，并提示选择目标
