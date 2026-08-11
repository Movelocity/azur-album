# Mobile（Android）

Expo / React Native 客户端，包路径 `packages/mobile`。仅本地 APK / Dev Client，不做应用商店发布。

## 真机安装（canonical）

仓库根目录：

```bash
make mobile-install
```

指定设备：

```bash
ADB_SERIAL=<serial> make mobile-install
```

脚本：`packages/mobile/scripts/build-and-install.sh`  
流程：Maven 镜像补丁 → `assembleRelease`（优先本地已缓存 Gradle）→ `adb install -r` 到第一台在线设备。

产物：

```text
packages/mobile/android/app/build/outputs/apk/release/app-release.apk
```

## 首次生成原生工程

若尚无 `packages/mobile/android/`：

```bash
cd packages/mobile
pnpm prebuild
pnpm android:mirrors
```

之后日常只用根目录 `make mobile-install`。

## 环境

| 依赖 | 说明 |
|------|------|
| JDK 17 | 如 Temurin |
| Android SDK | `ANDROID_HOME` 或 `android/local.properties` 的 `sdk.dir` |
| adb | `platform-tools`，设备需 `adb devices` 显示 `device` |

更细的排障（闪退、镜像、Gradle 下载卡住）见 [packages/mobile/README.md](../packages/mobile/README.md)。
