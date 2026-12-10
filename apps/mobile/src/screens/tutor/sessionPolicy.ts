import type { TutorOccurrence } from "../../api/tutorSessionHistory";

/** Some older SQLite deployments serialize server UTC without an offset. */
export function instant(iso?: string | null): number {
  if (!iso || !/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/.test(iso)) return NaN;
  const raw = iso.replace(" ", "T");
  return Date.parse(/(?:Z|[+-]\d\d:?\d\d)$/i.test(raw) ? raw : `${raw}Z`);
}

export function tutorSessionState(s: TutorOccurrence, now: number, asOf = now) {
  const start = instant(s.scheduled_start ?? s.started_at ?? s.ended_at);
  const end = instant(s.scheduled_end);
  const opens = instant(s.join_opens_at);
  const delta = start - now;
  const online = s.delivery_mode === "online";
  const live = s.status === "live";
  const scheduled = s.status === "scheduled";
  const ended = !!s.ended_at || s.status === "ended";
  const cancelled = s.status === "cancelled";
  // Don't invent a duration for an unstarted occurrence with no end on record.
  const expired = s.is_past || s.status === "expired" || (Number.isFinite(end) ? now >= end : scheduled && delta < 0);
  const historical = ended || cancelled || expired;
  const valid = live || (scheduled && Number.isFinite(start));
  const showJoin = valid && online && !historical;
  // The boolean is the server's decision at fetch time. A definite opening
  // timestamp lets a disabled upcoming button unlock on time between polls.
  const windowOpened = Number.isFinite(opens) && now >= opens && asOf < opens;
  const afterOpening = Number.isFinite(opens) ? now >= opens : live;
  return {
    start,
    online,
    badge: cancelled ? "cancelled" : ended ? "ended" : expired ? "past" :
      live ? "live" : scheduled ? "scheduled" : "unknown",
    showJoin,
    canJoin: showJoin && afterOpening && (live || delta <= 15 * 60_000) && (s.can_join || windowOpened),
    canCancel: s.can_cancel && valid && !historical && (scheduled || Number.isFinite(end)),
    history: historical,
    countdown: scheduled && !historical && delta > 0 && delta <= 60 * 60_000 ? Math.ceil(delta / 1000) : null,
  } as const;
}
