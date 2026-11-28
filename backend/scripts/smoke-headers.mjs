/** Optional session cookie for protected smoke scripts. */
export function smokeHeaders(extra = {}) {
  const cookie = process.env.SMOKE_COOKIE;
  return { ...extra, ...(cookie ? { Cookie: cookie } : {}) };
}
