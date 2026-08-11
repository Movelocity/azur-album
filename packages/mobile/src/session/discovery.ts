import { useCallback, useEffect, useRef, useState } from 'react';
import { NativeEventEmitter, NativeModules, Platform } from 'react-native';

export interface DiscoveredServer {
  name: string;
  host: string;
  port: number;
  /** http://host:port 形式的 baseUrl */
  baseUrl: string;
}

interface NsdModule {
  startDiscovery(): Promise<boolean>;
  stopDiscovery(): Promise<boolean>;
}

function getModule(): NsdModule | null {
  if (Platform.OS !== 'android') return null;
  const mod = NativeModules.AzurNsdDiscovery as NsdModule | undefined;
  return mod ?? null;
}

export function isDiscoveryAvailable(): boolean {
  return getModule() !== null;
}

export function useServerDiscovery() {
  const [servers, setServers] = useState<DiscoveredServer[]>([]);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const emitterRef = useRef<NativeEventEmitter | null>(null);

  const stop = useCallback(async () => {
    const mod = getModule();
    if (!mod) return;
    try {
      await mod.stopDiscovery();
    } catch {
      // 忽略停止失败
    }
    setScanning(false);
  }, []);

  const start = useCallback(async () => {
    const mod = getModule();
    if (!mod) {
      setError('当前构建不包含局域网发现模块');
      return;
    }
    setServers([]);
    setError(null);
    try {
      await mod.startDiscovery();
      setScanning(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    const mod = getModule();
    if (!mod) return;
    const emitter = new NativeEventEmitter(mod as never);
    emitterRef.current = emitter;

    const foundSub = emitter.addListener(
      'AzurNsdServiceFound',
      (payload: { name: string; host: string; port: number }) => {
        if (!payload.host || !payload.port) return;
        const server: DiscoveredServer = {
          name: payload.name,
          host: payload.host,
          port: payload.port,
          baseUrl: `http://${payload.host}:${payload.port}`,
        };
        setServers((prev) => {
          if (prev.some((s) => s.baseUrl === server.baseUrl)) return prev;
          return [...prev, server];
        });
      }
    );
    const lostSub = emitter.addListener(
      'AzurNsdServiceLost',
      (payload: { name: string }) => {
        setServers((prev) => prev.filter((s) => s.name !== payload.name));
      }
    );
    const stateSub = emitter.addListener(
      'AzurNsdDiscoveryState',
      (payload: { state: string; message?: string }) => {
        if (payload.state === 'stopped') setScanning(false);
        if (payload.state === 'error') {
          setError(payload.message ?? '发现服务出错');
          setScanning(false);
        }
      }
    );

    return () => {
      foundSub.remove();
      lostSub.remove();
      stateSub.remove();
      void mod.stopDiscovery().catch(() => undefined);
    };
  }, []);

  return { servers, scanning, error, start, stop };
}
