import path from 'node:path';
import { rm } from 'node:fs/promises';
import { eq } from 'drizzle-orm';
import { db, users } from '@/db/index.js';
import { config } from '@/config.js';

export interface DeleteUserResult {
  id: string;
  username: string;
}

export class UserServiceError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'UserServiceError';
  }
}

export async function deleteUserById(
  id: string,
  currentUserId: string,
): Promise<DeleteUserResult> {
  const [user] = await db
    .select({ id: users.id, username: users.username })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);

  if (!user) {
    throw new UserServiceError('USER_NOT_FOUND', 'User not found');
  }

  if (user.id === currentUserId) {
    throw new UserServiceError(
      'CANNOT_DELETE_SELF',
      'You cannot delete your own account',
    );
  }

  // Delete database records first. Foreign key cascades remove albums,
  // assets, tags, refresh tokens and keyframe caches.
  await db.delete(users).where(eq(users.id, id));

  // Then remove the physical storage directory.
  const userDataDir = path.join(config.DATA_DIR, 'users', user.username);
  await rm(userDataDir, { recursive: true, force: true });

  return { id: user.id, username: user.username };
}
