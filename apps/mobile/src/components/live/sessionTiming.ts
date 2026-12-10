import type { ClassroomMode, ClassroomSession } from "../../api/classroom";
import { learnerAdmission, parseWhen, privateOffering, roomVisible } from "./admission.js";
export { parseWhen, privateOffering, roomVisible as isVisible } from "./admission.js";

export function canJoin(s: ClassroomSession, now: number) {
  return learnerAdmission(s, now, true); // `s` is from /sessions/live.
}

export function classTarget(
  rows: ClassroomSession[],
  classId: number | null | undefined,
  mode: ClassroomMode,
  now: number,
) {
  if (classId == null) return undefined;
  const matching = rows.filter(s => roomVisible(s, now) && (privateOffering(s) ?
    mode !== "teacher" && s.offering_id === classId : mode !== "tutor" && s.class_group_id === classId));
  // School groups and tutor offerings are distinct ID spaces. A class-only
  // link that matches both should offer the cards, never auto-join the wrong room.
  if (
    new Set(
      matching.map((s) => (privateOffering(s) ? "tutor" : "school")),
    ).size > 1
  )
    return undefined;
  const options = matching.filter(s => mode !== "student" || canJoin(s, now));
  return options.sort(
    (a, b) =>
      Number(b.status === "live") - Number(a.status === "live") ||
      (parseWhen(a.scheduled_start) ?? 0) - (parseWhen(b.scheduled_start) ?? 0),
  )[0];
}
