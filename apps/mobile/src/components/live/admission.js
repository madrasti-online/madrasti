/**
 * Common to the scoped room-discovery list and the learner's dated agenda.
 * @typedef {object} Timing
 * @property {string} status
 * @property {string=} delivery_mode
 * @property {number | null=} offering_id
 * @property {number | null=} class_group_id
 * @property {number | null=} organisation_id
 * @property {string | null=} scheduled_start
 * @property {string | null=} scheduled_end
 * @property {string | null=} ended_at
 * @property {boolean=} is_past
 */

/** @param {string | null | undefined} iso */
export function parseWhen(iso) {
  if (!iso || !/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/.test(iso)) return null;
  const raw = iso.replace(" ", "T").replace(/(\.\d{3})\d+/, "$1");
  const ms = Date.parse(/(?:Z|[+-]\d\d:?\d\d)$/i.test(raw) ? raw : `${raw}Z`);
  return Number.isFinite(ms) ? ms : null;
}

/** `class_id` alone is not a private offering. School-wide rooms may also lack a group.
 * @param {Timing} s */
export function privateOffering(s) {
  return Number.isInteger(s.offering_id) && Number(s.offering_id) > 0 && s.organisation_id == null && s.class_group_id == null;
}

/** @param {Timing} s @param {number} now */
export function roomVisible(s, now) {
  if ((s.delivery_mode || "online") !== "online" || s.ended_at || s.is_past) return false;
  const end = parseWhen(s.scheduled_end);
  if (end !== null && now >= end) return false;
  const start = parseWhen(s.scheduled_start);
  if (s.status === "live") return !privateOffering(s) || start === null || now >= start - 15 * 60_000;
  if (s.status !== "scheduled" || start === null) return false;
  // The discovery endpoint already excludes expired tutor rows. Do not truncate
  // a still-open tutor class to the school's two-hour discovery lookback.
  return privateOffering(s) ? now >= start - 15 * 60_000 : now >= start - 10 * 60_000 && now <= start + 2 * 3600_000;
}

/** @param {Timing} s @param {number} now @param {boolean} listed whether the scoped server list confirmed the occurrence */
export function learnerAdmission(s, now, listed) {
  if (!roomVisible(s, now)) return false;
  const tutor = privateOffering(s);
  const start = parseWhen(s.scheduled_start);
  if (tutor && parseWhen(s.scheduled_end) === null && (s.status === "live" || (start !== null && now >= start))) {
    // Legacy learner agenda rows have no end. A weekday or a guessed duration
    // cannot tell us whether this particular room is still open.
    return listed;
  }
  return s.status === "live" || (start !== null && now >= start - (tutor ? 15 : 1) * 60_000);
}

/**
 * Legacy agendas do not include scheduled_end. Only supplement ambiguous open
 * tutor occurrences, by exact visible session ID; never infer an end or equate
 * today's booking or the same offering's next occurrence with this room.
 * @param {(Timing & {id: number})[]} sessions
 * @param {number} now
 * @param {(offeringId?: number) => Promise<(Timing & {id: number})[]>} list - requests a page of 100 or fewer rooms
 */
export async function confirmedTutorRooms(sessions, now, list) {
  const candidates = sessions.filter(s => {
    if (!privateOffering(s) || parseWhen(s.scheduled_end) !== null || !roomVisible(s, now)) return false;
    const start = parseWhen(s.scheduled_start);
    return s.status === "live" || (start !== null && start >= now - 2 * 86400_000 && start <= now + 30_000);
  });
  /** @type {Set<number>} */
  const confirmed = new Set();
  if (!candidates.length) return confirmed;
  const wanted = new Map(candidates.map(s => [s.id, s.offering_id]));
  /** @param {(Timing & {id: number})[]} rows */
  const include = rows => {
    for (const row of rows)
      if (privateOffering(row) && wanted.get(row.id) === row.offering_id && roomVisible(row, now)) confirmed.add(row.id);
  };
  const first = await list();
  include(first);
  if (first.length >= 100) {
    // A full general page can omit a valid room; narrow only those misses by offering.
    const missing = new Set(candidates.filter(s => !confirmed.has(s.id)).map(s => Number(s.offering_id)));
    await Promise.all([...missing].map(async id => include(await list(id))));
  }
  return confirmed;
}
