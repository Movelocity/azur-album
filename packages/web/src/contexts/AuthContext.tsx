import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiRequest, setStoredToken } from '@/services/api';

export interface User {
  id: string;
  username: string;
  email: string | null;
  role: 'admin' | 'user';
  status: 'pending' | 'active' | 'disabled';
}

interface LoginCredentials {
  username: string;
  password: string;
}

interface RegisterCredentials {
  username: string;
  password: string;
  email?: string;
}

const REFRESH_TOKEN_KEY = 'azur_album_refresh_token';

interface AuthState {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
}

interface AuthContextValue extends AuthState {
  login: (credentials: LoginCredentials) => Promise<void>;
  register: (credentials: RegisterCredentials) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

interface AuthProviderProps {
  children: React.ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps): React.JSX.Element {
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const validateToken = useCallback(async (token: string) => {
    try {
      const me = await apiRequest<User>('GET', '/auth/me', undefined, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setUser(me);
      setAccessToken(token);
      setStoredToken(token);
    } catch {
      setUser(null);
      setAccessToken(null);
      setRefreshToken(null);
      setStoredToken(null);
      localStorage.removeItem(REFRESH_TOKEN_KEY);
    }
  }, []);

  useEffect(() => {
    const token = localStorage.getItem('azur_album_access_token');
    const storedRefresh = localStorage.getItem(REFRESH_TOKEN_KEY);
    if (storedRefresh) {
      setRefreshToken(storedRefresh);
    }
    if (token) {
      void validateToken(token).finally(() => setIsLoading(false));
    } else {
      setIsLoading(false);
    }
  }, [validateToken]);

  const login = useCallback(async (credentials: LoginCredentials) => {
    const data = await apiRequest<{ user: User; accessToken: string; refreshToken: string }>('POST', '/auth/login', credentials);
    setUser(data.user);
    setAccessToken(data.accessToken);
    setRefreshToken(data.refreshToken);
    setStoredToken(data.accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, data.refreshToken);
  }, []);

  const register = useCallback(async (credentials: RegisterCredentials) => {
    await apiRequest<void>('POST', '/auth/register', credentials);
  }, []);

  const logout = useCallback(async () => {
    const storedRefresh = refreshToken ?? localStorage.getItem(REFRESH_TOKEN_KEY);
    try {
      if (storedRefresh) {
        await apiRequest<void>('POST', '/auth/logout', { refreshToken: storedRefresh });
      }
    } finally {
      setUser(null);
      setAccessToken(null);
      setRefreshToken(null);
      setStoredToken(null);
      localStorage.removeItem(REFRESH_TOKEN_KEY);
    }
  }, [refreshToken]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      accessToken,
      refreshToken,
      isAuthenticated: user !== null && accessToken !== null,
      isLoading,
      login,
      register,
      logout,
    }),
    [user, accessToken, refreshToken, isLoading, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
