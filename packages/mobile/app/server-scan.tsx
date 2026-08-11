import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { isValidBaseUrl, probeServer } from '@/api/client';
import { useSession } from '@/session/SessionContext';
import { Muted, PrimaryButton, Screen, Title } from '@/ui/primitives';
import { colors } from '@/theme';

interface ScanPayload {
  type?: string;
  urls?: unknown;
}

function extractUrls(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as ScanPayload;
    if (parsed.type !== 'azur-album-server' || !Array.isArray(parsed.urls)) {
      return [];
    }
    return parsed.urls.filter(
      (item): item is string => typeof item === 'string' && isValidBaseUrl(item)
    );
  } catch {
    return [];
  }
}

export default function ServerScanScreen() {
  const router = useRouter();
  const { setServerUrl } = useSession();
  const [permission, requestPermission] = useCameraPermissions();
  const [probing, setProbing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handlingRef = useRef(false);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      void requestPermission();
    }
  }, [permission, requestPermission]);

  const handleBarcode = async ({ data }: { data: string }) => {
    if (handlingRef.current) return;
    handlingRef.current = true;

    const urls = extractUrls(data);
    if (urls.length === 0) {
      setError('未识别的二维码，请扫描管理页「连接」标签中的二维码');
      handlingRef.current = false;
      return;
    }

    setProbing(true);
    setError(null);
    try {
      const results = await Promise.all(
        urls.map(async (url) => ({ url, ok: await probeServer(url, 3000) }))
      );
      const hit = results.find((item) => item.ok);
      if (!hit) {
        setError('所有地址均无法连通，请确认手机与服务器在同一局域网');
        return;
      }
      const result = await setServerUrl(hit.url);
      if (!result.ok) {
        setError(result.error ?? '配置失败');
        return;
      }
      router.replace('/login');
    } finally {
      setProbing(false);
      handlingRef.current = false;
    }
  };

  if (!permission) {
    return (
      <Screen style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </Screen>
    );
  }

  if (!permission.granted) {
    return (
      <Screen style={styles.center}>
        <Title>需要相机权限</Title>
        <Muted>扫码连接服务器需要使用相机。</Muted>
        <PrimaryButton label="授权相机" onPress={() => void requestPermission()} />
        <View style={styles.back}>
          <PrimaryButton label="返回手动输入" onPress={() => router.back()} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen style={styles.container}>
      <View style={styles.cameraWrap}>
        <CameraView
          style={styles.camera}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={probing ? undefined : (event) => void handleBarcode(event)}
        />
      </View>
      {probing ? (
        <View style={styles.status}>
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.statusText}>正在探测服务器…</Text>
        </View>
      ) : (
        <Muted>对准管理页「连接」标签中的二维码</Muted>
      )}
      {error ? (
        <>
          <Text style={styles.error}>{error}</Text>
          <PrimaryButton label="返回手动输入" onPress={() => router.back()} />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  center: {
    justifyContent: 'center',
  },
  cameraWrap: {
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  camera: {
    width: '100%',
    aspectRatio: 3 / 4,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusText: {
    color: colors.text,
    fontSize: 14,
  },
  error: {
    color: colors.danger,
    fontSize: 14,
    lineHeight: 20,
  },
  back: {
    marginTop: 8,
  },
});
