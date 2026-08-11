#!/usr/bin/env bash
# Build release APK and install to the first online adb device.
# Canonical entry: `make mobile-install` (from repo root).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
MOBILE="$ROOT/packages/mobile"
ANDROID_DIR="$MOBILE/android"
APK="$ANDROID_DIR/app/build/outputs/apk/release/app-release.apk"

if [ ! -d "$ANDROID_DIR" ]; then
  echo "Missing $ANDROID_DIR — run: cd packages/mobile && pnpm prebuild && pnpm android:mirrors"
  exit 1
fi

# JDK 17 (Temurin) — fall back to java_home if present
if [ -z "${JAVA_HOME:-}" ]; then
  if [ -x /usr/libexec/java_home ]; then
    JAVA_HOME="$(/usr/libexec/java_home -v 17 2>/dev/null || /usr/libexec/java_home 2>/dev/null || true)"
  fi
  if [ -z "${JAVA_HOME:-}" ] && [ -d /Library/Java/JavaVirtualMachines/temurin-17.jdk/Contents/Home ]; then
    JAVA_HOME=/Library/Java/JavaVirtualMachines/temurin-17.jdk/Contents/Home
  fi
  export JAVA_HOME
fi

# Android SDK
if [ -z "${ANDROID_HOME:-}" ]; then
  if [ -d /opt/homebrew/share/android-commandlinetools ]; then
    export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
  elif [ -d "${HOME}/Library/Android/sdk" ]; then
    export ANDROID_HOME="${HOME}/Library/Android/sdk"
  fi
fi
if [ -n "${ANDROID_HOME:-}" ]; then
  export ANDROID_SDK_ROOT="$ANDROID_HOME"
  export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"
fi
if [ -n "${JAVA_HOME:-}" ]; then
  export PATH="$JAVA_HOME/bin:$PATH"
fi

if ! command -v adb >/dev/null 2>&1; then
  echo "adb not found. Install platform-tools and ensure ANDROID_HOME/platform-tools is on PATH."
  exit 1
fi

if ! command -v java >/dev/null 2>&1; then
  echo "java not found. Install JDK 17 (e.g. brew install --cask temurin)."
  exit 1
fi

echo "==> Applying Maven mirrors"
(cd "$MOBILE" && node ./scripts/apply-android-maven-mirrors.mjs)

# Prefer a locally cached Gradle distribution — wrapper download often stalls on services.gradle.org
GRADLE_BIN=""
if [ -d "${HOME}/.gradle/wrapper/dists" ]; then
  GRADLE_BIN="$(find "${HOME}/.gradle/wrapper/dists" -type f -path '*/gradle-9.3.1/bin/gradle' 2>/dev/null | head -1 || true)"
fi
if [ -z "$GRADLE_BIN" ] || [ ! -x "$GRADLE_BIN" ]; then
  GRADLE_BIN="$ANDROID_DIR/gradlew"
fi

echo "==> assembleRelease (gradle: $GRADLE_BIN)"
(
  cd "$ANDROID_DIR"
  "$GRADLE_BIN" assembleRelease --init-script mirror.init.gradle
)

if [ ! -f "$APK" ]; then
  echo "APK not found: $APK"
  exit 1
fi
ls -lh "$APK"

# Pick first online device (skip offline / unauthorized)
DEVICE="${ADB_SERIAL:-}"
if [ -z "$DEVICE" ]; then
  DEVICE="$(adb devices | awk '/\tdevice$/{print $1; exit}')"
fi
if [ -z "$DEVICE" ]; then
  echo "No online adb device. Connect USB/wireless debugging and retry."
  adb devices -l
  exit 1
fi

echo "==> adb install -r → $DEVICE"
adb -s "$DEVICE" install -r "$APK"
echo "Done."
