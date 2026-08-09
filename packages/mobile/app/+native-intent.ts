export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  // Route inbound Android share deep links into the confirm flow.
  if (path.includes('dataUrl=') || path.includes('shareintent') || path.includes('ShareIntent')) {
    return '/share-confirm';
  }
  if (initial && (path === '/' || path === '')) {
    return '/';
  }
  return path;
}
