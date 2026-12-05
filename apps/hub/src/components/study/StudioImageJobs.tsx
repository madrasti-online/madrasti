import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { PageTitle } from "@/components/study/StudioPages";
import { studyApi } from "@/lib/study-api";

/**
 * Batch-01 image queue — educational illustrations via Grok (xAI), not Recraft.
 * Does not substitute Fluent/generic icons for required story/illustration jobs.
 */
export function StudioImageJobs() {
  const [guide, setGuide] = useState(false);
  const [jobs, setJobs] = useState<Record<string, unknown>[]>([]);
  const [status, setStatus] = useState("");
  const [provider, setProvider] = useState("grok");
  const [estimate, setEstimate] = useState<Record<string, unknown> | null>(null);
  const [budgetApproved, setBudgetApproved] = useState(false);
  const [requiredOnly, setRequiredOnly] = useState(false);
  const [limit, setLimit] = useState(5);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const res = await studyApi.library.imageQueue();
      setJobs((res.jobs as Record<string, unknown>[]) || []);
      setStatus(String(res.status || ""));
      setProvider(String(res.provider || "grok"));
      setEstimate((res.estimate as Record<string, unknown>) || null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const runGenerate = async (dryRun: boolean) => {
    setBusy(true);
    try {
      const res = await studyApi.library.generateImageQueue({
        budget_approved: budgetApproved || dryRun,
        limit: Math.max(1, Math.min(50, limit)),
        required_only: requiredOnly,
        dry_run: dryRun,
      });
      if (dryRun) {
        toast.message(`Dry-run: ${String(res.selected)} · ~$${Number(res.estimated_cost_usd || 0).toFixed(2)} · ${String(res.provider)}`);
      } else {
        toast.success(
          `Generated ${String(res.ok)} / ${String(res.selected)} via ${String(res.provider)} · $${Number(res.actual_cost_usd || 0).toFixed(2)}`,
        );
        await load();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageTitle title="طابور صور الدفعة 01" description="رسوم تعليمية عبر Grok (xAI) — بلا أيقونات بديلة للمطلوب">
        <GuideButton onClick={() => setGuide(true)} />
        <Button variant="outline" onClick={() => void load()} disabled={busy}>
          تحديث
        </Button>
      </PageTitle>

      <div className="panel space-y-3 text-sm" dir="rtl">
        <div>
          حالة الحزمة: {status || "—"} · المزود النشط: <span dir="ltr">{provider}</span>
        </div>
        {estimate ? (
          <pre className="overflow-auto rounded-md bg-muted/40 p-2 text-xs" dir="ltr">
            {JSON.stringify(estimate, null, 2)}
          </pre>
        ) : null}
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2">
            <span>اعتماد الميزانية</span>
            <Switch checked={budgetApproved} onCheckedChange={setBudgetApproved} />
          </label>
          <label className="flex items-center gap-2">
            <span>المطلوب فقط</span>
            <Switch checked={requiredOnly} onCheckedChange={setRequiredOnly} />
          </label>
          <label className="flex items-center gap-2">
            <span>حد الدفعة</span>
            <input
              className="w-20 rounded-md border px-2 py-1 text-sm"
              type="number"
              min={1}
              max={50}
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value) || 1)}
              dir="ltr"
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy} onClick={() => void runGenerate(true)}>
            تقدير (dry-run)
          </Button>
          <Button disabled={busy || !budgetApproved} onClick={() => void runGenerate(false)}>
            توليد عبر Grok
          </Button>
        </div>
      </div>

      <div className="space-y-2" dir="rtl">
        {jobs.map((j) => (
          <article key={String(j.id)} className="rounded-xl border p-3 text-sm">
            <div className="font-semibold">
              {String(j.id)} · {String(j.activity_title_ar || "")}
            </div>
            <div className="text-xs text-muted-foreground">
              role={String(j.role)} · {String(j.aspect_ratio)} · required={String(j.required)} · status=
              {String(j.status)} · copyright={String(j.copyright_status)}
              {j.public_url ? (
                <>
                  {" "}
                  ·{" "}
                  <a className="underline" href={String(j.public_url)} target="_blank" rel="noreferrer" dir="ltr">
                    preview
                  </a>
                </>
              ) : null}
            </div>
            <p className="mt-1">{String(j.brief_ar || "")}</p>
          </article>
        ))}
        {!jobs.length ? <p className="text-sm text-muted-foreground">لا طلبات صور.</p> : null}
      </div>

      <GuideDrawer open={guide} onOpenChange={setGuide} title="صور الدفعة 01">
        <ul className="list-disc space-y-2 pr-5 text-sm">
          <li>التوليد الافتراضي عبر Grok / xAI (`grok-imagine-image-2.0`)، وليس Recraft.</li>
          <li>احفظ مفتاح `STUDY_XAI_API_KEY` من إعدادات الذكاء الاصطناعي ثم فعّل التوليد المدفوع.</li>
          <li>لا تستخدم أيقونات عامة بدل الرسوم التعليمية المطلوبة.</li>
          <li>اختبر العرض على الويب والتابلت وتطبيق الجوال الفعلي.</li>
        </ul>
      </GuideDrawer>
    </>
  );
}
