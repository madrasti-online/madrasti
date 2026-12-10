import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { classMetrics, metricColumns } from "../src/lib/tutorClassMetrics.ts";
import { paymentChanges } from "../src/lib/tutorPayments.ts";

test("the two money metrics use the offering's code and confirmed seats remain a count", () => {
  for (const currency of ["eur", "GBP", "sek", "CAD", "USD", "nok"]) {
    const [seat, count, gross] = classMetrics({ currency, price_gbp: 23.45, confirmed: 3, capacity: 100 }, "en-GB");
    assert.deepEqual([seat.currency, seat.value], [currency.toUpperCase(), "23.45"]);
    assert.deepEqual([count.currency, count.value], [undefined, "3/100"]);
    assert.deepEqual([gross.currency, gross.value], [currency.toUpperCase(), "70.35"]);
  }
  const incomplete = classMetrics({ students: 12, currency: "GBP", price_gbp: null }, "ar");
  assert.deepEqual(incomplete.map(m => m.value), ["—", "—", "—"]);
  assert.deepEqual(classMetrics({ price_gbp: 0, currency: "CAD", confirmed: 0 }, "en").map(m => m.value),
    ["0.00", "0", "0.00"]);
  assert.equal(classMetrics({ price_gbp: 42, confirmed: 3 }, "en")[0].value, "—");
});

test("large or localized values and accessibility font sizes reflow without abbreviating", () => {
  const offering = { price_gbp: 98765432.98, currency: "EUR", confirmed: 150, capacity: 200 };
  const gross = classMetrics(offering, "ar")[2].value;
  assert.equal(gross, new Intl.NumberFormat("ar", { minimumFractionDigits: 2 }).format(14814814947));
  assert.equal(metricColumns(324, 1, 5), 3);
  assert.equal(metricColumns(324, 2, 5), 2);
  assert.equal(metricColumns(290, 2, gross.length), 1);
});

test("partial payment patch preserves untouched fields and explicit clears", () => {
  const saved = { account_name: "Tutor", bank_name: "Bank", sort_code: null,
    account_number: "001093", iban: null, paypal_email: "saved@example.org" };
  assert.deepEqual(paymentChanges(saved, {}), {});
  assert.deepEqual(paymentChanges(saved, { account_name: " Tutor ", sort_code: "", paypal_email: " " }),
    { paypal_email: null });
  assert.deepEqual(paymentChanges(saved, { iban: "  GB001  ", tutor_id: "1", amount: "20" }),
    { iban: "GB001" });
});

test("viewing and saving use authenticated self-only GET and PATCH, never a payout POST", async t => {
  const hooks = registerHooks({ resolve(specifier, ctx, next) {
    if (specifier === "./config" && /api\/(client|ops)\.ts$/.test(ctx.parentURL ?? ""))
      return { shortCircuit: true, url: 'data:text/javascript,export const getApiBaseUrl=()=>"http://test"' };
    if (specifier === "./client" && ctx.parentURL?.endsWith("/api/ops.ts"))
      return { shortCircuit: true, url: new URL("./client.ts", ctx.parentURL).href };
    return next(specifier, ctx);
  } });
  t.after(() => hooks.deregister());
  const { setTokenGetter } = await import("../src/api/client.ts");
  const { opsApi } = await import("../src/api/ops.ts");
  setTokenGetter(() => "local-test");
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    calls.push([url, opts.method || "GET", opts.headers.get("authorization"), opts.body]);
    return new Response("{}", { status: 200 });
  });
  await opsApi.tutorPaymentDetails();
  await opsApi.patchTutorPaymentDetails({ paypal_email: null });
  assert.deepEqual(calls, [
    ["http://test/modules/ops/tutor/payment-details", "GET", "Bearer local-test", undefined],
    ["http://test/modules/ops/tutor/payment-details", "PATCH", "Bearer local-test", '{"paypal_email":null}'],
  ]);
});
