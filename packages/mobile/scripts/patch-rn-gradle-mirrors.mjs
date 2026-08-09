#!/usr/bin/env node
/**
 * Patch React Native / Expo includeBuild settings to prefer Aliyun mirrors.
 * Needed when Maven Central resolves via broken VPN fake-IPs (e.g. 198.18.x.x).
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const MIRROR_BLOCK = `pluginManagement {
  repositories {
    // Aliyun only: Maven Central / plugins.gradle.org TLS often broken via VPN fake-IP (198.18.x.x).
    maven { url = uri("https://maven.aliyun.com/repository/public") }
    maven { url = uri("https://maven.aliyun.com/repository/google") }
    maven { url = uri("https://maven.aliyun.com/repository/gradle-plugin") }
  }
}`;

function patchSettingsFile(filePath) {
  if (!fs.existsSync(filePath)) {
    console.warn(`skip missing: ${filePath}`);
    return false;
  }
  let text = fs.readFileSync(filePath, 'utf8');
  if (!text.includes('pluginManagement')) {
    console.warn(`no pluginManagement in ${filePath}`);
    return false;
  }
  const next = text.replace(/pluginManagement\s*\{[\s\S]*?\n\}/, MIRROR_BLOCK);
  if (next === text && text.includes('maven.aliyun.com') && !text.includes('mavenCentral()')) {
    console.log(`already patched: ${filePath}`);
    return false;
  }
  fs.writeFileSync(filePath, next);
  console.log(`patched: ${filePath}`);
  return true;
}

function resolvePkg(specifier, fromPaths) {
  try {
    return require.resolve(specifier, { paths: fromPaths });
  } catch {
    return null;
  }
}

const rnPkg = resolvePkg('react-native/package.json', [mobileRoot]);
const rnGradlePkg = resolvePkg('@react-native/gradle-plugin/package.json', [
  mobileRoot,
  rnPkg ? path.dirname(rnPkg) : mobileRoot,
]);
const expoAutolinkingPkg = resolvePkg('expo-modules-autolinking/package.json', [
  mobileRoot,
  rnPkg ? path.dirname(rnPkg) : mobileRoot,
]);

const targets = [];
if (rnGradlePkg) {
  targets.push(path.join(path.dirname(rnGradlePkg), 'settings.gradle.kts'));
}
if (expoAutolinkingPkg) {
  targets.push(
    path.join(
      path.dirname(expoAutolinkingPkg),
      'android/expo-gradle-plugin/settings.gradle.kts',
    ),
  );
}

if (targets.length === 0) {
  console.error('Could not resolve RN/Expo gradle plugin packages');
  process.exit(1);
}

let changed = false;
for (const target of targets) {
  changed = patchSettingsFile(target) || changed;
}

console.log(changed ? 'RN/Expo gradle mirrors applied.' : 'No RN/Expo gradle changes needed.');
