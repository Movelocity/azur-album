import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Alert, Box } from '@mui/material';
import { apiRequest, ApiError, clearStoredTokens, getStoredToken, setStoredRefreshToken, setStoredToken, startProactiveTokenRefresh } from '@/services/api';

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

interface RegisterResult {
  user: User;
  accessToken: string;
  refreshToken: string;
}

interface AuthState {
  user: User | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  authError: string | null;
}

interface AuthContextValue extends AuthState {
  login: (credentials: LoginCredentials) => Promise<void>;
  register: (credentials: RegisterCredentials) => Promise<RegisterResult>;
  logout: () => Promise<void>;
  clearAuthError: () => void;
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

function redirectToLogin(): void {
  if (typeof window !== 'undefined') {
    window.location.href = '/login';
  }
}

export function AuthProvider({ children }: AuthProviderProps): React.JSX.Element {
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(() => getStoredToken());
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const clearAuthState = useCallback(() => {
    setUser(null);
    setAccessToken(null);
    clearStoredTokens();
  }, []);

  const checkSession = useCallback(async () => {
    try {
      const me = await apiRequest<User>('GET', '/auth/me');
      if (me.status !== 'active') {
        clearAuthState();
        redirectToLogin();
        return;
      }
      setUser(me);
      setAuthError(null);
    } catch (err) {
      clearAuthState();
      // Only surface non-auth errors as alerts; UNAUTHORIZED simply means the
      // user is not logged in (e.g. on public pages) and should not be noisy.
      if (err instanceof ApiError && err.code !== 'UNAUTHORIZED') {
        setAuthError(err.message);
      } else if (!(err instanceof ApiError)) {
        setAuthError('无法连接到服务器，请稍后重试。');
      }
    } finally {
      setIsLoading(false);
    }
  }, [clearAuthState]);

  useEffect(() => {
    void checkSession();
  }, [checkSession]);

  useEffect(() => {
    if (!user) {
      return;
    }

    return startProactiveTokenRefresh((nextAccessToken) => {
      setAccessToken(nextAccessToken);
    });
  }, [user]);

  const login = useCallback(async (credentials: LoginCredentials) => {
    const data = await apiRequest<{ user: User; accessToken: string; refreshToken: string }>(
      'POST',
      '/auth/login',
      credentials,
    );
    setUser(data.user);
    setAccessToken(data.accessToken);
    setStoredToken(data.accessToken);
    setStoredRefreshToken(data.refreshToken);
    setAuthError(null);
  }, []);

  const register = useCallback(async (credentials: RegisterCredentials): Promise<RegisterResult> => {
    const data = await apiRequest<RegisterResult>('POST', '/auth/register', credentials);
    if (data.user.status === 'active') {
      setUser(data.user);
      setAccessToken(data.accessToken);
      setStoredToken(data.accessToken);
      setStoredRefreshToken(data.refreshToken);
    }
    setAuthError(null);
    return data;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest<void>('POST', '/auth/logout');
    } finally {
      clearAuthState();
      setAuthError(null);
    }
  }, [clearAuthState]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      accessToken,
      isAuthenticated: user !== null,
      isLoading,
      authError,
      login,
      register,
      logout,
      clearAuthError,
    }),
    [user, accessToken, isLoading, authError, login, register, logout, clearAuthError],
  );

  return (
    <AuthContext.Provider value={value}>
      {authError && (
        <Box sx={{ p: 2 }}>
          <Alert severity="error" onClose={clearAuthError}>
            {authError}
          </Alert>
        </Box>
      )}
      {children}
    </AuthContext.Provider>
  );
}
