import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { tutorCivilDate } from "../src/screens/tutor/calendarZone.ts";
import { attendanceLabelKey, hostJoinErrorKey, tutorLocale } from "../src/screens/tutor/sessionLocale.ts";
import { instant, tutorSessionState } from "../src/screens/tutor/sessionPolicy.ts";
import { dateKey, learnerCanJoin, shift, weekOf } from "../src/screens/wired/agendaDates.ts";
import { canJoin, classTarget, isVisible } from "../src/components/live/sessionTiming.ts";
import { confirmedTutorRooms } from "../src/components/live/admission.js";

const start = instant("2026-12-10T18:00:00Z");
const min = 60_000;
const iso = ms => new Date(ms).toISOString();
const s = {
  id: 8, title: "Arabic", status: "scheduled", delivery_mode: "online",
  scheduled_start: iso(start), join_opens_at: iso(start - 15 * min), scheduled_end: iso(start + 35 * min),
  started_at: null, ended_at: null, can_join: false, can_cancel: true, is_past: false,
};

test("the final-hour countdown and 15-minute opening have independent, exact boundaries", () => {
  const asOf = start - 65 * min;
  const state = t => tutorSessionState(s, t, asOf);
  assert.equal(state(start - 60 * min - 1).countdown, null);
  assert.equal(state(start - 60 * min).countdown, 3600);
  assert.equal(state(start - 59 * min - 58_001).countdown, 3599);
  assert.equal(state(start - 15 * min - 1).showJoin, true);
  assert.equal(state(start - 15 * min - 1).canJoin, false);
  assert.equal(state(start - 15 * min).canJoin, true); // tick without a refetch
  assert.equal(state(start - 1).countdown, 1);
  assert.equal(state(start).countdown, null);
  assert.equal(state(start - 20 * 24 * 60 * min).canCancel, true);
  assert.equal(state(start - 1).canCancel, true);
  assert.equal(state(start).canCancel, true);
});

test("a stale scheduled/live row turns history-only exactly at the occurrence's server end", () => {
  for (const status of ["scheduled", "live"]) {
    const row = { ...s, status, can_join: true };
    assert.equal(tutorSessionState(row, start + 35 * min - 1).canJoin, true);
    for (const time of [start, start + min, start + 35 * min - 1]) {
      assert.equal(tutorSessionState(row, time).canCancel, true);
      assert.equal(tutorSessionState({ ...row, can_cancel: false }, time).canCancel, false);
    }
    for (const time of [start + 35 * min, start + 35 * min + 1, start + 8 * 86400_000]) {
      const v = tutorSessionState(row, time);
      assert.deepEqual([v.showJoin, v.canJoin, v.canCancel, v.history, v.countdown], [false, false, false, true, null]);
    }
  }
});

test("status and real ends win over schedule, cached booleans and client clock skew", () => {
  for (const row of [{ status: "ended" }, { status: "cancelled" }, { status: "expired" },
    { is_past: true }, { ended_at: iso(start - min) }]) {
    const v = tutorSessionState({ ...s, ...row, can_join: true, can_cancel: true }, start - 2 * min);
    assert.deepEqual([v.showJoin, v.canCancel, v.history], [false, false, true]);
  }
  const denied = tutorSessionState({ ...s, can_cancel: false }, start - min, start - 2 * min);
  assert.equal(denied.canJoin, false); // a server refusal observed *after* opening is not overridden
  assert.equal(denied.canCancel, false);
  const inPerson = tutorSessionState({ ...s, delivery_mode: "in_school" }, start - min);
  assert.deepEqual([inPerson.showJoin, inPerson.canCancel], [false, true]);
  assert.equal(tutorSessionState({ ...s, scheduled_end: null }, start + 1).history, true);
  const live = tutorSessionState({ ...s, can_join: true, can_cancel: false, status: "live", scheduled_start: null,
    started_at: iso(start), scheduled_end: null, join_opens_at: null }, start + min);
  assert.deepEqual([live.canJoin, live.canCancel, live.history], [true, false, false]);
});

test("private offering opens at -15 in discovery, deep links and learner agendas; a school still opens at -1", () => {
  const tutor = { ...s, offering_id: 7, class_id: 7, class_group_id: null, organisation_id: null };
  const school = { ...s, offering_id: null, class_id: null, class_group_id: 7, organisation_id: 99 };
  for (const row of [school, { ...school, class_id: 7 }, { ...school, offering_id: 7 }]) {
    assert.equal(isVisible(row, start - 15 * min), false);
    assert.equal(canJoin(row, start - min - 1), false);
    assert.equal(learnerCanJoin(row, start - min - 1), false);
    assert.equal(learnerCanJoin(row, start - min), true);
    assert.equal(canJoin(row, start - min), true);
  }
  for (const time of [start - 15 * min - 1, start - 15 * min, start - 14 * min, start]) {
    const open = time >= start - 15 * min;
    assert.equal(isVisible(tutor, time), open);
    assert.equal(canJoin(tutor, time), open);
    assert.equal(learnerCanJoin(tutor, time), open);
    assert.equal(classTarget([tutor], 7, "student", time), open ? tutor : undefined);
  }
  const atEnd = instant(tutor.scheduled_end);
  assert.equal(learnerCanJoin(tutor, atEnd), false);
  assert.equal(canJoin(tutor, atEnd), false);
  assert.equal(classTarget([school, tutor], 7, "student", start - 5 * min), undefined);
  assert.equal(classTarget([tutor], 7, "teacher", start), undefined);
  assert.equal(classTarget([school], 7, "tutor", start), undefined);
});

test("a legacy agenda confirms open occurrences against actual IDs, not class IDs or a guessed end", async () => {
  const tutor = { ...s, id: 8, offering_id: 4, scheduled_end: null };
  const another = { ...tutor, id: 9 };
  const school = { ...tutor, id: 88, organisation_id: 4 };
  let fetches = 0;
  assert.equal((await confirmedTutorRooms([school, { ...tutor, status: "ended" }], start + min, () => { throw Error("not needed"); })).size, 0);
  assert.equal((await confirmedTutorRooms([tutor], start - 10 * min, () => { throw Error("not needed"); })).size, 0);
  const ids = await confirmedTutorRooms([tutor, another], start + 125 * min, async () => { fetches++; return [school, tutor]; });
  assert.equal(fetches, 1);
  assert.deepEqual([...ids], [8]);
  assert.equal(learnerCanJoin({ ...tutor, room_listed: ids.has(tutor.id) }, start + 125 * min), true);
  assert.equal(learnerCanJoin({ ...another, room_listed: ids.has(another.id) }, start + min), false);
  const calls = [];
  assert.deepEqual([...await confirmedTutorRooms([tutor], start, async id => {
    calls.push(id); return id === 4 ? [tutor] : Array(100).fill(school);
  })], [8]);
  assert.deepEqual(calls, [undefined, 4]);
});

test("attendance and host errors distinguish verified evidence from requests in both languages", () => {
  for (const language of ["en", "ar"]) {
    const L = tutorLocale(language);
    assert.equal(L[attendanceLabelKey("room_connections", "present")], L.present);
    assert.equal(L[attendanceLabelKey("room_connections", "absent")], L.absent);
    assert.equal(L[attendanceLabelKey("participant_connected", "present")], L.present);
    assert.equal(L[attendanceLabelKey("participant_connected", "absent")], L.absent);
    assert.equal(L[attendanceLabelKey("room_join_requests", "present")], L.requested);
    assert.equal(L[attendanceLabelKey("room_join_requests", "absent")], L.notRequested);
    assert.equal(L[attendanceLabelKey(undefined, "present")], L.unknown);
    assert.equal(L[attendanceLabelKey("room_connections", "unknown")], L.unknown);
    assert.equal(L[hostJoinErrorKey(409)], L.ineligible);
    assert.equal(L[hostJoinErrorKey(503)], L.roomUnavailable);
  }
});

test("date paging and displayed times use the same tutor zone across midnight and DST", () => {
  assert.equal(instant("2026-12-10 18:00:00.000000"), start);
  assert.equal(instant("2026-12-10T21:00:00+03:00"), start);
  assert.ok(Number.isNaN(instant("bad")));
  const zone = "America/New_York";
  const before = instant("2026-11-02T04:59:59Z");
  const after = before + 1000;
  assert.equal(dateKey(tutorCivilDate(before, zone)), "2026-11-01");
  assert.equal(dateKey(tutorCivilDate(after, zone)), "2026-11-02");
  const monday = weekOf(tutorCivilDate(after, zone))[0];
  assert.equal(dateKey(shift(monday, -7)), "2026-10-26");
  assert.equal(dateKey(shift(monday, 7)), "2026-11-09");
  assert.equal(tutorLocale("en", zone).time.format(after), "00:00");
  const ar = tutorLocale("ar", "Asia/Riyadh");
  assert.match(ar.timer(75), /١:١٥/);
  assert.equal(ar.absent, "غائب");
});

test("range and attendance fetches are authenticated GETs and reject mismatched or unsupported responses", async t => {
  const hooks = registerHooks({ resolve(specifier, ctx, next) {
    if (specifier === "./config" && ctx.parentURL?.endsWith("/api/client.ts"))
      return { shortCircuit: true, url: 'data:text/javascript,export const getApiBaseUrl=()=>"http://test"' };
    if (specifier === "./client" && ctx.parentURL?.endsWith("/api/tutorSessionHistory.ts"))
      return { shortCircuit: true, url: new URL("./client.ts", ctx.parentURL).href };
    return next(specifier, ctx);
  } });
  t.after(() => hooks.deregister());
  const { setTokenGetter } = await import("../src/api/client.ts");
  const { fetchTutorWindow, fetchTutorSessionHistory } = await import("../src/api/tutorSessionHistory.ts");
  setTokenGetter(() => "local-tutor");
  const calls = [];
  let response = { timezone: "Europe/London", server_now: iso(start), sessions: [s] };
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    calls.push([url, opts.method || "GET", opts.headers.get("authorization")]);
    return Response.json(response);
  });
  assert.deepEqual(await fetchTutorWindow("2026-12-07", "2026-12-14"), response);
  response = { session_id: 8, status: "ended", attendance_known: false,
    attendees: [{ name: "One", status: "present" }, { name: "Two", status: "absent" }, { name: "Three", status: "unknown" }] };
  assert.deepEqual(await fetchTutorSessionHistory(8), response);
  assert.deepEqual(calls, [
    ["http://test/modules/classroom/tutor/calendar?start=2026-12-07&end=2026-12-14", "GET", "Bearer local-tutor"],
    ["http://test/modules/classroom/sessions/8/attendance-history", "GET", "Bearer local-tutor"],
  ]);
  await assert.rejects(() => fetchTutorSessionHistory(9));
  response = { sessions: [s] }; // pre-range endpoint ignores dates, omits terminal rows
  await assert.rejects(() => fetchTutorWindow("2026-12-07", "2026-12-14"));
});
