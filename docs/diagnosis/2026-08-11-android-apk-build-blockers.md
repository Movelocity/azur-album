# 诊断：Android 打包与 adb 推送卡点（2026-08-11）

> 场景：移动端 UI 优化后执行 Release APK 打包，并 `adb install -r` 推送到已连接真机。  
> 结论：最终构建成功并安装成功；主要阻塞来自 Gradle Wrapper 下载与本地工具链，而非业务代码。

## 背景

- 产物路径：`packages/mobile/android/app/build/outputs/apk/release/app-release.apk`
- 文档路径：`packages/mobile/README.md`（`pnpm android:apk` → `adb install -r`）
- 真机：`23113RKC6C`（Xiaomi / vermeer），无线调试

## 卡点一览

| # | 卡点 | 现象 | 是否会再现 | 严重度 |
|---|------|------|------------|--------|
| 1 | Gradle Wrapper 官方源下载卡住 | `./gradlew` 长时间停在 `Downloading https://services.gradle.org/distributions/gradle-9.3.1-bin.zip` | **会** | 高 |
| 2 | pnpm packageManager 链接损坏 | `pnpm` 无法切到仓库声明的 `pnpm@9.12.3`（store 路径 ENOENT） | 中等 | 中 |
| 3 | adb 同机双连接，一 offline | `10.0.0.101:39231` offline + TLS 连接 online | 偶尔 | 低 |
| 4 | 预检 Docker daemon 未运行 | `bash scripts/preflight.sh` FAIL | 视环境 | 低（打 APK 无关） |
| 5 | `@expo/vector-icons` 安装失败 | monorepo 下 `npm install` 触发原生包 `bob` postinstall 失败 | 中等 | 低（已用自绘图标绕过） |

---

## 1. Gradle Wrapper 卡在官方源（主因）

### 现象

- 执行 `./gradlew --stop` / `assembleRelease` 时反复下载 `gradle-9.3.1-bin.zip`
- 进度长时间停在约 20%–30%
- 本机其实已有完整发行版：

```text
~/.gradle/wrapper/dists/gradle-9.3.1-bin/23ovyewtku6u96viwx3xl3oks/gradle-9.3.1
（含 bin/gradle，且存在 .ok 标记）
```

### 根因判断

- Wrapper 仍走 `services.gradle.org`；国内网络慢/不稳时下载挂起
- 本地已解压发行版未被当前 wrapper 会话复用（或 `--stop` 阶段仍触发校验/重下）
- 与业务/Expo 配置无关

### 当时绕过

1. 终止卡住的 wrapper/`java -jar gradle-wrapper.jar --stop` 进程  
2. 直接使用缓存二进制构建：

```bash
export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"

GRADLE_BIN="$HOME/.gradle/wrapper/dists/gradle-9.3.1-bin/23ovyewtku6u96viwx3xl3oks/gradle-9.3.1/bin/gradle"
cd packages/mobile
node ./scripts/apply-android-maven-mirrors.mjs
cd android
"$GRADLE_BIN" assembleRelease --init-script mirror.init.gradle
```

### 复发与缓解

- **会再次出现**（网络条件未变时尤其明显）
- 建议（择一或组合）：
  - 将 `android/gradle/wrapper/gradle-wrapper.properties` 的 `distributionUrl` 改为国内镜像（如腾讯云 / 阿里云 Gradle 镜像）
  - 打包脚本优先探测本地已解压的 `gradle-*-bin`，存在则绕过 wrapper 下载
  - 文档补充「wrapper 卡下载时改用本地 `GRADLE_BIN`」应急步骤

---

## 2. pnpm 工具链损坏

### 现象

```text
[ERROR] Failed to switch pnpm to v9.12.3
... /.pnpm-store/v11/links/@/pnpm/9.12.3/.../bin/pnpm ENOENT
```

### 影响

- `pnpm android:apk` / `pnpm add` 不可靠
- 不阻塞「已有 `android/` + 本地 Gradle」直接 `assembleRelease`

### 复发与缓解

- 换机、清 store、Corepack/Node 升级后可能再坏
- 修复：按仓库 `packageManager` 重装 pnpm，或 `corepack enable && corepack prepare pnpm@9.12.3 --activate`

---

## 3. adb 双连接一 offline

### 现象

```text
10.0.0.101:39231                         offline
adb-8ba68609-OVTmFe._adb-tls-connect._tcp device
```

### 处理

- 选取状态为 `device` 的序列号安装：

```bash
ONLINE=$(adb devices | awk '/\tdevice$/{print $1; exit}')
adb -s "$ONLINE" install -r app/build/outputs/apk/release/app-release.apk
```

### 复发

- 无线调试断线重连时偶尔出现；装包前看 `adb devices` 即可

---

## 4. 次要项

### preflight Docker

- `scripts/preflight.sh` 因 Docker daemon 未运行失败
- **不影响** 纯 Android 本地打包；移动端任务可忽略该项

### vector-icons

- 试图 `npm install @expo/vector-icons` 失败（`bob: command not found` 等 monorepo 副作用）
- 已用 `packages/mobile/src/ui/icons.tsx` 自绘图标替代，短期无需再装

---

## 最终结果

| 步骤 | 结果 |
|------|------|
| `assembleRelease`（本地 Gradle 二进制） | BUILD SUCCESSFUL |
| APK 体积 | ~53MB |
| `adb install -r` → `23113RKC6C` | Success |

## 建议跟进（非必须立刻做）

1. **高优先级**：给 Gradle Wrapper 配国内 `distributionUrl`，或给 `pnpm android:apk` 增加「本地发行版优先」逻辑  
2. 修复本机 pnpm store / Corepack，恢复 canonical `pnpm android:apk` 路径  
3. 在 `packages/mobile/README.md`「排障」增补本节卡点 1、3 的短条目（可选，与本文互链）
