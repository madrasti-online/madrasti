/** Registration changes process-wide WebRTC globals. Never run it at module
 * evaluation, and do not mark it complete if the native binary rejects it. */
export function lazyMediaRoom<T>(
  available: () => boolean,
  register: () => void,
  load: () => T,
) {
  let registered = false;
  return () => {
    if (!available()) return null;
    if (!registered) {
      register();
      registered = true;
    }
    return load();
  };
}
