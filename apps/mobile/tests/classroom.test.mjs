import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { Buffer } from "node:buffer";
import { setDrawingAccess } from "../src/components/live/drawingAccess.ts";
import { lazyMediaRoom } from "../src/components/live/mediaBootstrap.ts";
import { schoolAudience } from "../src/components/live/schoolAudience.ts";
import {
  classTarget,
  canJoin,
  isVisible,
  parseWhen,
} from "../src/components/live/sessionTiming.ts";
import {
  boardSnapshots,
  packets,
  receiver,
  teacher,
  mayDraw,
  TOPIC,
  updateBoard,
  validMark,
} from "../src/components/live/classroomProtocol.ts";

const encode = (value) => new TextEncoder().encode(JSON.stringify(value));
const ink = {
  id: "p1",
  by: "student-a",
  pg: "",
  t: "pen",
  p: [10, 10, 20, 20],
  s: 6,
  c: "#ff0000",
};
const add = (el) => ({ type: "wb-add", el, board: "main" });

test("school start cannot silently widen to the whole school", () => {
  const classes = [{ id: 8 }, { id: 9 }];
  assert.equal(schoolAudience([], null), null);
  assert.equal(schoolAudience(classes, null), null);
  assert.equal(schoolAudience(classes.slice(0, 1), null), 8);
  assert.equal(schoolAudience(classes, 9), 9);
  assert.equal(schoolAudience(classes, "school", 40), null);
  assert.equal(schoolAudience(classes, "school", 9), 9);
  assert.equal(schoolAudience(classes, "school"), "school");
});

test("native registration is lazy, guarded, retriable and precedes every room import", () => {
  const calls = [];
  let hasModule = false,
    reject = true;
  const load = lazyMediaRoom(
    () => hasModule,
    () => {
      calls.push("register");
      if (reject) throw Error("missing SDK");
    },
    () => {
      calls.push("room");
      return "loaded";
    },
  );
  assert.deepEqual(calls, []);
  assert.equal(load(), null);
  assert.deepEqual(calls, []);
  hasModule = true;
  assert.throws(load, /missing SDK/);
  reject = false;
  assert.equal(load(), "loaded");
  assert.equal(load(), "loaded");
  assert.deepEqual(calls, ["register", "register", "room", "room"]);
});

test("class deep links obey the server's UTC join window and avoid ID-space collisions", () => {
  const start = "2026-12-07T08:30:00.123456";
  const now = Date.parse("2026-12-07T08:29:00.123Z");
  assert.equal(parseWhen(start), now + 60000);
  const school = {
    id: 32,
    class_group_id: 7,
    status: "scheduled",
    scheduled_start: start,
  };
  assert.ok(isVisible(school, now - 1));
  assert.ok(!canJoin(school, now - 1));
  assert.ok(canJoin(school, now));
  assert.ok(!isVisible({ ...school, delivery_mode: "in_school" }, now));
  assert.equal(classTarget([school], 7, "student", now - 1), undefined);
  assert.equal(classTarget([school], 7, "teacher", now - 1), school);
  assert.equal(classTarget([school], 7, "student", now), school);
  assert.equal(
    classTarget(
      [school, { id: 20, offering_id: 7, status: "live" }],
      7,
      "student",
      now,
    ),
    undefined,
  );
  assert.equal(
    classTarget([{ ...school, status: "cancelled" }], 7, "teacher", now),
    undefined,
  );
});

test("drawing access sends a scoped LiveKit room grant and only changes the drawing attribute", async () => {
  const seen = [];
  const server = createServer(async (req, res) => {
    const body = [];
    for await (const chunk of req) body.push(chunk);
    seen.push([
      req.url,
      req.headers.authorization,
      JSON.parse(Buffer.concat(body)),
    ]);
    res.writeHead(seen.length === 1 ? 200 : 403).end("{}");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const credentials = {
      token: "scoped-token",
      url: `ws://127.0.0.1:${server.address().port}/rtc-proxy?ignored=true`,
    };
    await setDrawingAccess(credentials, "room-a", "guest", true);
    assert.deepEqual(seen[0], [
      "/rtc-proxy/twirp/livekit.RoomService/UpdateParticipant",
      "Bearer scoped-token",
      { room: "room-a", identity: "guest", attributes: { drawing: "true" } },
    ]);
    await assert.rejects(
      setDrawingAccess(credentials, "room-a", "guest", false),
      /permission/,
    );
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("late join snapshots split image-heavy boards without dropping marks", () => {
  const image = (i) => ({
    ...ink,
    id: `img-${i}`,
    t: "image",
    src: `data:image/jpeg;base64,${"a".repeat(150000)}`,
  });
  const els = [image(1), image(2), image(3)];
  const frames = [...boardSnapshots(els, "grid")];
  assert.equal(frames.length, 3);
  assert.deepEqual(
    frames.flatMap((frame) => frame.els),
    els,
  );
});

test("native packets use the browser hand/whiteboard envelope and reliable-packet size budget", () => {
  const message = {
    type: "wb-sync",
    board: "main",
    els: [{ text: "العربية ✍️".repeat(2200) }],
  };
  const outgoing = [...packets(message, "s1")];
  assert.ok(outgoing.length > 1);
  const parts = outgoing.map((bytes) => {
    assert.ok(bytes.byteLength < 15000);
    return JSON.parse(new TextDecoder().decode(bytes));
  });
  assert.ok(
    parts.every((p, i) => p.id === "s1" && p.i === i && p.n === parts.length),
  );
  assert.deepEqual(JSON.parse(parts.map((p) => p.d).join("")), message);
  const read = receiver();
  for (const p of outgoing.slice(1).reverse())
    assert.equal(read(p, "teacher", TOPIC), undefined);
  assert.deepEqual(read(outgoing[0], "teacher", TOPIC), message);
});

test("receives web-generated chunks without mixing identities, topics or broken messages", () => {
  const read = receiver();
  const part = (i, d) => encode({ id: "web-uuid", i, n: 2, d });
  const a = part(0, '{"type":"hand",'),
    b = part(1, '"raised":true}');
  assert.equal(read(a, "one", "other"), undefined);
  assert.equal(read(b, "one", "cls"), undefined);
  assert.equal(read(a, "two", "cls"), undefined);
  assert.equal(
    read(encode({ id: "x", i: 9, n: 2, d: "" }), "one", "cls"),
    undefined,
  );
  assert.deepEqual(read(a, "one", "cls"), { type: "hand", raised: true });
  assert.deepEqual(read(b, "two", "cls"), { type: "hand", raised: true });
});

test("teacher policy uses participant metadata and explicit denial wins over room defaults", () => {
  assert.equal(teacher("teacher-fake"), false);
  assert.ok(mayDraw('{"role":"admin"}', "false"));
  assert.ok(!mayDraw('{"role":"student"}', "false", '{"allowDraw":true}'));
  assert.ok(mayDraw('{"role":"student"}', undefined, '{"allowDraw":true}'));
  assert.ok(!mayDraw("bad", undefined, "bad"));
});

test("board: add, deduplicate, targeted late-join sync, scoped erase and page clear", () => {
  const first = updateBoard([], add(ink), ink.by, false, true);
  assert.deepEqual(first, [ink]);
  assert.deepEqual(updateBoard(first, add(ink), ink.by, false, true), first);
  assert.deepEqual(
    updateBoard(first, add({ ...ink, by: "other" }), "other", false, true),
    first,
  );
  assert.deepEqual(updateBoard([], add(ink), ink.by, false, false), []);
  const second = { ...ink, id: "p2", pg: "book#3", by: "host" };
  const restored = updateBoard(
    [],
    { type: "wb-sync", board: "main", els: [ink, second] },
    "host",
    true,
    true,
  );
  assert.deepEqual(restored, [ink, second]);
  assert.deepEqual(
    updateBoard(restored, { type: "wb-clear", pg: "" }, "other", false, true),
    restored,
  );
  assert.deepEqual(
    updateBoard(
      restored,
      { type: "wb-del", ids: ["p1", "p2"] },
      ink.by,
      false,
      true,
    ),
    [second],
  );
  assert.deepEqual(
    updateBoard(
      restored,
      { type: "wb-clear", pg: "book#3" },
      "host",
      true,
      true,
    ),
    [ink],
  );
  assert.deepEqual(
    updateBoard(
      restored,
      { type: "wb-clear", board: "group1" },
      "host",
      true,
      true,
    ),
    restored,
  );
});

test("board validates data before rendering and supports browser image records", () => {
  assert.ok(!validMark({ ...ink, p: [NaN, 10] }));
  assert.ok(!validMark({ ...ink, t: "arrow", p: [1, 2] }));
  const img = {
    ...ink,
    t: "image",
    p: undefined,
    x: 0,
    y: 0,
    w: 360,
    h: 200,
    s: 0,
    c: "",
    src: "data:image/jpeg;base64,YQ==",
  };
  assert.ok(validMark(img));
  assert.ok(!validMark({ ...img, src: "https://example.invalid/image" }));
});
