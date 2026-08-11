#!/usr/bin/env node
/**
 * Re-apply Aliyun Maven mirrors after `expo prebuild` regenerates android/.
 * Also patches RN/Expo includeBuild settings (Maven Central often broken via VPN fake-IP).
 *
 * Run from packages/mobile:
 *   node ./scripts/apply-android-maven-mirrors.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const android = path.join(root, 'android');
const settingsPath = path.join(android, 'settings.gradle');
const buildPath = path.join(android, 'build.gradle');
const propsPath = path.join(android, 'gradle.properties');
const initPath = path.join(android, 'mirror.init.gradle');

const patchRn = spawnSync(process.execPath, [path.join(root, 'scripts/patch-rn-gradle-mirrors.mjs')], {
  stdio: 'inherit',
});
if (patchRn.status !== 0) {
  process.exit(patchRn.status ?? 1);
}

if (!fs.existsSync(settingsPath)) {
  console.error('android/ not found. Run `pnpm prebuild` first.');
  process.exit(1);
}

const mirrorRepos = `  repositories {
    // Prefer CN mirrors: Gradle's HTTP client sometimes fails TLS to Maven Central.
    maven { url 'https://maven.aliyun.com/repository/gradle-plugin' }
    maven { url 'https://maven.aliyun.com/repository/google' }
    maven { url 'https://maven.aliyun.com/repository/public' }
    google()
    mavenCentral()
    gradlePluginPortal()
  }
`;

let settings = fs.readFileSync(settingsPath, 'utf8');
if (!settings.includes('maven.aliyun.com')) {
  if (!settings.includes('pluginManagement {')) {
    console.error('Unexpected settings.gradle: missing pluginManagement');
    process.exit(1);
  }
  settings = settings.replace(
    /pluginManagement \{\n/,
    `pluginManagement {\n${mirrorRepos}\n`,
  );
  fs.writeFileSync(settingsPath, settings);
  console.log('Patched settings.gradle');
} else {
  console.log('settings.gradle already has mirrors');
}

let build = fs.readFileSync(buildPath, 'utf8');
if (!build.includes('maven.aliyun.com')) {
  build = build.replace(
    /repositories \{\n\s*google\(\)\n\s*mavenCentral\(\)\n\s*\}/g,
    `repositories {
    maven { url 'https://maven.aliyun.com/repository/google' }
    maven { url 'https://maven.aliyun.com/repository/public' }
    google()
    mavenCentral()
  }`,
  );
  build = build.replace(
    /repositories \{\n\s*google\(\)\n\s*mavenCentral\(\)\n\s*maven \{ url 'https:\/\/www\.jitpack\.io' \}\n\s*\}/,
    `repositories {
    maven { url 'https://maven.aliyun.com/repository/google' }
    maven { url 'https://maven.aliyun.com/repository/public' }
    google()
    mavenCentral()
    maven { url 'https://www.jitpack.io' }
  }`,
  );
  fs.writeFileSync(buildPath, build);
  console.log('Patched build.gradle');
} else {
  console.log('build.gradle already has mirrors');
}

let props = fs.readFileSync(propsPath, 'utf8');
if (!props.includes('systemProp.https.protocols')) {
  props = props.replace(
    /org\.gradle\.jvmargs=.*\n/,
    (m) =>
      `${m}# Mitigate intermittent TLS handshake failures against Maven Central.\nsystemProp.https.protocols=TLSv1.2,TLSv1.3\nsystemProp.java.net.preferIPv4Stack=true\nsystemProp.http.keepAlive=true\n`,
  );
}

// Prefer stability on newer Android devices: old arch + arm64-only APK.
props = props.replace(/newArchEnabled\s*=\s*true/g, 'newArchEnabled=false');
if (!/^newArchEnabled=/m.test(props)) {
  props += '\nnewArchEnabled=false\n';
}
if (/^reactNativeArchitectures=/m.test(props)) {
  props = props.replace(
    /^reactNativeArchitectures=.*$/m,
    'reactNativeArchitectures=arm64-v8a',
  );
} else {
  props += '\nreactNativeArchitectures=arm64-v8a\n';
}

fs.writeFileSync(propsPath, props);
console.log('Patched gradle.properties (mirrors + newArch=false + arm64-only)');

fs.writeFileSync(
  initPath,
  `settingsEvaluated { settings ->
  settings.pluginManagement.repositories.clear()
  settings.pluginManagement.repositories.maven { url 'https://maven.aliyun.com/repository/gradle-plugin' }
  settings.pluginManagement.repositories.maven { url 'https://maven.aliyun.com/repository/google' }
  settings.pluginManagement.repositories.maven { url 'https://maven.aliyun.com/repository/public' }
  settings.pluginManagement.repositories.google()
  settings.pluginManagement.repositories.mavenCentral()
  settings.pluginManagement.repositories.gradlePluginPortal()
}

allprojects {
  buildscript {
    repositories {
      maven { url 'https://maven.aliyun.com/repository/google' }
      maven { url 'https://maven.aliyun.com/repository/public' }
      google()
      mavenCentral()
    }
  }
  repositories {
    maven { url 'https://maven.aliyun.com/repository/google' }
    maven { url 'https://maven.aliyun.com/repository/public' }
    google()
    mavenCentral()
    maven { url 'https://www.jitpack.io' }
  }
}
`,
);
console.log('Wrote mirror.init.gradle');
console.log('Next: cd android && ./gradlew --stop && ./gradlew assembleRelease --init-script mirror.init.gradle');
