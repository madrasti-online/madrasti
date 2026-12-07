/** Only explicit credential rejection may destroy an existing session. */
export async function restoreSession<T, U>(
  access: string | null, refresh: string | null, deps: {
    me: (token: string) => Promise<U>;
    renew: (token: string) => Promise<T>;
    install: (tokens: T) => Promise<string>;
    rejected: (e: unknown) => boolean;
    invalidate: () => Promise<void>;
  },
): Promise<U | null> {
  if (access) {
    try { return await deps.me(access); }
    catch (e) {
      if (!deps.rejected(e)) throw e;
      if (!refresh) {
        await deps.invalidate();
        return null;
      }
    }
  }
  if (!refresh) return null;
  let tokens: T;
  try { tokens = await deps.renew(refresh); }
  catch (e) {
    if (!deps.rejected(e)) throw e;
    await deps.invalidate();
    return null;
  }
  const renewed = await deps.install(tokens);
  try { return await deps.me(renewed); }
  catch (e) {
    if (!deps.rejected(e)) throw e;
    await deps.invalidate();
    return null;
  }
}
