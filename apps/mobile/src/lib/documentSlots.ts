type Slot = { id: string; name: string; required: boolean };
export type DocumentItem = Slot & { status: "uploaded" | "missing" | "unavailable"; file: string | null; legacyName: string | null };

export function documentSlots(slots: Slot[], uploaded: { kind?: string; name?: string; status?: string }[], legacy: unknown): DocumentItem[] {
  const latest = new Map(uploaded.map(d => [d.kind, d]));
  return slots.map(slot => {
    const remote = latest.get(slot.id);
    const old = Array.isArray(legacy) ? legacy.find(d => d?.id === slot.id && typeof d.file === "string") : null;
    return { ...slot, status: remote?.status === "unavailable" ? "unavailable" : remote ? "uploaded" : "missing", file: remote?.name || null,
      legacyName: remote ? null : old?.file || null };
  });
}
