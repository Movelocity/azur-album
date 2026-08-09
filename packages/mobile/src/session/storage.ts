import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const BASE_URL_KEY = 'azur.server.baseUrl';
const ACCESS_TOKEN_KEY = 'azur.auth.accessToken';
const REFRESH_TOKEN_KEY = 'azur.auth.refreshToken';
const TARGET_ALBUM_KEY = 'azur.upload.targetAlbumPath';
const QUEUE_KEY = 'azur.upload.queue.v1';
const PENDING_SHARE_KEY = 'azur.share.pending.v1';

export async function loadBaseUrl(): Promise<string | null> {
  return AsyncStorage.getItem(BASE_URL_KEY);
}

export async function saveBaseUrl(url: string): Promise<void> {
  await AsyncStorage.setItem(BASE_URL_KEY, url);
}

export async function loadAccessToken(): Promise<string | null> {
  return SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
}

export async function saveAccessToken(token: string | null): Promise<void> {
  if (token) {
    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, token);
  } else {
    await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
  }
}

export async function loadRefreshToken(): Promise<string | null> {
  return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
}

export async function saveRefreshToken(token: string | null): Promise<void> {
  if (token) {
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token);
  } else {
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
  }
}

export async function clearSessionTokens(): Promise<void> {
  await Promise.all([saveAccessToken(null), saveRefreshToken(null)]);
}

export async function loadTargetAlbumPath(): Promise<string | null> {
  return AsyncStorage.getItem(TARGET_ALBUM_KEY);
}

export async function saveTargetAlbumPath(path: string | null): Promise<void> {
  if (path) {
    await AsyncStorage.setItem(TARGET_ALBUM_KEY, path);
  } else {
    await AsyncStorage.removeItem(TARGET_ALBUM_KEY);
  }
}

export async function loadQueueJson(): Promise<string | null> {
  return AsyncStorage.getItem(QUEUE_KEY);
}

export async function saveQueueJson(json: string): Promise<void> {
  await AsyncStorage.setItem(QUEUE_KEY, json);
}

export async function loadPendingShareJson(): Promise<string | null> {
  return AsyncStorage.getItem(PENDING_SHARE_KEY);
}

export async function savePendingShareJson(json: string | null): Promise<void> {
  if (json) {
    await AsyncStorage.setItem(PENDING_SHARE_KEY, json);
  } else {
    await AsyncStorage.removeItem(PENDING_SHARE_KEY);
  }
}
