import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  configureApiClient,
  fetchMe,
  isValidBaseUrl,
  login as apiLogin,
  normalizeBaseUrl,
  probeServer,
} from '@/api/client';
import type { User } from '@/api/types';
import {
  clearSessionTokens,
  loadAccessToken,
  loadBaseUrl,
  loadRefreshToken,
  loadTargetAlbumPath,
  saveAccessToken,
  saveBaseUrl,
  saveRefreshToken,
  saveTargetAlbumPath,
} from '@/session/storage';

export type ServerGate = 'loading' | 'needs_setup' | 'unreachable' | 'ready';

interface SessionContextValue {
  ready: boolean;
  serverGate: ServerGate;
  baseUrl: string | null;
  user: User | null;
  accessToken: string | null;
  targetAlbumPath: string | null;
  setServerUrl: (url: string) => Promise<{ ok: boolean; error?: string }>;
  recheckServer: () => Promise<boolean>;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  setTargetAlbumPath: (path: string | null) => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [serverGate, setServerGate] = useState<ServerGate>('loading');
  const [baseUrl, setBaseUrl] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessTokenState] = useState<string | null>(null);
  const [refreshToken, setRefreshTokenState] = useState<string | null>(null);
  const [targetAlbumPath, setTargetAlbumPathState] = useState<string | null>(null);

  const accessTokenRef = useRef<string | null>(null);
  const refreshTokenRef = useRef<string | null>(null);
  const baseUrlRef = useRef<string | null>(null);

  useEffect(() => {
    accessTokenRef.current = accessToken;
  }, [accessToken]);
  useEffect(() => {
    refreshTokenRef.current = refreshToken;
  }, [refreshToken]);
  useEffect(() => {
    baseUrlRef.current = baseUrl;
  }, [baseUrl]);

  const persistAccessToken = useCallback(async (token: string | null) => {
    accessTokenRef.current = token;
    setAccessTokenState(token);
    await saveAccessToken(token);
  }, []);

  const persistRefreshToken = useCallback(async (token: string | null) => {
    refreshTokenRef.current = token;
    setRefreshTokenState(token);
    await saveRefreshToken(token);
  }, []);

  useEffect(() => {
    configureApiClient({
      getBaseUrl: () => baseUrlRef.current,
      getAccessToken: () => accessTokenRef.current,
      getRefreshToken: () => refreshTokenRef.current,
      setAccessToken: persistAccessToken,
      setRefreshToken: persistRefreshToken,
      onUnauthorized: () => {
        setUser(null);
        setAccessTokenState(null);
        setRefreshTokenState(null);
      },
    });
  }, [persistAccessToken, persistRefreshToken]);

  const applyServerCheck = useCallback(async (url: string | null): Promise<boolean> => {
    if (!url) {
      setServerGate('needs_setup');
      return false;
    }
    const ok = await probeServer(url);
    setServerGate(ok ? 'ready' : 'unreachable');
    return ok;
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [storedBase, storedAccess, storedRefresh, storedTarget] = await Promise.all([
        loadBaseUrl(),
        loadAccessToken(),
        loadRefreshToken(),
        loadTargetAlbumPath(),
      ]);
      if (cancelled) return;

      setBaseUrl(storedBase);
      baseUrlRef.current = storedBase;
      setAccessTokenState(storedAccess);
      accessTokenRef.current = storedAccess;
      setRefreshTokenState(storedRefresh);
      refreshTokenRef.current = storedRefresh;
      setTargetAlbumPathState(storedTarget);

      const reachable = await applyServerCheck(storedBase);
      if (cancelled) return;

      if (reachable && storedAccess) {
        try {
          const me = await fetchMe();
          if (!cancelled) setUser(me);
        } catch {
          await clearSessionTokens();
          if (!cancelled) {
            setUser(null);
            setAccessTokenState(null);
            setRefreshTokenState(null);
          }
        }
      }

      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [applyServerCheck]);

  const setServerUrl = useCallback(
    async (url: string) => {
      if (!isValidBaseUrl(url)) {
        return { ok: false, error: '请输入合法的 http(s) 地址，例如 http://192.168.1.10:3000' };
      }
      const normalized = normalizeBaseUrl(url);
      const ok = await probeServer(normalized);
      if (!ok) {
        setBaseUrl(normalized);
        baseUrlRef.current = normalized;
        await saveBaseUrl(normalized);
        setServerGate('unreachable');
        return { ok: false, error: '无法连接该服务器，请检查地址与网络' };
      }
      setBaseUrl(normalized);
      baseUrlRef.current = normalized;
      await saveBaseUrl(normalized);
      setServerGate('ready');
      return { ok: true };
    },
    [],
  );

  const recheckServer = useCallback(async () => {
    return applyServerCheck(baseUrlRef.current);
  }, [applyServerCheck]);

  const login = useCallback(async (username: string, password: string) => {
    const result = await apiLogin(username, password);
    await persistAccessToken(result.accessToken);
    await persistRefreshToken(result.refreshToken);
    setUser(result.user);
  }, [persistAccessToken, persistRefreshToken]);

  const logout = useCallback(async () => {
    setUser(null);
    await clearSessionTokens();
    setAccessTokenState(null);
    setRefreshTokenState(null);
  }, []);

  const setTargetAlbumPath = useCallback(async (path: string | null) => {
    setTargetAlbumPathState(path);
    await saveTargetAlbumPath(path);
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({
      ready,
      serverGate,
      baseUrl,
      user,
      accessToken,
      targetAlbumPath,
      setServerUrl,
      recheckServer,
      login,
      logout,
      setTargetAlbumPath,
    }),
    [
      ready,
      serverGate,
      baseUrl,
      user,
      accessToken,
      targetAlbumPath,
      setServerUrl,
      recheckServer,
      login,
      logout,
      setTargetAlbumPath,
    ],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used within SessionProvider');
  return ctx;
}
