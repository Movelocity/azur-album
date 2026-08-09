## ADDED Requirements

### Requirement: Browse top-level albums
已登录用户 SHALL 能查看自己的顶层相册列表（名称与封面/占位若可得），并进入某一相册。

#### Scenario: Open album from list
- **GIVEN** 用户已登录且存在顶层相册 `旅行`
- **WHEN** 用户在相册列表点击 `旅行`
- **THEN** 进入该相册的内容浏览页

### Requirement: Browse album contents and series
相册浏览页 SHALL 展示该相册下的直属媒体与一层作品集入口；用户可进入作品集查看其媒体网格。

#### Scenario: Open series from album
- **GIVEN** 相册 `旅行` 下存在作品集 `2024京都`
- **WHEN** 用户点击该作品集
- **THEN** 展示该作品集内的媒体网格

### Requirement: View image and play video
用户从网格打开图片时 SHALL 能查看大图；打开视频时 SHALL 能播放。浏览为只读，MUST NOT 在本期要求编辑或外发分享。

#### Scenario: View image detail
- **GIVEN** 网格中有一张已就绪图片
- **WHEN** 用户点击该图片
- **THEN** 进入可查看的大图界面

#### Scenario: Play video
- **GIVEN** 网格中有一个已就绪视频
- **WHEN** 用户点击该视频
- **THEN** 进入可播放的视频界面

### Requirement: Access browse after upload path is available
基础浏览能力 SHALL 在入站分享上传主路径可用之后交付，并作为同一 Android 客户端的一部分，而不是远期可选附加包。

#### Scenario: Navigate between browse and upload queue
- **GIVEN** 用户已登录
- **WHEN** 用户从浏览页打开上传队列入口（或反之）
- **THEN** 可在两者间切换，且进行中的上传进度按 `mobile-upload-queue` 要求保留
