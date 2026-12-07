/** Only explicitly edited fields are drafts. Refreshing /me or uploading media changes the
 * baseline, never the draft. Clearing a successful PATCH must not erase a later keystroke. */
export type Draft = Record<string, string>;
export const accountFields = ["full_name", "phone", "country_code"] as const;
export const bankFields = ["account_name", "bank_name", "sort_code", "account_number", "iban"] as const;
export const tutorFields = ["display_name", "subjects", "city", "bio", "rate_from_gbp", "currency",
  "is_listed", ...bankFields.map(k => `bank.${k}`)] as const;

export function selectDraft(draft: Draft, keys: readonly string[]): Draft {
  return Object.fromEntries(keys.filter(k => typeof draft[k] === "string").map(k => [k, draft[k]]));
}

export function acknowledgeDraft(current: Draft, sent: Draft): Draft {
  return Object.fromEntries(Object.entries(current).filter(([k, value]) => sent[k] !== value));
}

export function accountChanges(draft: Draft) {
  const body: { full_name?: string; phone?: string | null; country_code?: string | null } = {};
  if ("full_name" in draft) body.full_name = draft.full_name.trim();
  if ("phone" in draft) body.phone = draft.phone.trim() || null;
  if ("country_code" in draft) body.country_code = draft.country_code.trim().toUpperCase() || null;
  return body;
}

export function tutorChanges(draft: Draft, bank: Record<string, string | null | undefined>) {
  const body: Record<string, unknown> = {};
  for (const [k, value] of Object.entries(draft)) {
    if (k.startsWith("bank.")) continue;
    if (k === "is_listed") body[k] = value === "true";
    else if (k === "rate_from_gbp") body[k] = value.trim() ? Number(value) : null;
    else body[k] = value.trim() || null;
  }
  if (bankFields.some(k => `bank.${k}` in draft)) {
    body.bank_details = { ...bank, ...Object.fromEntries(bankFields.filter(k => `bank.${k}` in draft)
      .map(k => [k, draft[`bank.${k}`].trim() || null])) };
  }
  return body;
}

type Snapshot = { ready: boolean; values: Draft; error: string };
type Storage = {
  getItemAsync: (k: string) => Promise<string | null>;
  setItemAsync: (k: string, value: string) => Promise<void>;
  deleteItemAsync: (k: string) => Promise<void>;
};

/** Shared across profile/role remounts until the last write drains; no unencrypted bank draft. */
export function createDraftStore(storage: Storage) {
  const entries = new Map<number, ReturnType<typeof create>>();
  function create(userId: number) {
    const key = `madrasti.profile.draft.v1.${userId}`;
    let state: Snapshot = { ready: false, values: {}, error: "" };
    let pending = Promise.resolve();
    let loading = false;
    const listeners = new Set<() => void>();
    const notify = (next: Snapshot) => { state = next; listeners.forEach(f => f()); };
    const release = () => {
      const last = pending;
      void last.then(() => {
        if (last === pending && !listeners.size && !loading && !state.error && entries.get(userId) === store)
          entries.delete(userId);
      });
    };
    const write = (values: Draft) => {
      notify({ ready: true, values, error: "" });
      pending = pending.then(async () => {
        if (state.values !== values) return;
        if (Object.keys(values).length) await storage.setItemAsync(key, JSON.stringify(values));
        else await storage.deleteItemAsync(key);
      }).catch(() => {
        if (state.values === values) notify({ ...state, error: "Could not save this draft on the device." });
      });
    };
    const load = async () => {
      if (state.ready) { if (state.error) write(state.values); return; }
      if (loading) return;
      loading = true;
      try {
        const raw = await storage.getItemAsync(key);
        const values = selectDraft(raw ? JSON.parse(raw) : {}, [...accountFields, ...tutorFields]);
        notify({ ready: true, values, error: "" });
      } catch { notify({ ...state, error: "Could not read the saved draft." }); }
      finally { loading = false; release(); }
    };
    const store = {
      snapshot: () => state,
      subscribe(fn: () => void) {
        listeners.add(fn);
        return () => { listeners.delete(fn); release(); };
      },
      load,
      flushed: () => pending,
      edit(patch: Draft) { if (state.ready) write({ ...state.values, ...patch }); },
      acknowledge(sent: Draft) { if (state.ready) write(acknowledgeDraft(state.values, sent)); },
    };
    return store;
  }
  return (userId: number) => {
    const store = entries.get(userId) || create(userId);
    entries.set(userId, store);
    return store;
  };
}
