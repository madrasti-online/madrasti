// node --test tests/account-persistence.test.mjs (Node 24)
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { restoreSession } from "../src/auth/restoreSession.ts";
import { accountChanges, accountFields, createDraftStore, selectDraft, tutorChanges, tutorFields } from "../src/lib/profileDraft.ts";
import { documentSlots } from "../src/lib/documentSlots.ts";

test("offline or server failure preserves both credentials without even attempting a refresh", async () => {
  for (const status of [0, 403, 429, 500, 503]) {
    let cleared = 0, renewed = 0;
    await assert.rejects(restoreSession("access", "refresh", {
      me: async () => { throw Object.assign(new Error("unavailable"), { status }); },
      renew: async () => { renewed++; }, rejected: e => e.status === 401, invalidate: async () => { cleared++; },
    }));
    assert.deepEqual([renewed, cleared], [0, 0]);
  }
});

test("expired access rotates once; only a definite rejection invalidates the session", async () => {
  for (const outcome of ["success", "offline-refresh", "invalid-refresh", "offline-after-refresh"]) {
    const calls = [];
    const deps = {
      me: async token => {
        calls.push(`me:${token}`);
        if (token === "old" || outcome === "offline-after-refresh") throw Object.assign(new Error(), { status: token === "old" ? 401 : 0 });
        return { id: 1 };
      },
      rejected: e => e.status === 401,
      renew: async () => {
        calls.push("refresh");
        if (outcome.endsWith("-refresh") && !outcome.startsWith("offline-after")) throw Object.assign(new Error(), { status: outcome.startsWith("invalid") ? 401 : 0 });
        return "new";
      },
      install: async token => { calls.push("persist"); return token; },
      invalidate: async () => { calls.push("clear"); },
    };
    const result = await restoreSession("old", "refresh", deps).catch(() => null);
    assert.equal(calls.includes("clear"), outcome === "invalid-refresh");
    assert.equal(calls.includes("persist"), ["success", "offline-after-refresh"].includes(outcome));
    assert.equal(result?.id, outcome === "success" ? 1 : undefined);
  }
});

test("secure drafts survive remount/restart, edits during save, and partial account/tutor success", async () => {
  const disk = new Map();
  const storage = {
    getItemAsync: async k => disk.get(k), setItemAsync: async (k, v) => { disk.set(k, v); },
    deleteItemAsync: async k => { disk.delete(k); },
  };
  const storeFor = createDraftStore(storage);
  const first = storeFor(17);
  const off = first.subscribe(() => {});
  await first.load();
  first.edit({ full_name: "Account name", phone: "", display_name: "Public name", city: "York", "bank.iban": "123" });
  const sent = selectDraft(first.snapshot().values, accountFields);
  assert.deepEqual(accountChanges(sent), { full_name: "Account name", phone: null });
  first.edit({ full_name: "Newer account edit" });
  first.acknowledge(sent); // tutor PATCH failed, do not acknowledge it
  off();
  await first.flushed();
  const restarted = createDraftStore(storage);
  const self = restarted(17), other = restarted(18);
  self.subscribe(() => {}); other.subscribe(() => {});
  await Promise.all([self.load(), other.load()]);
  assert.deepEqual(other.snapshot().values, {});
  assert.deepEqual(self.snapshot().values, {
    full_name: "Newer account edit", display_name: "Public name", city: "York", "bank.iban": "123",
  });
  assert.deepEqual(tutorChanges(selectDraft(self.snapshot().values, tutorFields), { bank_name: "Unedited" }), {
    display_name: "Public name", city: "York", bank_details: { iban: "123", bank_name: "Unedited" },
  });
  self.acknowledge(self.snapshot().values);
  await self.flushed();
  assert.equal(disk.size, 0);
});

test("local filenames are never submissions, even if a stale device claimed approval", () => {
  const slots = [{ id: "id", name: "Photo ID", required: true }];
  const local = [{ id: "id", name: "Private", file: "picked.pdf", status: "approved" }];
  assert.deepEqual(documentSlots(slots, [], local)[0], {
    ...slots[0], status: "missing", file: null, legacyName: "picked.pdf",
  });
  assert.deepEqual(documentSlots(slots, [{ kind: "id", name: "old.pdf" }, { kind: "id", name: "new.pdf" }], local)[0], {
    ...slots[0], status: "uploaded", file: "new.pdf", legacyName: null,
  });
});

test("HTTP failures retain status and original nested detail for classroom callers", async t => {
  const hooks = registerHooks({ resolve(specifier, ctx, next) {
    if (specifier === "./config" && ctx.parentURL?.endsWith("/api/client.ts"))
      return { shortCircuit: true, url: 'data:text/javascript,export const getApiBaseUrl=()=>"http://test"' };
    return next(specifier, ctx);
  } });
  t.after(() => hooks.deregister());
  const { api, ApiError, userMessageFromError } = await import("../src/api/client.ts");
  const detail = { code: "payment_required", message: "Book a seat", demos_remaining: 2 };
  t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ detail }), { status: 402 }));
  await assert.rejects(api("/modules/classroom/sessions/1/join"), e => {
    assert.ok(e instanceof ApiError); assert.equal(e.status, 402); assert.deepEqual(e.detail, detail);
    assert.equal(userMessageFromError(e, "Error"), detail.message);
    return true;
  });
});
