import * as SecureStore from "expo-secure-store";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { createDraftStore } from "./profileDraft";

const draftFor = createDraftStore(SecureStore);

export function useProfileDraft(userId: number) {
  const store = useMemo(() => draftFor(userId), [userId]);
  const snapshot = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  useEffect(() => { void store.load(); }, [store]);
  return { ...snapshot, edit: store.edit, acknowledge: store.acknowledge, reload: store.load };
}
