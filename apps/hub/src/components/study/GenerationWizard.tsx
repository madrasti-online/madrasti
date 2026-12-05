import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AlertCircle, Check, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { studyApi } from "@/lib/study-api";

const STEPS = [
  "اختيار المنهج",
  "إعداد المحتوى",
  "إعداد الصور",
  "الأنشطة والألعاب",
  "المراجعة والتكلفة",
  "التوليد",
  "المعاينة والتحرير",
] as const;

const CONTENT_TYPES = [
  { id: "story", label: "قصة" },
  { id: "grammar", label: "نحو" },
  { id: "morphology", label: "صرف" },
  { id: "vocabulary", label: "مفردات" },
  { id: "lesson", label: "درس تعليمي" },
] as const;

const ACTIVITY_TYPES = [
  { id: "true_false", label: "صح / خطأ" },
  { id: "fill_blanks", label: "أكمل الفراغ" },
  { id: "drag_text", label: "ترتيب الكلمات" },
  { id: "matching", label: "توصيل ومطابقة" },
  { id: "custom", label: "نشاط مخصّص" },
] as const;

const CHARACTER_MODES = [
  { id: "auto", label: "اختيار الشخصيات تلقائياً" },
  { id: "specific", label: "اختيار شخصية محددة" },
  { id: "multi", label: "اختيار عدة شخصيات" },
  { id: "none", label: "بدون شخصيات" },
] as const;

type Curriculum = Record<string, unknown>;

export function GenerationWizard() {
  const [step, setStep] = useState(0);
  const [curriculum, setCurriculum] = useState<Curriculum[]>([]);
  const [selectedId, setSelectedId] = useState<number | "">("");
  const [contentType, setContentType] = useState<(typeof CONTENT_TYPES)[number]["id"]>("story");
  const [pageCount, setPageCount] = useState(3);
  const [difficulty, setDifficulty] = useState("easy");
  const [diacritics, setDiacritics] = useState("partial");
  const [instructions, setInstructions] = useState("");
  const [imagesEnabled, setImagesEnabled] = useState(true);
  const [imageCount, setImageCount] = useState(1);
  const [illustrationStyle, setIllustrationStyle] = useState("قصص أطفال ملونة، أسلوب كتاب مدرسي عربي");
  const [characterConsistency, setCharacterConsistency] = useState(true);
  const [characterMode, setCharacterMode] = useState<(typeof CHARACTER_MODES)[number]["id"]>("auto");
  const [characterOptions, setCharacterOptions] = useState<Record<string, unknown>[]>([]);
  const [selectedCharacterIds, setSelectedCharacterIds] = useState<number[]>([]);
  const [activitiesEnabled, setActivitiesEnabled] = useState(true);
  const [activityType, setActivityType] = useState<(typeof ACTIVITY_TYPES)[number]["id"]>("true_false");
  const [activityCount, setActivityCount] = useState(1);
  const [questionCount, setQuestionCount] = useState(3);
  const [budgetApproved, setBudgetApproved] = useState(false);
  const [estimate, setEstimate] = useState<Record<string, unknown> | null>(null);
  const [prompts, setPrompts] = useState<Record<string, unknown> | null>(null);
  const [status, setStatus] = useState<Record<string, unknown> | null>(null);
  const [job, setJob] = useState<Record<string, unknown> | null>(null);
  const [jobDetail, setJobDetail] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);

  const selected = useMemo(
    () => curriculum.find((c) => Number(c.id) === Number(selectedId)) || null,
    [curriculum, selectedId],
  );

  const wizardCore = useMemo(
    () => ({
      content_type: contentType,
      page_count: pageCount,
      difficulty,
      diacritics,
      instructions,
      images_enabled: imagesEnabled,
      image_count: imagesEnabled ? imageCount : 0,
      illustration_style: illustrationStyle,
      character_consistency: characterConsistency,
      character_mode: characterMode === "specific" || characterMode === "multi" ? "specific" : characterMode,
      character_ids: characterMode === "none" ? [] : selectedCharacterIds,
      activities_enabled: activitiesEnabled,
      activity_type: activityType,
      activity_count: activitiesEnabled ? activityCount : 0,
      question_count: questionCount,
      allow_duplicate: false,
    }),
    [
      contentType,
      pageCount,
      difficulty,
      diacritics,
      instructions,
      imagesEnabled,
      imageCount,
      illustrationStyle,
      characterConsistency,
      characterMode,
      selectedCharacterIds,
      activitiesEnabled,
      activityType,
      activityCount,
      questionCount,
    ],
  );

  const wizardPayload = useMemo(
    () => ({
      ...wizardCore,
      budget_approved: budgetApproved,
      estimated_cost_usd: estimate ? Number(estimate.total_usd || 0) : undefined,
    }),
    [wizardCore, budgetApproved, estimate],
  );

  useEffect(() => {
    void Promise.all([
      studyApi.curriculum.list({ status: "approved" }),
      studyApi.status(),
      studyApi.characters.list("approved").catch(() => []),
    ])
      .then(([c, s, chars]) => {
        setCurriculum(c);
        setStatus(s);
        setCharacterOptions(chars || []);
        if (c[0]?.id) setSelectedId(Number(c[0].id));
      })
      .catch((e) => toast.error(String(e)));
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    const t = window.setTimeout(() => {
      void studyApi.jobs
        .estimate({ curriculum_entry_id: Number(selectedId), payload: wizardCore })
        .then((r) => {
          setEstimate(r.estimate as Record<string, unknown>);
          setPrompts(r.prompts as Record<string, unknown>);
        })
        .catch(() => undefined);
    }, 250);
    return () => window.clearTimeout(t);
  }, [selectedId, wizardCore]);

  useEffect(() => {
    if (!job?.id || step !== 5) return;
    const id = Number(job.id);
    const t = window.setInterval(() => {
      void studyApi.jobs
        .get(id)
        .then((d) => {
          setJobDetail(d);
          setJob(d);
          if (["completed", "failed", "cancelled"].includes(String(d.status))) {
            window.clearInterval(t);
            if (d.status === "completed") {
              toast.success("اكتمل التوليد");
              setStep(6);
            }
            if (d.status === "failed") toast.error(String(d.error_message || "فشل التوليد"));
          }
        })
        .catch(() => undefined);
    }, 2000);
    return () => window.clearInterval(t);
  }, [job?.id, step]);

  const canNext = () => {
    if (step === 0) return Boolean(selectedId);
    if (step === 4) return budgetApproved && Boolean(status?.paid_generation_enabled);
    return true;
  };

  const startGeneration = async () => {
    if (!selectedId) return;
    if (!budgetApproved) {
      toast.error("يلزم اعتماد الميزانية قبل التوليد");
      return;
    }
    setBusy(true);
    try {
      const created = await studyApi.jobs.enqueue({
        kind: "lesson",
        curriculum_entry_id: Number(selectedId),
        payload: wizardPayload,
      });
      setJob(created);
      setJobDetail(created);
      setStep(5);
      toast.success("بدأت مهمة التوليد");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const retryStep = async (stepKey: string) => {
    if (!job?.id) return;
    try {
      const d = await studyApi.jobs.retryStep(Number(job.id), stepKey);
      setJobDetail(d);
      setJob(d);
      setStep(5);
      toast.success(`إعادة تشغيل خطوة ${stepKey}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const lessonId = Number(jobDetail?.lesson_id || job?.lesson_id || 0) || null;

  return (
    <div className="space-y-4" dir="rtl">
      <div className="wizard-steps">
        {STEPS.map((label, i) => (
          <div key={label} className={`wizard-step ${i === step ? "current" : ""} ${i < step ? "done" : ""}`}>
            <span className="step-num">{i < step ? <Check size={14} /> : i + 1}</span>
            <span>{label}</span>
          </div>
        ))}
      </div>

      {step === 0 && (
        <div className="panel space-y-3">
          <h2 className="font-bold">اختيار بند منهج معتمد</h2>
          {!curriculum.length ? (
            <p className="text-sm text-muted-foreground">لا بنود معتمدة. اعتمد بنداً من تخطيط المناهج أولاً.</p>
          ) : (
            <div className="space-y-2">
              {curriculum.map((c) => (
                <label key={String(c.id)} className="flex cursor-pointer gap-3 rounded-xl border p-3">
                  <input
                    type="radio"
                    name="curriculum"
                    checked={Number(selectedId) === Number(c.id)}
                    onChange={() => setSelectedId(Number(c.id))}
                  />
                  <div className="text-sm">
                    <div className="font-semibold">
                      {String(c.lesson_code)} — {String(c.title)}
                    </div>
                    <div className="text-muted-foreground">
                      {String(c.age_band)} · {String(c.category)}
                    </div>
                    {c.objectives ? <p className="mt-1">{String(c.objectives)}</p> : null}
                  </div>
                </label>
              ))}
            </div>
          )}
        </div>
      )}

      {step === 1 && (
        <div className="panel form-grid">
          <label className="field">
            نوع المحتوى
            <select value={contentType} onChange={(e) => setContentType(e.target.value as typeof contentType)}>
              {CONTENT_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            عدد الصفحات
            <input type="number" min={1} max={8} value={pageCount} onChange={(e) => setPageCount(Number(e.target.value))} />
          </label>
          <label className="field">
            مستوى الصعوبة
            <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              <option value="easy">سهل</option>
              <option value="medium">متوسط</option>
              <option value="hard">متقدم</option>
            </select>
          </label>
          <label className="field">
            مستوى التشكيل
            <select value={diacritics} onChange={(e) => setDiacritics(e.target.value)}>
              <option value="none">بدون</option>
              <option value="partial">جزئي</option>
              <option value="full">كامل</option>
            </select>
          </label>
          <label className="field wide">
            تعليمات إضافية للتوليد
            <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="مثلاً: اجعل القصة عن حديقة الحيوان…" />
          </label>
        </div>
      )}

      {step === 2 && (
        <div className="panel space-y-4">
          <div className="flex items-center justify-between gap-3">
            <span>تفعيل رسوم Recraft</span>
            <Switch checked={imagesEnabled} onCheckedChange={setImagesEnabled} />
          </div>
          <div className="form-grid">
            <label className="field">
              عدد الرسوم
              <input
                type="number"
                min={0}
                max={4}
                disabled={!imagesEnabled}
                value={imageCount}
                onChange={(e) => setImageCount(Number(e.target.value))}
              />
            </label>
            <label className="field">
              أسلوب الرسم
              <input disabled={!imagesEnabled} value={illustrationStyle} onChange={(e) => setIllustrationStyle(e.target.value)} />
            </label>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span>اتساق الشخصيات بين الصور</span>
            <Switch checked={characterConsistency} onCheckedChange={setCharacterConsistency} disabled={!imagesEnabled} />
          </div>
          <div className="space-y-2">
            <div className="text-sm font-medium">الشخصيات الثابتة</div>
            <div className="flex flex-wrap gap-2">
              {CHARACTER_MODES.map((m) => (
                <Button
                  key={m.id}
                  size="sm"
                  variant={characterMode === m.id ? "default" : "outline"}
                  onClick={() => setCharacterMode(m.id)}
                >
                  {m.label}
                </Button>
              ))}
            </div>
            {(characterMode === "specific" || characterMode === "multi") && (
              <div className="flex flex-wrap gap-2">
                {characterOptions.map((ch) => {
                  const id = Number(ch.id);
                  const on = selectedCharacterIds.includes(id);
                  return (
                    <Button
                      key={id}
                      size="sm"
                      variant={on ? "default" : "outline"}
                      onClick={() =>
                        setSelectedCharacterIds((prev) => {
                          if (characterMode === "specific") return [id];
                          return on ? prev.filter((x) => x !== id) : [...prev, id];
                        })
                      }
                    >
                      {String(ch.name_ar)}
                    </Button>
                  );
                })}
                {!characterOptions.length ? (
                  <span className="text-xs text-muted-foreground">لا شخصيات معتمدة بعد — راجع «الشخصيات الثابتة».</span>
                ) : null}
              </div>
            )}
          </div>
          <div className="rounded-lg border bg-muted/40 p-3 text-xs">
            <div className="mb-1 font-semibold">معاينة أوامر الصور</div>
            {(prompts?.recraft_image_prompts_preview as string[] | undefined)?.length ? (
              <ul className="list-disc pr-5">
                {(prompts?.recraft_image_prompts_preview as string[]).map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            ) : (
              <span className="text-muted-foreground">لا صور — عطّل أو فعّل الرسوم أعلاه.</span>
            )}
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="panel space-y-4">
          <div className="flex items-center justify-between gap-3">
            <span>تفعيل الأنشطة التفاعلية</span>
            <Switch checked={activitiesEnabled} onCheckedChange={setActivitiesEnabled} />
          </div>
          <div className="form-grid">
            <label className="field">
              نوع النشاط
              <select
                disabled={!activitiesEnabled}
                value={activityType}
                onChange={(e) => setActivityType(e.target.value as typeof activityType)}
              >
                {ACTIVITY_TYPES.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              عدد الأنشطة
              <input
                type="number"
                min={0}
                max={5}
                disabled={!activitiesEnabled}
                value={activityCount}
                onChange={(e) => setActivityCount(Number(e.target.value))}
              />
            </label>
            <label className="field">
              عدد الأسئلة تقريباً
              <input
                type="number"
                min={1}
                max={10}
                disabled={!activitiesEnabled}
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value))}
              />
            </label>
          </div>
          <p className="text-xs text-muted-foreground">
            الأنواع المدعومة تُربط بقوالب الألعاب الجاهزة؛ الأنواع غير المدعومة تُحفظ كمكوّنات مخصصة مبنية على نص الدرس.
          </p>
        </div>
      )}

      {step === 4 && (
        <div className="panel space-y-4">
          <div className="notice">
            <AlertCircle size={18} />
            <span>
              التوليد المدفوع: {status?.paid_generation_enabled ? "مفعّل" : "متوقف"} · الميزانية المتاحة:{" "}
              {String(status?.budget_usd ?? "—")} USD
            </span>
          </div>
          <div className="grid gap-3 md:grid-cols-2 text-sm">
            <div className="rounded-xl border p-3">
              <div className="font-semibold">الإعدادات</div>
              <pre className="mt-2 overflow-auto text-xs whitespace-pre-wrap">{JSON.stringify(wizardPayload, null, 2)}</pre>
            </div>
            <div className="rounded-xl border p-3">
              <div className="font-semibold">التكلفة التقديرية</div>
              <div className="cost-number">${Number(estimate?.total_usd || 0).toFixed(3)}</div>
              <div className="text-xs text-muted-foreground">
                DeepSeek ${Number(estimate?.deepseek_usd || 0).toFixed(3)} · Images ({String(estimate?.image_provider || "grok")}) ${Number(estimate?.image_usd ?? estimate?.recraft_usd ?? 0).toFixed(3)}
              </div>
            </div>
          </div>
          <div className="rounded-xl border p-3 text-xs space-y-2" dir="ltr">
            <div className="font-semibold">DeepSeek plan prompt</div>
            <pre className="whitespace-pre-wrap">{String(prompts?.deepseek_plan_system || "")}</pre>
            <div className="font-semibold">Recraft prompts</div>
            <pre className="whitespace-pre-wrap">{JSON.stringify(prompts?.recraft_image_prompts_preview || [], null, 2)}</pre>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border p-3">
            <div>
              <div className="font-semibold">اعتماد ميزانية هذا التوليد</div>
              <div className="text-xs text-muted-foreground">مطلوب قبل استدعاء DeepSeek/Recraft. درس واحد فقط — لا توليد جماعي.</div>
            </div>
            <Switch checked={budgetApproved} onCheckedChange={setBudgetApproved} />
          </div>
        </div>
      )}

      {step === 5 && (
        <div className="panel space-y-3">
          <h2 className="font-bold">التوليد المباشر</h2>
          {!job ? (
            <Button disabled={busy || !budgetApproved} onClick={() => void startGeneration()}>
              <Sparkles /> بدء التوليد الآن
            </Button>
          ) : (
            <>
              <div className="text-sm">
                مهمة #{String(job.id)} · الحالة: <strong>{String(jobDetail?.status || job.status)}</strong> ·{" "}
                {String(jobDetail?.progress_pct || job.progress_pct || 0)}%
              </div>
              <div className="bar">
                <progress max={100} value={Number(jobDetail?.progress_pct || job.progress_pct || 0)} />
              </div>
              <ul className="space-y-2 text-sm">
                {((jobDetail?.steps as Record<string, unknown>[]) || []).map((s) => (
                  <li key={String(s.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2">
                    <span>
                      {String(s.step_key)} · {String(s.status)} · محاولة {String(s.attempt)}
                    </span>
                    {s.status === "failed" ? (
                      <Button size="sm" variant="outline" onClick={() => void retryStep(String(s.step_key))}>
                        إعادة هذه الخطوة
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
              {jobDetail?.error_message ? <p className="text-sm text-destructive">{String(jobDetail.error_message)}</p> : null}
            </>
          )}
        </div>
      )}

      {step === 6 && (
        <div className="panel space-y-3">
          <h2 className="font-bold">المعاينة والتحرير</h2>
          {lessonId ? (
            <>
              <p className="text-sm text-muted-foreground">تم حفظ الدرس كمسودة للمراجعة البشرية قبل النشر.</p>
              <div className="flex flex-wrap gap-2">
                <Button asChild>
                  <Link to="/study/lesson/$id" params={{ id: String(lessonId) }}>
                    فتح مشغّل التعلم
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link to="/study/creation/lessons">مكتبة الدروس</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link to="/study/creation/editor">المحرر</Link>
                </Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">لا يوجد درس بعد. أكمل خطوة التوليد.</p>
          )}
        </div>
      )}

      <div className="wizard-bottom">
        <Button variant="outline" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>
          <ChevronRight /> السابق
        </Button>
        {step < 4 ? (
          <Button disabled={!canNext()} onClick={() => setStep((s) => Math.min(6, s + 1))}>
            التالي <ChevronLeft />
          </Button>
        ) : null}
        {step === 4 ? (
          <Button disabled={!canNext() || busy} onClick={() => void startGeneration()}>
            <Sparkles /> اعتماد وبدء التوليد
          </Button>
        ) : null}
      </div>
    </div>
  );
}
