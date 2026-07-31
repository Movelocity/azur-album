import type { ApiClient } from '../client.js';

interface User {
  id: string;
  username: string;
}

export async function findUserIdByUsername(
  client: ApiClient,
  username: string
): Promise<string> {
  const users = await client.request<User[]>('GET', '/api/users');
  const user = users.find((u) => u.username === username);
  if (!user) {
    throw new Error(`User not found: ${username}`);
  }
  return user.id;
}
