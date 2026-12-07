import type { Agenda, AgendaSession } from "../../api/roleDashboard";

/** Calendar dates are local dates. UTC ISO prefixes and weekday-only matching are both incorrect. */
export function dateKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function shift(d: Date, days: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}
export function weekOf(date: Date) {
  const monday = shift(date, -((date.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => shift(monday, i));
}
export function sessionTime(
  s: Pick<AgendaSession, "scheduled_start" | "started_at">,
) {
  const raw = s.scheduled_start || s.started_at;
  // Some SQLite-backed deployments return a naive timestamp for a UTC DateTime.
  return raw
    ? Date.parse(
        /T/.test(raw) && !/(?:Z|[+-]\d\d:\d\d)$/i.test(raw) ? `${raw}Z` : raw,
      )
    : NaN;
}
export function learnerCanJoin(s: AgendaSession | undefined, now = Date.now()) {
  if (!s || s.delivery_mode !== "online") return false;
  const delta = sessionTime(s) - now;
  return (
    s.status === "live" ||
    (s.status === "scheduled" && delta <= 60_000 && delta >= -2 * 3600_000)
  );
}
export type AgendaItem = {
  key: string;
  title: string;
  time: string;
  start: number;
  end?: number;
  detail: string;
  classId?: number | null;
  session?: AgendaSession;
};
export function dayItems(agenda: Agenda | null, date: Date): AgendaItem[] {
  if (!agenda) return [];
  const key = dateKey(date);
  const rows: AgendaItem[] = agenda.sessions.flatMap((s) => {
    const start = sessionTime(s);
    if (!Number.isFinite(start) || dateKey(new Date(start)) !== key) return [];
    return [
      {
        key: `s${s.id}`,
        title: s.title,
        start,
        time: new Date(start).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
        classId: s.class_group_id,
        detail: [
          s.host_name,
          s.delivery_mode === "online" ? "Online" : "In person",
          s.status,
        ]
          .filter(Boolean)
          .join(" · "),
        session: s,
      },
    ];
  });
  for (const slot of agenda.slots) {
    if (slot.weekday !== (date.getDay() + 6) % 7) continue;
    const group = agenda.classes.find(c => c.id === slot.class_id);
    if ((group?.start_date && key < group.start_date) || (group?.end_date && key > group.end_date)
      || group?.breaks?.some(([from,to]) => from <= key && key <= to)) continue;
    const start = Date.parse(`${key}T${slot.start_time}`);
    const end = Date.parse(`${key}T${slot.end_time}`);
    // A dated room for exactly this class and start is the actionable occurrence.
    if (
      rows.some(
        (r) =>
          r.classId === slot.class_id &&
          Math.floor(r.start / 60000) === Math.floor(start / 60000),
      )
    )
      continue;
    rows.push({
      key: `t${slot.id}`,
      title: slot.subject || slot.class_name,
      start,
      end,
      classId: slot.class_id,
      time: `${slot.start_time}–${slot.end_time}`,
      detail: [slot.class_name, slot.room, slot.teacher_name]
        .filter(Boolean)
        .join(" · "),
    });
  }
  return rows.sort((a, b) => a.start - b.start);
}

/** Live rooms can span midnight; include them on Home without duplicating them on the calendar. */
export function upcomingItems(agenda: Agenda | null, now: Date): AgendaItem[] {
  if (!agenda) return [];
  const days = new Map(Array.from({ length: 8 }, (_, i) => {
    const day = shift(now, i);
    return [dateKey(day), day] as const;
  }));
  for (const session of agenda.sessions) {
    if (learnerCanJoin(session, now.getTime())) {
      const start = new Date(sessionTime(session));
      if (Number.isFinite(start.getTime())) days.set(dateKey(start), start);
    }
  }
  return Array.from(days.values()).flatMap(day => dayItems(agenda, day)).filter(row =>
    (!row.session || ["scheduled", "live"].includes(row.session.status)) &&
    (learnerCanJoin(row.session, now.getTime()) || (row.end ?? row.start) >= now.getTime())
  ).sort((a, b) => a.start - b.start);
}
