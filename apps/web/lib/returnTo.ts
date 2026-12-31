export function safeReturnTo(candidate: string | null | undefined): string {
  if (!candidate || candidate.length > 2048 || !candidate.startsWith('/') || candidate.startsWith('//') || candidate.includes('\\') || /[\u0000-\u001f]/.test(candidate)) return '/';
  try {
    const url = new URL(candidate, 'https://pindrop.invalid');
    if (url.origin !== 'https://pindrop.invalid') return '/';
    if (url.pathname !== '/' && url.pathname !== '/projects' && !url.pathname.startsWith('/projects/')) return '/';
    return `${url.pathname}${url.search}`;
  } catch { return '/'; }
}
