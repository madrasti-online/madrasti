import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { Switch } from "@/components/ui/switch";
import { studyApi } from "@/lib/study-api";
import { mediaUrl } from "@/lib/api";

type LabItem = {
  id: string;
  label: string;
  text_vocalised: string;
  purpose?: string;
  note?: string;
};

type LabCat = {
  id: string;
  title: string;
  items: LabItem[];
  preview_examples?: string[];
};

const CRITERIA_DEFAULT = [
  "صحة مخارج الحروف",
  "صحة الحركات",
  "صحة التشكيل",
  "صحة الشدة والسكون",
  "صحة التنوين",
  "صحة الإعراب",
  "صحة المدود",
  "صحة الوصل والوقف",
  "وضوح الصوت",
  "سرعة القراءة",
  "جودة الصوت الطبيعية",
  "ملاءمة الصوت للأطفال",
];

export function StudioPronunciationLab() {
  const [guide, setGuide] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cats, setCats] = useState<LabCat[]>([]);
  const [criteria, setCriteria] = useState<string[]>(CRITERIA_DEFAULT);
  const [approvalCats, setApprovalCats] = useState<string[]>([]);
  const [catId, setCatId] = useState("A");
  const [itemId, setItemId] = useState("");
  const [text, setText] = useState("");
  const [displayText, setDisplayText] = useState("");
  const [ttsInput, setTtsInput] = useState("");
  const [pronContext, setPronContext] = useState("isolated");
  const [model, setModel] = useState("ResembleAI/chatterbox-multilingual");
  const [exaggeration, setExaggeration] = useState(0.5);
  const [cfg, setCfg] = useState(0.5);
  const [temperature, setTemperature] = useState(0.8);
  const [estimate, setEstimate] = useState<number | null>(null);
  const [clip, setClip] = useState<Record<string, unknown> | null>(null);
  const [compare, setCompare] = useState<Record<string, unknown>[]>([]);
  const [library, setLibrary] = useState<Record<string, unknown>[]>([]);
  const [evalMap, setEvalMap] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");
  const [approvedFor, setApprovedFor] = useState<Record<string, boolean>>({});

  const load = async () => {
    const ds = await studyApi.audioLab.dataset();
    setCats((ds.categories as LabCat[]) || []);
    setCriteria((ds.evaluation_criteria as string[]) || CRITERIA_DEFAULT);
    setApprovalCats((ds.approval_categories as string[]) || []);
    const lib = await studyApi.audioLab.library();
    setLibrary(lib.items || []);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(String(e)));
  }, []);

  useEffect(() => {
    const cat = cats.find((c) => c.id === catId);
    const item = cat?.items.find((i) => i.id === itemId) || cat?.items[0];
    if (item) {
      setItemId(item.id);
      const vocal = String(item.text_vocalised || "");
      const disp = String((item as { display_text?: string }).display_text || vocal);
      const tts = String((item as { tts_input?: string }).tts_input || vocal);
      setText(vocal);
      setDisplayText(disp);
      setTtsInput(tts);
    }
  }, [cats, catId]);

  const currentCat = cats.find((c) => c.id === catId);
  const items = currentCat?.items || [];

  const runEstimate = async () => {
    try {
      const r = await studyApi.audioLab.estimate(text);
      setEstimate(Number(r.estimate_usd || 0));
      toast.message(`تقدير: $${Number(r.estimate_usd || 0).toFixed(6)} · ${r.chars} حرف`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const runGenerate = async () => {
    setBusy(true);
    try {
      const baseBody = {
        text_vocalised: text,
        display_text: displayText || text,
        tts_input: ttsInput || text,
        pronunciation_context: pronContext,
        title_ar: (displayText || text).slice(0, 80),
        category: currentCat?.title || "القراءة",
        purpose: items.find((i) => i.id === itemId)?.purpose || "reading",
        model,
        exaggeration,
        cfg,
        temperature,
      };
      const first = await studyApi.audioLab.generate({
        ...baseBody,
        confirm_spend: false,
      });
      if (first.needs_confirmation) {
        const ok = window.confirm(
          `تقدير التكلفة $${Number(first.estimate_usd || 0).toFixed(6)} — المتابعة؟ لن يُعتمد الصوت تلقائياً.`,
        );
        if (!ok) return;
        const second = await studyApi.audioLab.generate({
          ...baseBody,
          confirm_spend: true,
        });
        const c = (second.clip || null) as Record<string, unknown> | null;
        setClip(c);
        if (c) setCompare((prev) => [{ ...c, model_label: model }, ...prev].slice(0, 4));
        toast.success(second.reused ? "أُعيد استخدام صوت معتمد" : `وُلّد · $${Number(second.actual_cost_usd || 0).toFixed(6)}`);
      } else {
        const c = (first.clip || null) as Record<string, unknown> | null;
        setClip(c);
        toast.success(first.reused ? "أُعيد استخدام صوت معتمد" : "تم");
      }
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const submitEval = async (status: "approved" | "rejected" | "review") => {
    if (!clip?.id) {
      toast.error("لا يوجد صوت للتقييم");
      return;
    }
    setBusy(true);
    try {
      const approved_categories = Object.entries(approvedFor)
        .filter(([, v]) => v)
        .map(([k]) => k);
      const updated = await studyApi.audioLab.evaluate(Number(clip.id), {
        criteria: evalMap,
        reviewer_notes: notes,
        approved_categories,
        status,
      });
      setClip(updated);
      toast.success(status === "approved" ? "اعتُمد للفئات المحددة فقط" : "حُفظ التقييم");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const audioSrc = mediaUrl(String(clip?.public_url || "")) || undefined;

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">مختبر النطق والأصوات</h1>
          <p className="text-sm text-muted-foreground mt-1">
            1 تقدير → 2 توليد → 3 استمع → 4 اعتمد أو صحّح → 5 يظهر في الدرس
          </p>
        </div>
        <GuideButton onClick={() => setGuide(true)} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <div className="panel space-y-3">
          <label className="text-sm block">
            فئة الاختبار
            <select className="mt-1 w-full rounded-md border px-3 py-2" value={catId} onChange={(e) => setCatId(e.target.value)}>
              {cats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id}. {c.title} ({c.items.length})
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm block">
            عيّنة
            <select
              className="mt-1 w-full rounded-md border px-3 py-2"
              value={itemId}
              onChange={(e) => {
                setItemId(e.target.value);
                const it = items.find((i) => i.id === e.target.value);
                if (it) {
                  const vocal = String(it.text_vocalised || "");
                  setText(vocal);
                  setDisplayText(String((it as { display_text?: string }).display_text || vocal));
                  setTtsInput(String((it as { tts_input?: string }).tts_input || vocal));
                }
              }}
            >
              {items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm block">
            النص المعروض للطالب
            <textarea className="mt-1 w-full rounded-md border px-3 py-2 min-h-[72px] text-lg" dir="rtl" value={displayText} onChange={(e) => setDisplayText(e.target.value)} />
          </label>
          <label className="text-sm block">
            النص بالتشكيل الكامل
            <textarea className="mt-1 w-full rounded-md border px-3 py-2 min-h-[72px] text-lg" dir="rtl" value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <label className="text-sm block">
            النص المرسل لتوليد الصوت (TTS)
            <textarea className="mt-1 w-full rounded-md border px-3 py-2 min-h-[72px] text-lg" dir="rtl" value={ttsInput} onChange={(e) => setTtsInput(e.target.value)} />
          </label>
          <label className="text-sm block">
            سياق النطق
            <select className="mt-1 w-full rounded-md border px-3 py-2" value={pronContext} onChange={(e) => setPronContext(e.target.value)}>
              <option value="isolated">منفصل</option>
              <option value="connected">وصل</option>
              <option value="stopping">وقف</option>
            </select>
          </label>
          <label className="text-sm block">
            النموذج
            <input className="mt-1 w-full rounded-md border px-3 py-2" value={model} onChange={(e) => setModel(e.target.value)} />
          </label>
          <div className="grid grid-cols-3 gap-2 text-sm">
            <label>
              exaggeration
              <input type="number" step="0.1" min={0} max={1} className="mt-1 w-full rounded-md border px-2 py-1" value={exaggeration} onChange={(e) => setExaggeration(Number(e.target.value))} />
            </label>
            <label>
              cfg
              <input type="number" step="0.1" min={0} max={1} className="mt-1 w-full rounded-md border px-2 py-1" value={cfg} onChange={(e) => setCfg(Number(e.target.value))} />
            </label>
            <label>
              temperature
              <input type="number" step="0.1" min={0} max={2} className="mt-1 w-full rounded-md border px-2 py-1" value={temperature} onChange={(e) => setTemperature(Number(e.target.value))} />
            </label>
          </div>
          <p className="text-xs text-muted-foreground">سرعة القراءة غير مدعومة كمعامل رسمي في Chatterbox Multilingual.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={busy || !text.trim()} onClick={() => void runEstimate()}>
              تقدير التكلفة {estimate != null ? `($${estimate.toFixed(6)})` : ""}
            </Button>
            <Button disabled={busy || !text.trim()} onClick={() => void runGenerate()}>
              توليد الصوت
            </Button>
          </div>
        </div>

        <div className="panel space-y-3">
          <h2 className="font-bold">تشغيل ومقارنة</h2>
          {audioSrc ? (
            <audio controls src={audioSrc} className="w-full" />
          ) : (
            <p className="text-sm text-muted-foreground">لا يوجد صوت بعد</p>
          )}
          {clip ? (
            <div className="text-xs text-muted-foreground space-y-1">
              <div>الحالة: {String(clip.status)}</div>
              <div>النموذج: {String(clip.model || "")}</div>
              <div>التكلفة: {clip.generation_cost_usd != null ? `$${Number(clip.generation_cost_usd).toFixed(6)}` : "—"}</div>
              <a className="underline" href={audioSrc} download>
                تنزيل الصوت
              </a>
            </div>
          ) : null}
          {compare.length > 1 ? (
            <div className="space-y-2">
              <div className="text-sm font-medium">مقارنة</div>
              {compare.map((c, i) => (
                <div key={String(c.id || i)} className="rounded-lg border p-2">
                  <div className="text-xs mb-1">{String(c.model || c.model_label)}</div>
                  <audio controls src={mediaUrl(String(c.public_url || "")) || undefined} className="w-full" />
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="panel space-y-3">
        <h2 className="font-bold">تقييم بشري (لا اعتماد تلقائي)</h2>
        <div className="grid gap-2 md:grid-cols-2">
          {criteria.map((c) => (
            <label key={c} className="text-sm flex flex-wrap items-center gap-2 justify-between border rounded-md px-2 py-1">
              <span>{c}</span>
              <select
                className="rounded border px-2 py-1 text-xs"
                value={evalMap[c] || ""}
                onChange={(e) => setEvalMap((m) => ({ ...m, [c]: e.target.value }))}
              >
                <option value="">—</option>
                <option value="صحيح">صحيح</option>
                <option value="يحتاج مراجعة">يحتاج مراجعة</option>
                <option value="غير صحيح">غير صحيح</option>
              </select>
            </label>
          ))}
        </div>
        <textarea className="w-full rounded-md border px-3 py-2" rows={2} placeholder="ملاحظات المراجع" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <div className="text-sm font-medium">اعتماد النموذج/العينة لهذه الفئات فقط:</div>
        <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-4">
          {approvalCats.map((c) => (
            <label key={c} className="flex items-center gap-2 text-sm">
              <Switch checked={Boolean(approvedFor[c])} onCheckedChange={(v) => setApprovedFor((m) => ({ ...m, [c]: v }))} />
              {c}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} variant="outline" onClick={() => void submitEval("review")}>
            حفظ للمراجعة
          </Button>
          <Button disabled={busy} onClick={() => void submitEval("approved")}>
            اعتماد للفئات المحددة
          </Button>
          <Button disabled={busy} variant="outline" onClick={() => void submitEval("rejected")}>
            رفض
          </Button>
        </div>
      </div>

      <div className="panel space-y-2">
        <h2 className="font-bold">مكتبة الأصوات التعليمية (أحدث 20)</h2>
        <ul className="space-y-2 text-sm">
          {library.slice(0, 20).map((a) => (
            <li key={String(a.id)} className="rounded-lg border p-2 flex flex-wrap gap-3 items-center justify-between">
              <div>
                <div className="font-medium">{String(a.title_ar)}</div>
                <div className="text-xs text-muted-foreground">
                  {String(a.status)} · {String(a.category)} · {String(a.provider)}
                </div>
              </div>
              <audio controls src={mediaUrl(String(a.public_url || "")) || undefined} className="max-w-[240px]" />
            </li>
          ))}
        </ul>
      </div>

      <GuideDrawer open={guide} onOpenChange={setGuide} title="كيف يعمل الصوت؟">
        <div className="space-y-3 text-sm">
          <p className="font-medium">مسار المدير (توليد واعتماد)</p>
          <ol className="list-decimal pr-5 space-y-1">
            <li>افتح مختبر النطق واختر عيّنة (حرف / كلمة / جملة قصة).</li>
            <li>
              راجع الحقول الثلاثة: النص المعروض للطالب، النص بالتشكيل، ونص TTS (يمكن تصحيحه دون تغيير النص التعليمي).
            </li>
            <li>اضغط «تقدير التكلفة» ثم «توليد الصوت» ووافق على التكلفة.</li>
            <li>استمع من مشغّل «تشغيل ومقارنة». إن كان خاطئاً: عدّل نص TTS وأعد التوليد.</li>
            <li>بعد الاستماع: عبّئ قائمة التقييم ثم «اعتماد» أو «رفض». لا اعتماد تلقائي.</li>
            <li>الصوت المعتمد يدخل مكتبة الأصوات ويمكن ربطه بصفحة/كلمة الدرس.</li>
          </ol>
          <p className="font-medium">مسار الطالب (استمع وسجّل)</p>
          <ol className="list-decimal pr-5 space-y-1">
            <li>زر «الصوت» في الدرس أو «استمع إلى النطق الصحيح» يشغّل الصوت المرجعي المعتمد فقط.</li>
            <li>إن ظهرت «يحتاج وسائط معتمدة» فمعناها: لا يوجد ملف صوت معتمد بعد — لا يوجد شيء للتشغيل.</li>
            <li>«سجّل صوتك» → الميكروفون → «استمع إلى تسجيلك» → قارن → أرسل للمعلم.</li>
            <li>Deepgram يعطي «نسبة تطابق الكلمات» فقط — ليس درجة مخارج أو تشكيل.</li>
          </ol>
          <p>النموذج: DeepInfra Chatterbox Multilingual (`language_code=ar`) ≈ 1$ / مليون حرف.</p>
          <p>اعتماد القصص لا يعتمد تلقائياً الحروف أو الإعراب. ابدأ بعيّنات المختبر قبل توليد أصوات كل الدروس.</p>
        </div>
      </GuideDrawer>
    </div>
  );
}
