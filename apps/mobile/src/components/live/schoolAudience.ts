// Only an explicit school-wide selection may create a room with no class ID.
export function schoolAudience(
  classes: readonly { id: number }[],
  selection: number | "school" | null,
  linkedClass?: number | null,
): number | "school" | null {
  const target = linkedClass ?? selection;
  if (target === "school") return target;
  if (target != null)
    return classes.some((c) => c.id === target) ? target : null;
  return classes.length === 1 ? classes[0].id : null;
}
