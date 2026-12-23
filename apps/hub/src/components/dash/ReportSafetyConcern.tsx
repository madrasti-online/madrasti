import { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

type Cat = { code: string; en: string; ar: string };
type Meta = {
  categories: Cat[];
  emergency: { number: string; label: string };
  school_safeguarding_ready?: boolean;
};

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

export function ReportSafetyConcern({
  simplified = false,
  publicMode = false,
}: {
  simplified?: boolean;
  publicMode?: boolean;
}) {
  const { lang } = useLang();
  const ar = lang === "ar";
  const [meta, setMeta] = useState<Meta | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ ref_code: string; emergency_notice?: string } | null>(null);
  const [form, setForm] = useState({
    category: "child_safety",
    summary: "",
    person_affected: "",
    person_involved: "",
    incident_date: "",
    immediate_danger: false,
    report_to_madrasti: false,
    contact_method: "",
    website: "",
  });

  useEffect(() => {
    void fetch(`${API_BASE}/modules/ops/safeguarding/meta`, { headers: headers() })
      .then(async (r) => (r.ok ? ((await r.json()) as Meta) : null))
      .then((m) => m && setMeta(m))
      .catch(() => undefined);
  }, []);

  const submit = async () => {
    if (!form.summary.trim()) {
      toast.error(tx("Please describe what happened", "يرجى وصف ما حدث"));
      return;
    }
    setBusy(true);
    try {
      const path = publicMode ? "/modules/ops/safeguarding/public-report" : "/modules/ops/safeguarding/report";
      const res = await fetch(`${API_BASE}${path}`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          category: form.category,
          summary: form.summary.trim(),
          person_affected: form.person_affected.trim() || undefined,
          person_involved: form.person_involved.trim() || undefined,
          incident_date: form.incident_date || undefined,
          immediate_danger: form.immediate_danger,
          report_to_madrasti: form.report_to_madrasti,
          contact_method: form.contact_method.trim() || undefined,
          website: form.website,
        }),
      });
      const data = (await res.json()) as { detail?: string; ref_code?: string; emergency_notice?: string };
      if (!res.ok) throw new Error(data.detail || `${tx("Submit failed", "فشل الإرسال")} (${res.status})`);
      setDone({ ref_code: data.ref_code || "", emergency_notice: data.emergency_notice });
      toast.success(tx("Report received", "تم استلام البلاغ"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Submit failed", "فشل الإرسال"));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="space-y-4 rounded-2xl border bg-card p-6">
        <h2 className="text-xl font-bold">{tx("Thank you. Your report was received.", "شكراً لك. تم استلام بلاغك.")}</h2>
        <p className="text-sm">
          {tx("Case reference", "مرجع الحالة")}: <span className="font-mono font-semibold">{done.ref_code}</span>
        </p>
        <p className="text-sm text-muted-foreground">
          {tx("Authorised safeguarding staff will review it. You will not see confidential notes.", "سيراجعه موظفو حماية الطفل المخوّلون. لن ترى الملاحظات السرية.")}
        </p>
        {form.immediate_danger || done.emergency_notice ? (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
            {done.emergency_notice ||
              tx("If someone is in immediate danger, contact emergency services now. This report does not replace that call.", "إذا كان أحد في خطر فوري فاتصل بخدمات الطوارئ الآن. هذا البلاغ لا يغني عن تلك المكالمة.")}
            {meta?.emergency ? (
              <div className="mt-2 font-semibold">
                {meta.emergency.label}: {meta.emergency.number}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <ShieldAlert className="mt-1 h-6 w-6 text-primary" />
        <div>
          <h1 className="text-2xl font-bold">{simplified ? tx("Tell us if you feel unsafe", "أخبرنا إذا شعرت بعدم الأمان") : tx("Report a safety concern", "الإبلاغ عن مخاوف تتعلق بالسلامة")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {simplified
              ? tx("You can tell a trusted adult at school, or send this form. You do not need every detail.", "يمكنك إخبار شخص بالغ موثوق في المدرسة، أو إرسال هذا النموذج. لا تحتاج إلى كل التفاصيل.")
              : tx("Use this form for child safety concerns. Complaints about payments or technical issues belong in support, not here.", "استخدم هذا النموذج لمخاوف سلامة الطفل. الشكاوى عن المدفوعات أو المشكلات التقنية مكانها الدعم، وليس هنا.")}
          </p>
        </div>
      </div>

      {form.immediate_danger ? (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm">
          <p className="font-semibold">{tx("Immediate danger", "خطر فوري")}</p>
          <p className="mt-1">
            {tx("Call emergency services now. In the UK that is 999. Submitting this form is not a replacement.", "اتصل بخدمات الطوارئ الآن. في المملكة المتحدة الرقم هو 999. إرسال هذا النموذج ليس بديلاً عن ذلك.")}
          </p>
          {meta?.emergency ? (
            <p className="mt-2 font-semibold">
              {meta.emergency.label}: {meta.emergency.number}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-3 rounded-2xl border bg-card p-4">
        <label className="block space-y-1 text-sm">
          {tx("What kind of concern?", "ما نوع المخاوف؟")}
          <select
            className="w-full rounded-md border bg-background px-3 py-2"
            value={form.category}
            onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
          >
            {(meta?.categories || [{ code: "child_safety", en: "Child safety concern", ar: "قلق على سلامة الطفل" }]).map((c) => (
              <option key={c.code} value={c.code}>
                {ar ? c.ar : c.en}
              </option>
            ))}
          </select>
        </label>
        {!simplified ? (
          <>
            <label className="block space-y-1 text-sm">
              {tx("Who is affected? (if known)", "من المتأثر؟ (إن عُرف)")}
              <input
                className="w-full rounded-md border bg-background px-3 py-2"
                value={form.person_affected}
                onChange={(e) => setForm((f) => ({ ...f, person_affected: e.target.value }))}
              />
            </label>
            <label className="block space-y-1 text-sm">
              {tx("Who is involved? (if known)", "من المعني؟ (إن عُرف)")}
              <input
                className="w-full rounded-md border bg-background px-3 py-2"
                value={form.person_involved}
                onChange={(e) => setForm((f) => ({ ...f, person_involved: e.target.value }))}
              />
            </label>
            <label className="block space-y-1 text-sm">
              {tx("When did this happen? (if known)", "متى حدث هذا؟ (إن عُرف)")}
              <input
                type="date"
                className="w-full rounded-md border bg-background px-3 py-2"
                value={form.incident_date}
                onChange={(e) => setForm((f) => ({ ...f, incident_date: e.target.value }))}
              />
            </label>
          </>
        ) : null}
        <label className="block space-y-1 text-sm">
          {simplified ? tx("What happened?", "ماذا حدث؟") : tx("Description", "الوصف")}
          <textarea
            className="min-h-[140px] w-full rounded-md border bg-background px-3 py-2"
            value={form.summary}
            onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))}
            placeholder={simplified ? tx("Write in your own words.", "اكتب بكلماتك.") : tx("Record facts only. You can send this even if some details are missing.", "سجّل الوقائع فقط. يمكنك الإرسال حتى إن نقصت بعض التفاصيل.")}
          />
        </label>
        <label className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm">
          <span>{tx("Someone is in immediate danger", "هناك شخص في خطر فوري")}</span>
          <Switch checked={form.immediate_danger} onCheckedChange={(v) => setForm((f) => ({ ...f, immediate_danger: v }))} />
        </label>
        <label className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm">
          <span>{tx("Send this directly to Madrasti (not the school)", "أرسل هذا مباشرة إلى مدرستي (وليس المدرسة)")}</span>
          <Switch checked={form.report_to_madrasti} onCheckedChange={(v) => setForm((f) => ({ ...f, report_to_madrasti: v }))} />
        </label>
        {publicMode || !simplified ? (
          <label className="block space-y-1 text-sm">
            {tx("Safe way to contact you (optional)", "طريقة آمنة للتواصل معك (اختياري)")}
            <input
              className="w-full rounded-md border bg-background px-3 py-2"
              value={form.contact_method}
              onChange={(e) => setForm((f) => ({ ...f, contact_method: e.target.value }))}
              placeholder={tx("Email or phone you are happy for us to use", "بريد إلكتروني أو هاتف توافق على أن نستخدمه")}
            />
          </label>
        ) : null}
        <input className="hidden" tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))} />
        <Button disabled={busy} onClick={() => void submit()}>
          {busy ? tx("Sending…", "جارٍ الإرسال…") : tx("Submit report", "إرسال البلاغ")}
        </Button>
      </div>
    </div>
  );
}
