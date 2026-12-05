import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { GripVertical, Plus, Trash2, Eye, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { studyApi } from "@/lib/study-api";
import { AssetPicker } from "@/components/study/AssetLibraryPages";

type FlowStep = Record<string, unknown>;

const KIND_LABEL: Record<string, string> = {
  cover: "غلاف",
  page: "صفحة قصة",
  activity: "لعبة / نشاط",
  results: "النتائج",
  explanation: "شرح",
  question: "سؤال",
  assessment: "تقييم",
};

export function StudioLessonFlow({ initialLessonId }: { initialLessonId?: number | null }) {
  const [lessons, setLessons] = useState<Record<string, unknown>[]>([]);
  const [lessonId, setLessonId] = useState<number | "">(initialLessonId || "");
  const [lesson, setLesson] = useState<Record<string, unknown> | null>(null);
  const [flow, setFlow] = useState<FlowStep[]>([]);
  const [pages, setPages] = useState<
    { id: string; text: string; image?: string; image_url?: string; image_alt?: string; audio?: string }[]
  >([]);
  const [activities, setActivities] = useState<Record<string, unknown>[]>([]);
  const [editPageId, setEditPageId] = useState<string | null>(null);
  const [pageDraft, setPageDraft] = useState("");
  const [pageAlt, setPageAlt] = useState("");
  const [pageImage, setPageImage] = useState("");
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [sizeGuide, setSizeGuide] = useState<Record<string, Record<string, unknown>>>({});
  const [newGameTitle, setNewGameTitle] = useState("");
  const [newGameType, setNewGameType] = useState("true_false");
  const [standalone, setStandalone] = useState(false);
  const [insertAt, setInsertAt] = useState<number | null>(null);
  const [objectives, setObjectives] = useState("");

  const loadLesson = async (id: number) => {
    const data = await studyApi.lessons.get(id);
    setLesson(data);
    setFlow(((data.flow as FlowStep[]) || []).map((s) => ({ ...s })));
    const content = ((data.version as Record<string, unknown>)?.content || {}) as {
      pages?: { id: string; text: string; image?: string; image_url?: string; image_alt?: string; audio?: string }[];
    };
    setPages([...(content.pages || [])]);
    setActivities([...((data.activities as Record<string, unknown>[]) || [])]);
    setObjectives(String((data.version as Record<string, unknown>)?.objectives || ""));
  };

  useEffect(() => {
    void studyApi.mediaCompletion
      .imageGuide()
      .then((g) => setSizeGuide(g.roles || {}))
      .catch(() => undefined);
    void studyApi.lessons
      .list()
      .then((rows) => {
        setLessons(rows);
        const fromQuery = initialLessonId || Number(new URLSearchParams(window.location.search).get("lesson") || 0);
        if (fromQuery) {
          setLessonId(fromQuery);
          void loadLesson(fromQuery).catch((e) => toast.error(String(e)));
        } else if (rows[0]) {
          const id = Number(rows[0].id);
          setLessonId(id);
          void loadLesson(id).catch((e) => toast.error(String(e)));
        }
      })
      .catch((e) => toast.error(String(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= flow.length) return;
    setFlow((prev) => {
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  };

  const onDrop = (to: number) => {
    if (dragIdx == null || dragIdx === to) return;
    move(dragIdx, to);
    setDragIdx(null);
  };

  const saveFlow = async (
    pagesOverride?: {
      id: string;
      text: string;
      image?: string;
      image_url?: string;
      image_alt?: string;
      audio?: string;
    }[],
    note = "تحديث تسلسل الدرس الموحد",
  ) => {
    if (!lessonId) return;
    setBusy(true);
    try {
      const pagesToSave = pagesOverride ?? pages;
      const data = await studyApi.lessons.putFlow(Number(lessonId), {
        flow: flow as Record<string, unknown>[],
        pages: pagesToSave,
        change_note: note,
      });
      setLesson(data);
      setFlow(((data.flow as FlowStep[]) || []).map((s) => ({ ...s })));
      const content = ((data.version as Record<string, unknown>)?.content || {}) as {
        pages?: {
          id: string;
          text: string;
          image?: string;
          image_url?: string;
          image_alt?: string;
          audio?: string;
        }[];
      };
      if (content.pages) setPages([...content.pages]);
      toast.success("حُفظ الدرس (النص والصور)");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const addPage = () => {
    const id = `p${Date.now()}`;
    const page = { id, text: "نص الصفحة الجديدة…" };
    setPages((p) => [...p, page]);
    const step = {
      key: `page:${id}`,
      kind: "page",
      page_id: id,
      required: true,
      title: `صفحة القصة ${pages.length + 1}`,
    };
    if (insertAt != null) {
      setFlow((f) => {
        const next = [...f];
        next.splice(insertAt, 0, step);
        return next;
      });
      setInsertAt(null);
    } else {
      const resultsIdx = flow.findIndex((s) => s.kind === "results");
      setFlow((f) => {
        const next = [...f];
        if (resultsIdx >= 0) next.splice(resultsIdx, 0, step);
        else next.push(step);
        return next;
      });
    }
  };

  const addGame = async () => {
    if (!lessonId || !newGameTitle.trim()) {
      toast.error("أدخل عنوان اللعبة");
      return;
    }
    setBusy(true);
    try {
      const act = await studyApi.lessons.addActivity(Number(lessonId), {
        title: newGameTitle.trim(),
        activity_type: newGameType,
        engine: "custom",
        payload: {},
        max_score: 10,
        sequence: activities.length,
        standalone_available: standalone,
        depends_on_lesson: !standalone,
        estimated_minutes: 5,
      });
      setActivities((a) => [...a, act]);
      const step = {
        key: `activity:${act.id}`,
        kind: "activity",
        activity_id: Number(act.id),
        activity_type: newGameType,
        engine: "custom",
        required: true,
        title: String(act.title),
      };
      if (insertAt != null) {
        setFlow((f) => {
          const next = [...f];
          next.splice(insertAt, 0, step);
          return next;
        });
        setInsertAt(null);
      } else {
        const resultsIdx = flow.findIndex((s) => s.kind === "results");
        setFlow((f) => {
          const next = [...f];
          if (resultsIdx >= 0) next.splice(resultsIdx, 0, step);
          else next.push(step);
          return next;
        });
      }
      setNewGameTitle("");
      toast.success("أُضيفت اللعبة وربطت بالدرس");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const removeStep = (idx: number) => {
    const step = flow[idx];
    if (!step) return;
    if (step.kind === "results" || step.kind === "cover") {
      toast.error("لا يمكن حذف الغلاف أو النتائج من التسلسل");
      return;
    }
    if (step.kind === "page" && step.page_id) {
      setPages((p) => p.filter((x) => x.id !== String(step.page_id)));
    }
    setFlow((f) => f.filter((_, i) => i !== idx));
  };

  const savePageText = () => {
    if (!editPageId) return;
    const nextPages = pages.map((x) =>
      x.id === editPageId
        ? {
            ...x,
            text: pageDraft,
            image: pageImage || undefined,
            image_url: pageImage || undefined,
            image_alt: pageAlt || undefined,
          }
        : x,
    );
    setPages(nextPages);
    setEditPageId(null);
    void saveFlow(nextPages, "تحديث نص/صورة الصفحة");
  };

  const uploadPageImage = async (file: File, role: "page" | "cover" = "page") => {
    setBusy(true);
    try {
      const res = await studyApi.media.upload(file, { kind: role === "cover" ? "cover" : "image", role, title: file.name });
      const url = String(res.url || "");
      if (!url) throw new Error("لم يُرجع الرفع رابطاً");
      if (role === "cover" && lessonId) {
        const prevCover = String(lesson?.cover_url || "");
        await studyApi.lessons.patch(Number(lessonId), { cover_url: url });
        // Keep story/shared page images on the same file as the new cover
        const prevBase = prevCover.split("/").pop()?.split("?")[0] || "";
        const pageBases = pages
          .map((p) => String(p.image_url || p.image || "").split("/").pop()?.split("?")[0] || "")
          .filter(Boolean);
        const uniqueBases = new Set(pageBases);
        const monoShared = uniqueBases.size === 1;
        const nextPages = pages.map((x) => {
          const cur = String(x.image_url || x.image || "");
          const base = cur.split("/").pop()?.split("?")[0] || "";
          const matchOld = Boolean(prevBase && base === prevBase);
          const empty = !base;
          if (empty || matchOld || (monoShared && base)) {
            return { ...x, image: url, image_url: url };
          }
          return x;
        });
        const synced = nextPages.some((p, i) => String(p.image_url || p.image || "") !== String(pages[i]?.image_url || pages[i]?.image || ""));
        if (synced) {
          setPages(nextPages);
          await saveFlow(nextPages, "مزامنة صور الصفحات مع الغلاف الجديد");
        }
        await loadLesson(Number(lessonId));
        toast.success(
          synced
            ? `غلاف + صور الصفحات · ${res.bytes_out ? `${res.bytes_in}→${res.bytes_out} بايت` : "محسّن"}`
            : `غلاف محفوظ · ${res.bytes_out ? `${res.bytes_in}→${res.bytes_out} بايت` : "محسّن"}`,
        );
      } else if (editPageId) {
        const nextPages = pages.map((x) =>
          x.id === editPageId
            ? {
                ...x,
                text: pageDraft || x.text,
                image: url,
                image_url: url,
                image_alt: pageAlt || x.image_alt,
              }
            : x,
        );
        setPageImage(url);
        setPages(nextPages);
        await saveFlow(nextPages, "رفع صورة الصفحة");
        toast.success(`صورة الصفحة محفوظة · ${res.width || "?"}×${res.height || "?"}`);
      } else {
        setPageImage(url);
        toast.success("ارفع الصورة بعد فتح تحرير الصفحة");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const toggleActivityStandalone = async (actId: number, value: boolean) => {
    const act = activities.find((a) => Number(a.id) === actId);
    if (!act) return;
    const prevStandalone = Boolean(act.standalone_available);
    const prevDepends = act.depends_on_lesson !== false;
    setActivities((rows) =>
      rows.map((a) =>
        Number(a.id) === actId
          ? { ...a, standalone_available: value, depends_on_lesson: !value }
          : a,
      ),
    );
    try {
      const engine = String(act.engine || "custom") === "h5p" ? "h5p" : "custom";
      const updated = await studyApi.lessons.patchActivity(actId, {
        title: act.title,
        description: act.description,
        activity_type: act.activity_type,
        engine,
        payload: act.payload || {},
        h5p_package_path: act.h5p_package_path,
        max_score: act.max_score || 10,
        sequence: act.sequence || 0,
        standalone_available: value,
        depends_on_lesson: !value,
        estimated_minutes: act.estimated_minutes || 5,
      });
      setActivities((rows) => rows.map((a) => (Number(a.id) === actId ? updated : a)));
      toast.success(value ? "قابل للاستخدام المستقل" : "مرتبط بالدرس");
    } catch (e) {
      setActivities((rows) =>
        rows.map((a) =>
          Number(a.id) === actId
            ? { ...a, standalone_available: prevStandalone, depends_on_lesson: prevDepends }
            : a,
        ),
      );
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="space-y-4" dir="rtl">
      <div className="panel flex flex-wrap items-end gap-3">
        <label className="text-sm grow">
          اختر الدرس
          <select
            className="mt-1 w-full rounded-md border px-3 py-2"
            value={lessonId}
            onChange={(e) => {
              const id = Number(e.target.value);
              setLessonId(id);
              void loadLesson(id).catch((err) => toast.error(String(err)));
            }}
          >
            {lessons.map((l) => (
              <option key={String(l.id)} value={Number(l.id)}>
                {String(l.title)} (#{String(l.id)})
              </option>
            ))}
          </select>
        </label>
        {lessonId ? (
          <>
            <Button variant="outline" asChild>
              <a href={`/study/lesson/${lessonId}?preview=1`}>معاينة الدرس كاملاً</a>
            </Button>
            <Button disabled={busy} onClick={() => void saveFlow()}>
              حفظ التسلسل
            </Button>
          </>
        ) : null}
      </div>

      {lesson ? (
        <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="panel space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold">تسلسل الدرس الموحد</h2>
              <div className="text-xs text-muted-foreground">
                {pages.length} صفحات · {activities.length} ألعاب · اسحب لإعادة الترتيب
              </div>
            </div>
            <ul className="space-y-2">
              {flow.map((step, idx) => (
                <li
                  key={String(step.key || idx)}
                  className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3"
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => onDrop(idx)}
                >
                  <GripVertical className="text-muted-foreground shrink-0" size={18} />
                  <span className="text-xs rounded-md bg-muted px-2 py-1">{idx + 1}</span>
                  <span className="text-xs rounded-md border px-2 py-1">
                    {KIND_LABEL[String(step.kind)] || String(step.kind)}
                  </span>
                  <span className="font-medium grow">{String(step.title || step.key)}</span>
                  {step.kind === "page" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const page = pages.find((p) => p.id === String(step.page_id));
                        setEditPageId(String(step.page_id));
                        setPageDraft(page?.text || "");
                        setPageAlt(page?.image_alt || "");
                        setPageImage(page?.image_url || page?.image || "");
                      }}
                    >
                      <Pencil size={14} className="ms-1" />
                      تحرير الصفحة
                    </Button>
                  ) : null}
                  {step.kind === "activity" ? (
                    <>
                      <Button size="sm" variant="outline" asChild>
                        <Link to="/study/lesson/$id" params={{ id: String(lessonId) }}>
                          <Eye size={14} className="ms-1" />
                          معاينة
                        </Link>
                      </Button>
                      <label className="flex items-center gap-2 text-xs">
                        مستقل
                        <Switch
                          checked={Boolean(
                            activities.find((a) => Number(a.id) === Number(step.activity_id))?.standalone_available,
                          )}
                          onCheckedChange={(v) => void toggleActivityStandalone(Number(step.activity_id), v)}
                        />
                      </label>
                    </>
                  ) : null}
                  <Button size="sm" variant="outline" onClick={() => setInsertAt(idx + 1)}>
                    إدراج هنا
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => move(idx, idx - 1)}>
                    ↑
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => move(idx, idx + 1)}>
                    ↓
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => removeStep(idx)}>
                    <Trash2 size={14} />
                  </Button>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-3">
            <div className="panel space-y-3">
              <h3 className="font-bold">إضافة إلى الدرس</h3>
              {insertAt != null ? (
                <p className="text-xs text-muted-foreground">سيتم الإدراج عند الموضع {insertAt + 1}</p>
              ) : null}
              <Button variant="outline" onClick={addPage}>
                <Plus size={14} className="ms-1" />
                إضافة صفحة قصة
              </Button>
              <label className="text-sm block">
                عنوان اللعبة
                <input
                  className="mt-1 w-full rounded-md border px-3 py-2"
                  value={newGameTitle}
                  onChange={(e) => setNewGameTitle(e.target.value)}
                />
              </label>
              <label className="text-sm block">
                نوع اللعبة
                <select
                  className="mt-1 w-full rounded-md border px-3 py-2"
                  value={newGameType}
                  onChange={(e) => setNewGameType(e.target.value)}
                >
                  <option value="true_false">صح / خطأ</option>
                  <option value="multiple_choice">اختيار من متعدد</option>
                  <option value="fill_blanks">أكمل الفراغ</option>
                  <option value="image_match">توصيل كلمة بصورة</option>
                  <option value="matching">توصيل كلمات</option>
                  <option value="memory">ذاكرة</option>
                  <option value="letter_order">ترتيب الحروف</option>
                  <option value="sentence_order">ترتيب الجملة</option>
                  <option value="story_sequence">ترتيب القصة</option>
                  <option value="classify">تصنيف / سحب</option>
                  <option value="parsing">إعراب تفاعلي</option>
                  <option value="conjugation">تصريف أفعال</option>
                  <option value="hotspot">اكتشف الصورة</option>
                  <option value="flashcard">بطاقات تعليمية</option>
                  <option value="tracing">تتبع حروف</option>
                  <option value="dialogue">محادثة</option>
                  <option value="assessment">اختبار نهائي</option>
                  <option value="dictation">إملاء (يحتاج صوت)</option>
                  <option value="read_record">اقرأ وسجّل صوتك</option>
                  <option value="pronunciation">نطق (قديم — استخدم اقرأ وسجّل)</option>
                  <option value="interactive_video">فيديو تفاعلي</option>
                  <option value="custom">مخصص</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm">
                قابل للاستخدام المستقل
                <Switch checked={standalone} onCheckedChange={setStandalone} />
              </label>
              <Button disabled={busy} onClick={() => void addGame()}>
                <Plus size={14} className="ms-1" />
                إضافة لعبة مرتبطة
              </Button>
            </div>

            {editPageId ? (
              <div className="panel space-y-2">
                <h3 className="font-bold">تحرير الصفحة (النص والصورة)</h3>
                <textarea
                  className="w-full rounded-md border px-3 py-2 min-h-[140px]"
                  value={pageDraft}
                  onChange={(e) => setPageDraft(e.target.value)}
                  dir="rtl"
                />
                <label className="text-sm block">
                  نص بديل للصورة
                  <input
                    className="mt-1 w-full rounded-md border px-3 py-2"
                    value={pageAlt}
                    onChange={(e) => setPageAlt(e.target.value)}
                  />
                </label>
                {pageImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={pageImage} alt={pageAlt || ""} className="max-h-40 w-full rounded-xl object-cover" />
                ) : (
                  <div className="text-xs text-muted-foreground">لا توجد صورة لهذه الصفحة بعد</div>
                )}
                <div className="text-xs text-muted-foreground">
                  الحجم الموصى به للصفحة:{" "}
                  {sizeGuide.page
                    ? `${String(sizeGuide.page.max_width)}×${String(sizeGuide.page.max_height)}`
                    : "1024×1024"}{" "}
                  — يُضغط الرفع تلقائياً إلى WebP
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm">
                  رفع صورة الصفحة
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void uploadPageImage(f, "page");
                      e.target.value = "";
                    }}
                  />
                </label>
                <div className="text-sm font-medium">أو اختيار من المكتبة</div>
                <AssetPicker
                  onPick={(a) => {
                    const url = String(a.public_url || "");
                    if (!url || !editPageId) return;
                    const nextPages = pages.map((x) =>
                      x.id === editPageId
                        ? {
                            ...x,
                            text: pageDraft || x.text,
                            image: url,
                            image_url: url,
                            image_alt: pageAlt || x.image_alt || String(a.name_ar || ""),
                          }
                        : x,
                    );
                    setPageImage(url);
                    setPages(nextPages);
                    void saveFlow(nextPages, `اختيار صورة من المكتبة: ${String(a.name_ar || "")}`);
                  }}
                />
                <div className="flex gap-2">
                  <Button disabled={busy} onClick={savePageText}>
                    حفظ النص والصورة
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      if (!editPageId) return;
                      const nextPages = pages.map((x) =>
                        x.id === editPageId
                          ? { ...x, text: pageDraft, image: undefined, image_url: undefined, image_alt: pageAlt || undefined }
                          : x,
                      );
                      setPageImage("");
                      setPages(nextPages);
                      void saveFlow(nextPages, "إزالة صورة الصفحة");
                    }}
                  >
                    إزالة الصورة
                  </Button>
                  <Button variant="outline" onClick={() => setEditPageId(null)}>
                    إلغاء
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="panel text-sm space-y-2">
              <div className="font-bold">{String(lesson.title)}</div>
              <div className="text-muted-foreground">
                {String(lesson.category)} · {String(lesson.age_band)} · {String(lesson.status)}
              </div>
              <label className="block text-sm">
                الأهداف التعليمية
                <span className="text-xs text-muted-foreground"> (مطلوبة قبل الاعتماد/النشر)</span>
                <textarea
                  className="mt-1 w-full rounded-md border px-3 py-2 min-h-[88px]"
                  dir="rtl"
                  value={objectives}
                  onChange={(e) => setObjectives(e.target.value)}
                  placeholder="مثال: أن يقرأ الطالب القصة ويفهم أحداثها…"
                />
              </label>
              <Button
                size="sm"
                disabled={busy || !objectives.trim()}
                onClick={() => {
                  if (!lessonId) return;
                  setBusy(true);
                  void studyApi.lessons
                    .patch(Number(lessonId), { objectives: objectives.trim() })
                    .then(() => {
                      toast.success("حُفظت الأهداف التعليمية");
                      return loadLesson(Number(lessonId));
                    })
                    .catch((e) => toast.error(e instanceof Error ? e.message : String(e)))
                    .finally(() => setBusy(false));
                }}
              >
                حفظ الأهداف
              </Button>
              {!objectives.trim() ? (
                <div className="text-xs text-amber-700">لا يمكن الاعتماد/النشر بدون أهداف تعليمية.</div>
              ) : null}
              {lesson.cover_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={String(lesson.cover_url)} alt="" className="mt-2 max-h-40 w-full rounded-xl object-cover" />
              ) : (
                <div className="text-xs text-amber-700">الغلاف ناقص</div>
              )}
              <div className="text-xs text-muted-foreground">
                غلاف موصى به:{" "}
                {sizeGuide.cover
                  ? `${String(sizeGuide.cover.max_width)}×${String(sizeGuide.cover.max_height)}`
                  : "1280×720"}
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm">
                رفع / استبدال الغلاف
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void uploadPageImage(f, "cover");
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
