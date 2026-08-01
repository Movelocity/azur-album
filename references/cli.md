# CLI（packages/cli）

## 构建

```bash
pnpm --filter @azur-album/cli build
```

## 认证（二选一，不可混用）

| 方式 | 参数 | 环境变量 | 服务端要求 |
|------|------|----------|------------|
| API Key | `--api-key <key>` | `AZUR_API_KEY` | 设置 `AZUR_API_KEY` |
| 管理员账号 | `--username <u> --password <p>` | `AZUR_USERNAME` / `AZUR_PASSWORD` | — |

## 常用命令

```bash
# 用户管理
azur users list --api-key $AZUR_API_KEY
azur users create alice --password changeme --admin --api-key $AZUR_API_KEY

# 批量导入（--album 缺省使用源目录名）
azur import /mnt/photos --user alice --album 旅行/2024 --api-key $AZUR_API_KEY

# 扫描并等待完成
azur scan --user alice --api-key $AZUR_API_KEY

# 为用户所有视频生成关键帧
azur keyframes --user alice --api-key $AZUR_API_KEY

# 存储统计
azur stats --api-key $AZUR_API_KEY
```

## 退出码

| 码 | 含义 |
|----|------|
| 0 | 成功 |
| 1 | 业务错误（API 错误、参数校验失败等） |
| 2 | 系统错误（网络异常、未配置认证等） |
