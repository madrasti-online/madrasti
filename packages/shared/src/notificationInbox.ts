export type NotificationItem = {
  id: number;
  title: string;
  body?: string | null;
  kind: string;
  read: boolean;
  created_at?: string | null;
};
export type InboxPage = { items: NotificationItem[]; unread_count: number };
export type InboxChange = { kind: "all" } | { kind: "read" | "delete"; id: number };
type State = { page: InboxPage | null; busy: boolean; error: "load" | "save" | null };

/** One instance per signed-in view. A poll begun before a write must not undo the write. */
export function createInbox(
  fetchPage: () => Promise<InboxPage>,
  write: (change: InboxChange) => Promise<unknown>,
) {
  let state: State = { page: null, busy: false, error: null };
  let version = 0;
  let session = 0;
  let active = true;
  let pendingRead: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<State>) => {
    state = { ...state, ...patch };
    listeners.forEach(fn => fn());
  };
  function refresh(): Promise<void> {
    if (!active || state.busy) return Promise.resolve();
    if (pendingRead) return pendingRead;
    const request = ++version;
    pendingRead = Promise.resolve().then(fetchPage).then(
      page => { if (request === version) set({ page, error: null }); },
      () => { if (request === version) set({ error: "load" }); },
    ).finally(() => { if (request === version) pendingRead = null; });
    return pendingRead;
  }
  async function change(action: InboxChange) {
    if (!active || state.busy) return false;
    const owner = session;
    const request = ++version;
    pendingRead = null;
    set({ busy: true, error: null });
    try {
      await write(action);
    } catch {
      if (request === version) set({ busy: false, error: "save" });
      return false;
    }
    if (request !== version) return false;
    // Apply only confirmed writes, even if revalidation subsequently fails offline.
    const page = state.page;
    if (page) {
      const all = action.kind === "all";
      const wasUnread = !all && page.items.some(n => n.id === action.id && !n.read);
      set({ page: {
        items: action.kind === "delete" ? page.items.filter(n => n.id !== action.id) :
          page.items.map(n => all || n.id === action.id ? { ...n, read: true } : n),
        unread_count: all ? 0 : Math.max(0, page.unread_count - Number(wasUnread)),
      } });
    }
    set({ busy: false });
    await refresh();
    return owner === session;
  }
  return {
    refresh, change,
    activate() { active = true; },
    cancel() { active = false; session++; version++; pendingRead = null; set({ busy: false }); },
    getSnapshot: () => state,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  };
}
