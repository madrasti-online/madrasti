import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { createInbox } from "../../../packages/shared/src/notificationInbox.ts";
import { resolveMediaUrl } from "../../../packages/shared/src/mediaUrl.ts";

const row = { id: 1, title: "Test", kind: "general", read: false };
const initial = { items: [row], unread_count: 81 };
const read = { items: [{ ...row, read: true }], unread_count: 0 };

test("one bulk write, successful revalidation, and a late poll cannot resurrect unread state", async () => {
  const delayed = Promise.withResolvers();
  const write = Promise.withResolvers();
  let fetches = 0, writes = 0;
  const inbox = createInbox(() => [initial, delayed.promise, read][fetches++], action => {
    assert.deepEqual(action, { kind: "all" });
    writes++;
    return write.promise;
  });
  await inbox.refresh();
  const poll = inbox.refresh();
  const marking = inbox.change({ kind: "all" });
  assert.equal(await inbox.change({ kind: "all" }), false);
  assert.deepEqual(inbox.getSnapshot().page, initial);
  write.resolve();
  await marking;
  delayed.resolve(initial);
  await poll;
  assert.deepEqual(inbox.getSnapshot(), { page: read, busy: false, error: null });
  assert.equal(writes, 1);
});

test("failed bulk action preserves badge and rows; retry revalidates even for an already-read visible page", async () => {
  let ok = false, loads = 0;
  const inbox = createInbox(async () => { if (loads++ > 0) throw Error(); return { items: read.items, unread_count: 51 }; },
    async () => { if (!ok) throw Error(); });
  await inbox.refresh();
  assert.equal(await inbox.change({ kind: "all" }), false);
  assert.equal(inbox.getSnapshot().page.unread_count, 51);
  assert.equal(inbox.getSnapshot().error, "save");
  ok = true;
  assert.equal(await inbox.change({ kind: "all" }), true);
  assert.equal(inbox.getSnapshot().page.unread_count, 0);
  assert.equal(inbox.getSnapshot().error, "load");
});

test("a write completing after switching identity does not reload the new session or trigger row navigation", async () => {
  const write = Promise.withResolvers();
  let loads = 0;
  const inbox = createInbox(async () => { loads++; return initial; }, () => write.promise);
  await inbox.refresh();
  const mark = inbox.change({ kind: "read", id: 1 });
  inbox.cancel();
  write.resolve();
  assert.equal(await mark, false);
  assert.equal(loads, 1);
  assert.equal(await inbox.change({ kind: "all" }), false);
  await inbox.refresh();
  assert.equal(loads, 1);
});

test("the mobile API binds a gesture to its displayed bearer even when the global token rotates", async t => {
  const hooks = registerHooks({ resolve(specifier, ctx, next) {
    if (specifier === "./config" && ctx.parentURL?.endsWith("/api/client.ts"))
      return { shortCircuit: true, url: 'data:text/javascript,export const getApiBaseUrl=()=>"http://test"' };
    if (ctx.parentURL?.endsWith("/api/learning.ts") && (specifier === "./client" || specifier.endsWith("/notificationInbox")))
      return next(specifier + ".ts", ctx);
    return next(specifier, ctx);
  } });
  t.after(() => hooks.deregister());
  const { accountInbox } = await import("../src/api/learning.ts");
  const { setTokenGetter } = await import("../src/api/client.ts");
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    calls.push([new URL(url).pathname, opts.method, opts.headers.get("Authorization")]);
    return Response.json(opts.method === "GET" ? read : { updated: 1 });
  });
  const old = accountInbox("first");
  setTokenGetter(() => "second");
  assert.equal(await old.change({ kind: "all" }), false);
  assert.deepEqual(calls, []);
  // Token changes during the await inside the request, just before fetch sets its headers.
  setTokenGetter(() => { setTokenGetter(() => "second"); return "first"; });
  assert.equal(await old.change({ kind: "all" }), true);
  assert.deepEqual(calls, [["/modules/learning/notifications/read-all", "POST", "Bearer first"]]);
  await accountInbox("second").refresh();
  assert.deepEqual(calls[1], ["/modules/learning/notifications/inbox", "GET", "Bearer second"]);
});

test("relative, legacy marketing, protocol-relative and signed CDN URLs resolve on native and SSR", () => {
  const api = "https://api.madrasti.online/api/v1";
  const path = "/uploads/avatars/3/picture-a.png";
  for (const raw of [path, path.slice(1), "http://www.madrasti.online" + path, "http://api.madrasti.online" + path,
    "http://127.0.0.1:8000" + path]) {
    assert.equal(resolveMediaUrl(raw, api), "https://api.madrasti.online" + path);
  }
  const signed = "//cdn.example.org/profile%20image?v=81&sig=A%2Fb%3D%3D";
  assert.equal(resolveMediaUrl(signed, api), "https:" + signed);
  assert.equal(resolveMediaUrl("https:" + signed, api), "https:" + signed);
  assert.equal(resolveMediaUrl(path, "http://localhost:8001/api/v1"), "http://localhost:8001" + path);
  assert.equal(resolveMediaUrl(null, api), null);
});
