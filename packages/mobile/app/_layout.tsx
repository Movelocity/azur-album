import { useEffect } from 'react';
import { Stack, useRouter } from 'expo-router';
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import { SessionProvider, useSession } from '@/session/SessionContext';
import { UploadProvider } from '@/upload/UploadContext';
import { colors } from '@/theme';

function ShareIntentBridge() {
  const router = useRouter();
  const { ready, user } = useSession();
  const { hasShareIntent, shareIntent } = useShareIntentContext();

  useEffect(() => {
    if (!ready || !hasShareIntent) return;
    const files = shareIntent.files ?? [];
    if (files.length === 0) return;
    router.push('/share-confirm');
  }, [ready, hasShareIntent, shareIntent, router, user]);

  return null;
}

function RootNavigator() {
  // App stays portrait except media detail, which unlocks while focused.
  useEffect(() => {
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
  }, []);

  return (
    <>
      <ShareIntentBridge />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerTintColor: colors.text,
          headerShadowVisible: false,
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="server-setup" options={{ title: '服务器配置' }} />
        <Stack.Screen name="server-scan" options={{ title: '扫码连接' }} />
        <Stack.Screen name="login" options={{ title: '登录' }} />
        <Stack.Screen name="share-confirm" options={{ title: '确认上传' }} />
        <Stack.Screen name="(main)" options={{ headerShown: false }} />
        <Stack.Screen name="asset/[id]" options={{ title: '媒体' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ShareIntentProvider>
        <SessionProvider>
          <UploadProvider>
            <StatusBar style="light" />
            <RootNavigator />
          </UploadProvider>
        </SessionProvider>
      </ShareIntentProvider>
    </GestureHandlerRootView>
  );
}
