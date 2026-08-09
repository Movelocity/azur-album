## ADDED Requirements

### Requirement: Configurable server base URL including LAN HTTP
移动客户端 SHALL 允许用户配置自托管 Server 的 base URL（含协议、主机、可选端口），并支持局域网地址（例如 `http://192.168.x.x:port`）。配置 MUST 持久化，作为 API 与 tus 的根地址。

#### Scenario: Save LAN HTTP server URL
- **GIVEN** 用户在配置页输入 `http://192.168.1.10:3000`
- **WHEN** 用户保存配置
- **THEN** 之后请求使用该 base URL，且允许对该主机的 cleartext HTTP（在 Android 网络安全策略允许范围内）

### Requirement: Force server setup on first launch
应用首次启动且尚无有效 Server 配置时，客户端 SHALL 强制进入 Server 配置流程，MUST NOT 进入登录或其它业务页。

#### Scenario: First launch without config
- **GIVEN** 全新安装且无已存 base URL
- **WHEN** 用户打开应用
- **THEN** 仅展示 Server 配置 UI，直到保存合法 base URL

### Requirement: Force reconfiguration when server unreachable
当已配置的 base URL 经连通性探测判定不可达时，客户端 SHALL 阻断业务页并要求用户重新配置（或修正）Server 地址，探测成功前 MUST NOT 静默继续使用失效地址发起上传。

#### Scenario: Configured server becomes unreachable
- **GIVEN** 已保存的 base URL 当前无法连接
- **WHEN** 应用启动或在需要网络的关键操作前完成探测
- **THEN** 进入 Server 配置/修复流程，并提示连接失败

#### Scenario: Reachable server proceeds
- **GIVEN** 已保存的 base URL 探测成功
- **WHEN** 用户打开应用
- **THEN** 进入登录或已登录主流程，不强制改配置

### Requirement: Password login with Bearer session
移动客户端 SHALL 通过既有 `POST /api/auth/login` 登录，并将 access token 以 Bearer 方式用于后续 API 与 tus 请求。Token MUST 存入 SecureStore，不得明文写入普通日志。

#### Scenario: Successful login
- **GIVEN** 有效可达的 base URL 与 active 用户凭据
- **WHEN** 用户提交登录
- **THEN** 客户端保存 token 并进入已登录状态

#### Scenario: Failed login shows server error
- **GIVEN** 错误密码或 pending/disabled 用户
- **WHEN** 用户提交登录
- **THEN** 客户端展示服务端错误信息且不进入已登录状态

### Requirement: Logout clears session
用户登出时，客户端 SHALL 清除 SecureStore 中的 token，并阻止继续启动新的 tus 上传，直到再次登录。未完成队列项数据 MAY 保留以便重新登录后续传。

#### Scenario: Logout while queue has pending items
- **GIVEN** 已登录且上传队列中有 pending 项
- **WHEN** 用户登出
- **THEN** token 被清除，且不会再启动新的 tus 上传

### Requirement: Authenticated requests use Authorization header
所有需鉴权的 HTTP/tus 请求 SHALL 携带 `Authorization: Bearer <token>`。客户端 MUST NOT 依赖 cookie 会话。

#### Scenario: Album list request carries Bearer
- **GIVEN** 用户已登录
- **WHEN** 客户端请求相册列表
- **THEN** 请求头包含 `Authorization: Bearer` 与当前 token
