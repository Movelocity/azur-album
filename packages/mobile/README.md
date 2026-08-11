# Azur Album Mobile (Android)

自托管相册的 Android 客户端（Expo）。一期能力：

- 配置局域网/HTTPS 服务器（首次或连不上时强制配置）
- 登录（Bearer JWT）
- 入站系统分享图片/视频 → **批量确认** → tus 上传队列
- 应用内多选上传
- 上传进度持久化（切页 / 杀进程重开可恢复）
- 基础浏览（相册列表、作品集、看图/播视频）

**不做**：外发分享到其他 App；应用商店发布。

## 环境要求

| 依赖 | 说明 |
|------|------|
| Node.js 20+ / pnpm 9+ | 与仓库根目录一致 |
| JDK 17 | 例如 `brew install --cask temurin` |
| Android SDK | 见下方「安装 Android SDK」 |
| 可达的 Azur Album 服务端 | 局域网或公网，需开放 API + `/files/` |

在仓库根目录：

```bash
bash scripts/preflight.sh
pnpm install
```

## 安装 Android SDK（首次）

本机若没有 Android Studio，可用 Homebrew commandlinetools（本仓库验证路径）：

```bash
brew install --cask android-commandlinetools

export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"

yes | sdkmanager --licenses
sdkmanager --install \
  "platform-tools" \
  "platforms;android-36" \
  "build-tools;36.0.0" \
  "ndk;27.1.12297006"
```

建议写入 shell 配置（`~/.zshrc`）：

```bash
export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"
```

`expo prebuild` 之后，在 `android/local.properties` 写入（该文件已 gitignore，勿提交）：

```properties
sdk.dir=/opt/homebrew/share/android-commandlinetools
```

若使用 Android Studio 默认 SDK，则改为：

```properties
sdk.dir=/Users/<you>/Library/Android/sdk
```

## 生成原生工程

分享 Intent **不能**用 Expo Go，必须 Dev Client / 本地 APK：

```bash
cd packages/mobile
pnpm prebuild
# 国内网络或代理环境下，prebuild 后务必再跑镜像补丁：
pnpm android:mirrors
```

`pnpm android:mirrors` 会：

1. 给 `android/settings.gradle`、`build.gradle` 加上阿里云 Maven 镜像  
2. 修补 RN / Expo `includeBuild` 的 `settings.gradle.kts`（否则仍会打 Maven Central）  
3. 生成 `android/mirror.init.gradle`

## 打本地 Release APK（推荐路径）

```bash
cd packages/mobile
pnpm prebuild                 # 若 android/ 已存在且未改原生配置，可跳过
pnpm android:mirrors
cd android
./gradlew --stop
./gradlew assembleRelease --init-script mirror.init.gradle
```

或一键（需已有 `android/` 且已配置 `local.properties` / `ANDROID_HOME`）：

```bash
cd packages/mobile
pnpm android:apk
```

产物：

```text
packages/mobile/android/app/build/outputs/apk/release/app-release.apk
```

安装到手机（USB 调试或拷贝文件）：

```bash
adb install -r app/build/outputs/apk/release/app-release.apk
```

Debug APK：

```bash
cd android
./gradlew assembleDebug --init-script mirror.init.gradle
# 产物：app/build/outputs/apk/debug/app-debug.apk
```

## 开发运行（可选）

真机已装过带 Dev Client 的包之后：

```bash
cd packages/mobile
pnpm start
# 或直接编译安装：
pnpm run:android
```

## 脚本

| 命令 | 说明 |
|------|------|
| `pnpm start` | Expo Metro |
| `pnpm prebuild` | 生成 / 同步 `android/` |
| `pnpm run:android` | 构建并安装到设备/模拟器 |
| `pnpm android:mirrors` | 应用阿里云 Maven 镜像（含 RN includeBuild） |
| `pnpm android:apk` | 镜像补丁 + `assembleRelease` |
| `pnpm typecheck` | TypeScript |
| `pnpm test` | 单元测试（队列逻辑） |

## 配置门禁（App 内）

1. 首次启动无 Server URL → 强制「服务器配置」  
2. 已配置但 `/health` 不可达 → 强制修复配置  
3. 支持 `http://192.168.x.x:port`（已开启 cleartext）

## 排障

### 安装后打开闪退

常见原因：系统较新（Android 15+ / 16KB 页）+ New Architecture / 多 ABI 原生库未对齐。

本仓库已默认：

- `newArchEnabled: false`
- `compileSdkVersion: 36` + `targetSdkVersion: 34`（用较新工具链编译，但对运行时行为按 Android 14 声明）
- Release 构建仅打 `arm64-v8a`（约 44MB，避开 32 位未对齐库）

请 **clean 重建** 后再装：

```bash
cd packages/mobile
pnpm prebuild -- --clean
pnpm android:mirrors
cd android
./gradlew --stop
./gradlew assembleRelease --init-script mirror.init.gradle
adb install -r app/build/outputs/apk/release/app-release.apk
```

抓闪退日志（USB 调试打开后）：

```bash
adb logcat -c
adb shell am start -n app.azuralbum.mobile/.MainActivity
adb logcat -d | rg -i 'FATAL|AndroidRuntime|azuralbum|SoLoader|UnsatisfiedLink|dlopen'
```

把 `FATAL EXCEPTION` 那段发出来可继续精确定位。

### `Remote host terminated the handshake` / 下载 `kotlin-gradle-plugin` / `foojay-resolver` 失败

本机代理常把 `repo.maven.apache.org` 解析到 `198.18.x.x`，Gradle TLS 会失败。不要只改 `android/build.gradle`——RN 的 `includeBuild` 仍会直连 Central。

```bash
pnpm android:mirrors
cd android
./gradlew assembleRelease --init-script mirror.init.gradle
```

### `SDK location not found`

未设置 SDK。确认：

1. `echo $ANDROID_HOME` 有值，或  
2. 存在 `android/local.properties` 且 `sdk.dir=...` 指向真实 SDK 目录  

并已安装 `platforms;android-36`、`build-tools;36.0.0`、`ndk;27.1.12297006`。

### Metro / `Cannot find module 'babel-preset-expo'` / `@expo/metro-runtime`

在 `packages/mobile` 执行 `pnpm install`，确保这些依赖在 `package.json` 中（当前工程已声明）。不要删掉 `babel-preset-expo`、`@expo/metro-runtime`、`whatwg-fetch`。

### `Metaspace` / Gradle OOM

`android/gradle.properties` 中已提高内存：

```properties
org.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=1024m
```

仍不足时可再加大 `-Xmx`，然后 `./gradlew --stop` 再构建。

### `prebuild` 后镜像配置丢失

`android/` 由 Expo 生成，`prebuild --clean` 会覆盖 Gradle 文件。每次 clean prebuild 后重新执行：

```bash
pnpm android:mirrors
```
