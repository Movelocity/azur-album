# 领域约束

Agent 修改代码时必须遵守，不可自行「优化」或绕过。

| 约束 | 规则 |
|------|------|
| 文件存储 | `/data/users/{username}/{album_path}/{filename}` |
| 缓存路径 | 与原始资源路径保持一致 |
| 相册语义 | 相册 = 真实目录，不是虚拟概念 |
| 关键帧队列 | 并发固定为 1（低功耗模式） |
| 新用户注册 | `status=pending`，需管理员审批 |
| API 响应 | `{ success, data, error }` |
| DB 路径存储 | 相对路径，运行时拼接绝对路径 |

## 开发阶段（只读参考，勿自行推进阶段外功能）

| Phase | 范围 |
|-------|------|
| 1 | 脚手架 + DB schema + 认证 |
| 2 | 相册管理 + tus 上传 + 缩略图 |
| 3 | 搜索筛选 + 标签 + 下载导出 |
| 4 | 视频关键帧 + 存储统计 |
| 5 | React Native 客户端 + CLI |

详细需求见 [PRD.md](../PRD.md)；架构与 API 见 [TECH_DESIGN.md](../TECH_DESIGN.md)。
