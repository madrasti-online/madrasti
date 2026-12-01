import { useSyncExternalStore } from "react";
import type { RegistrationRole } from "@/data/registration";

export type Draft = { data: Record<string, unknown>; status: "Draft" | "Pending approval" };
const drafts: Record<RegistrationRole, Draft> = { school: { data: {}, status: "Draft" }, tutor: { data: {}, status: "Draft" } };
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export function saveDemoDraft(role: RegistrationRole, data: Record<string, unknown>, status: Draft["status"] = "Draft") {
  drafts[role] = { data, status };
  listeners.forEach(fn => fn());
}
export function useDemoDraft(role: RegistrationRole) {
  return useSyncExternalStore(subscribe, () => drafts[role], () => drafts[role]);
}