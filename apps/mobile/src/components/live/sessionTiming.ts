import type { ClassroomMode, ClassroomSession } from "../../api/classroom";

export function parseWhen(iso?: string | null) {
  if (!iso) return null;
  // SQL DATETIME values are UTC and may be serialized without an offset, or
  // with microsecond precision, on different DB drivers.
  const raw = iso.replace(/(\.\d{3})\d+/, "$1");
  const t = Date.parse(
    /T.*(?:Z|[+-]\d\d:\d\d)$/i.test(raw) || !raw.includes("T")
      ? raw
      : `${raw}Z`,
  );
  return Number.isFinite(t) ? t : null;
}

export function isVisible(s: ClassroomSession, now: number) {
  if ((s.delivery_mode || "online") !== "online") return false;
  if (s.status === "live") return true;
  const start = parseWhen(s.scheduled_start);
  return (
    s.status === "scheduled" &&
    start !== null &&
    start - now <= 10 * 60000 &&
    start >= now - 2 * 3600000
  );
}

export function canJoin(s: ClassroomSession, now: number) {
  if (!isVisible(s, now)) return false;
  return (
    s.status === "live" ||
    now >= (parseWhen(s.scheduled_start) ?? Infinity) - 60000
  );
}

export function classTarget(
  rows: ClassroomSession[],
  classId: number | null | undefined,
  mode: ClassroomMode,
  now: number,
) {
  if (classId == null) return undefined;
  const options = rows.filter(
    (s) =>
      (mode !== "student" || canJoin(s, now)) &&
      isVisible(s, now) &&
      (mode === "teacher"
        ? s.class_group_id
        : (s.offering_id ?? s.class_id ?? s.class_group_id)) === classId,
  );
  // School groups and tutor offerings are distinct ID spaces. A class-only
  // link that matches both should offer the cards, never auto-join the wrong room.
  if (
    new Set(
      options.map((s) => (s.offering_id || s.class_id ? "tutor" : "school")),
    ).size > 1
  )
    return undefined;
  return options.sort(
    (a, b) =>
      Number(b.status === "live") - Number(a.status === "live") ||
      (parseWhen(a.scheduled_start) ?? 0) - (parseWhen(b.scheduled_start) ?? 0),
  )[0];
}
