import { requireAuth, type CliConfig } from './config.js';

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  error?: { code: string; message: string };
}

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export class SystemError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SystemError';
  }
}

export interface ApiClient {
  request<T>(method: string, path: string, body?: unknown): Promise<T>;
}

export async function createClient(
  config: CliConfig
): Promise<{ client: ApiClient; user: { username: string; role: string } | null }> {
  const auth = requireAuth(config);

  if (auth.apiKey) {
    return {
      client: new FetchClient(config.url, `ApiKey ${auth.apiKey}`),
      user: null,
    };
  }

  const loginClient = new FetchClient(config.url);
  const response = await loginClient.request<{
    accessToken: string;
    user: { username: string; role: string };
  }>('POST', '/api/auth/login', {
    username: auth.username,
    password: auth.password,
  });

  return {
    client: new FetchClient(config.url, `Bearer ${response.accessToken}`),
    user: response.user,
  };
}

class FetchClient implements ApiClient {
  constructor(
    private readonly baseUrl: string,
    private readonly authorization?: string
  ) {}

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
    if (this.authorization) {
      headers.Authorization = this.authorization;
    }

    let response: Response;
    try {
      response = await fetch(new URL(path, this.baseUrl).toString(), {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new SystemError(`Network error: ${message}`);
    }

    let payload: ApiResponse<T>;
    try {
      payload = (await response.json()) as ApiResponse<T>;
    } catch {
      throw new ApiError(
        'INVALID_RESPONSE',
        `Server returned non-JSON response (status ${response.status})`,
        response.status
      );
    }

    if (!response.ok || payload.success === false) {
      const code = payload.error?.code ?? 'UNKNOWN_ERROR';
      const message = payload.error?.message ?? 'Request failed';
      throw new ApiError(code, message, response.status);
    }

    return payload.data;
  }
}
