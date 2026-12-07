/** 시드는 대문자/숫자/한글/일부 기호만, 최대 24자 */
export function normalizeSeed(raw: string | null | undefined): string {
  return (raw ?? '').trim().toUpperCase().replace(/[^0-9A-Z가-힣_-]/g, '').slice(0, 24);
}

export function seedFromUrl(): string {
  return normalizeSeed(new URLSearchParams(location.search).get('seed'));
}

export function seedUrl(seed: string): string {
  const u = new URL(location.href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('seed', seed);
  return u.toString();
}

export function writeSeedToUrl(seed: string): void {
  history.replaceState(null, '', seedUrl(seed));
}
