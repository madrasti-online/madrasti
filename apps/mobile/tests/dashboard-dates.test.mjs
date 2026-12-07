import assert from "node:assert/strict";
import test from "node:test";
import {
  dayItems,
  dateKey,
  learnerCanJoin,
  sessionTime,
  shift,
  upcomingItems,
  weekOf,
} from "../src/screens/wired/agendaDates.ts";

test("school weekday zero is Monday; dated rooms do not repeat next Monday", () => {
  const monday = new Date(2026, 11, 7, 12, 0);
  const next = shift(monday, 7);
  const rows = {
    classes: [],
    slots: [
      {
        id: 1,
        class_id: 12,
        weekday: 0,
        subject: "Arabic",
        start_time: "12:00",
        end_time: "12:45",
      },
    ],
    sessions: [
      {
        id: 9,
        class_group_id: 12,
        title: "Live Arabic",
        status: "live",
        delivery_mode: "online",
        scheduled_start: monday.toISOString(),
      },
    ],
  };
  assert.deepEqual(
    dayItems(rows, monday).map((r) => r.key),
    ["s9"],
  );
  assert.deepEqual(
    dayItems(rows, next).map((r) => r.key),
    ["t1"],
  );
  assert.deepEqual(dayItems(rows, shift(monday, -1)), []);
  assert.equal(dateKey(weekOf(shift(monday, 6))[0]), dateKey(monday));
});

test("local midnight boundaries and join window", () => {
  const local = new Date(2026, 11, 7, 0, 10);
  const utc = local.toISOString();
  const s = {
    id: 1,
    title: "Lesson",
    status: "scheduled",
    delivery_mode: "online",
    scheduled_start: utc,
  };
  assert.equal(
    sessionTime({ ...s, scheduled_start: utc.replace(/Z$/, "") }),
    local.getTime(),
  );
  assert.equal(
    dayItems({ slots: [], classes: [], sessions: [s] }, local).length,
    1,
  );
  assert.equal(
    dayItems({ slots: [], classes: [], sessions: [s] }, shift(local, -1))
      .length,
    0,
  );
  assert.equal(learnerCanJoin(s, local.getTime() - 60_000), true);
  assert.equal(learnerCanJoin(s, local.getTime() - 60_001), false);
  assert.equal(
    learnerCanJoin({ ...s, status: "cancelled" }, local.getTime()),
    false,
  );
  assert.equal(
    learnerCanJoin({ ...s, delivery_mode: "in_school" }, local.getTime()),
    false,
  );
});

test("regular slots stop outside term and during published breaks", () => {
  const agenda = {classes:[{id:5,start_date:"2026-12-07",end_date:"2026-12-21",breaks:[["2026-12-14","2026-12-15"]]}],
    sessions:[],slots:[{id:1,class_id:5,weekday:0,subject:"Math",start_time:"10:00",end_time:"11:00"}]};
  assert.equal(dayItems(agenda,new Date(2026,11,7)).length,1);
  assert.equal(dayItems(agenda,new Date(2026,11,14)).length,0);
  assert.equal(dayItems(agenda,new Date(2026,11,28)).length,0);
});

test("home still offers an online room that was started the previous evening", () => {
  const before = new Date(2026, 11, 6, 23, 45);
  const now = new Date(2026, 11, 7, 0, 15);
  const agenda = {classes:[], slots:[], sessions:[
    {id: 1, title:"Arabic", status:"live", delivery_mode:"online", started_at:before.toISOString()},
    {id: 2, title:"Finished", status:"ended", delivery_mode:"online", scheduled_start:before.toISOString()}
  ]};
  assert.deepEqual(upcomingItems(agenda, now).map(r => r.key), ["s1"]);
  assert.deepEqual(dayItems(agenda, now), []);
});
