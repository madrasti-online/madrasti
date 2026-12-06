import { useEffect, useMemo, useState } from "react";
import { Eye, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { PageTitle } from "@/components/study/StudioPages";
import { studyApi } from "@/lib/study-api";
import { lessonCoverUrl } from "@/lib/category-covers";

const FILTERS = [
  { key: "q", label: "بحث" },
  { key: "category_id", label: "القسم" },
  { key: "level_id", label: "المستوى" },
  { key: "unit", label: "الوحدة" },
  { key: "topic", label: "الموضوع" },
  { key: "primary_skill", label: "المهارة الأساسية" },
  { key: "secondary_skill", label: "مهارة ثانوية" },
  { key: "objective", label: "هدف تعلّمي" },
  { key: "difficulty", label: "الصعوبة" },
  { key: "content_type", label: "نوع المحتوى" },
  { key: "interaction_type", label: "نوع التفاعل" },
  { key: "curriculum_ref", label: "مرجع المنهج" },
  { key: "duration_max", label: "أقصى مدة (د)" },
  { key: "audio_availability", label: "توفر الصوت" },
  { key: "age_min", label: "العمر من" },
  { key: "age_max", label: "العمر إلى" },
] as const;

type Filters = Record<string, string>;

const STATUS_LABEL: Record<string, string> = {
  draft: "مسودة",
  review: "مراجعة",
  approved: "معتمد",
  published: "منشور",
  archived: "مؤرشف",
};

export function StudioArabicLibrary() {
  const [guide, setGuide] = useState(false);
  const [filters, setFilters] = useState<Filters>({});
  const [items, setItems] = useState<Record<string, unknown>[]>([]);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [importReport, setImportReport] = useState<Record<string, unknown> | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");

  const activeCount = useMemo(
    () => Object.values(filters).filter((v) => String(v || "").trim()).length,
    [filters],
  );

  const statusCounts = useMemo(() => {
    const c = { draft: 0, review: 0, published: 0, all: items.length };
    for (const l of items) {
      const st = String(l.status || "draft");
      if (st === "draft" || st === "review" || st === "published") c[st] += 1;
    }
    return c;
  }, [items]);

  const visibleItems = useMemo(
    () =>
      statusFilter
        ? items.filter((l) => String(l.status || "draft") === statusFilter)
        : items,
    [items, statusFilter],
  );

  const visibleIds = useMemo(
    () => visibleItems.map((l) => Number(l.id)).filter(Boolean),
    [visibleItems],
  );
  const draftIds = useMemo(
    () =>
      visibleItems
        .filter((l) => String(l.status || "") === "draft")
        .map((l) => Number(l.id))
        .filter(Boolean),
    [visibleItems],
  );
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
  const allDraftsSelected =
    draftIds.length > 0 && draftIds.every((id) => selectedIds.includes(id));
  const selectedDraftCount = useMemo(
    () => draftIds.filter((id) => selectedIds.includes(id)).length,
    [draftIds, selectedIds],
  );

  const load = async () => {
    setBusy(true);
    try {
      const sp: Record<string, string> = { limit: "500", offset: "0" };
      for (const [k, v] of Object.entries(filters)) {
        if (String(v || "").trim()) sp[k] = String(v).trim();
      }
      const res = await studyApi.library.inventory(sp);
      setItems((res.items as Record<string, unknown>[]) || []);
      setTotal(Number(res.total || 0));
      setSelectedIds([]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runImport = async (dryRun: boolean) => {
    setBusy(true);
    try {
      const res = await studyApi.library.importBatch({ batch: 1, dry_run: dryRun });
      setImportReport(res);
      toast.success(dryRun ? "اكتمل dry-run" : "تم استيراد الدفعة 01 كمسودات");
      if (!dryRun) await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const toggleSelect = (id: number, on: boolean) => {
    setSelectedIds((prev) => (on ? Array.from(new Set([...prev, id])) : prev.filter((x) => x !== id)));
  };

  const toggleSelectAll = (on: boolean) => {
    setSelectedIds(on ? [...visibleIds] : []);
  };

  const toggleSelectAllDrafts = (on: boolean) => {
    if (!on) {
      setSelectedIds((prev) => prev.filter((id) => !draftIds.includes(id)));
      return;
    }
    setSelectedIds((prev) => Array.from(new Set([...prev, ...draftIds])));
  };

  const bulkSendReview = async () => {
    const drafts = visibleItems.filter(
      (l) => selectedIds.includes(Number(l.id)) && String(l.status || "") === "draft",
    );
    if (!drafts.length) {
      toast.message("لا مسودات محددة لإرسالها للمراجعة");
      return;
    }
    setBulkBusy(true);
    try {
      for (const l of drafts) {
        await studyApi.lessons.setStatus(Number(l.id), "review");
      }
      toast.success(`أُرسل ${drafts.length} عنصر للمراجعة`);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      await load();
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <>
      <PageTitle title="المكتبة العربية المركزية" description="مسودات ومراجعة ونشر — بدون نشر تلقائي">
        <GuideButton onClick={() => setGuide(true)} />
        <Button variant="outline" disabled={busy} onClick={() => void runImport(true)}>
          Dry-run دفعة 01
        </Button>
        <Button disabled={busy} onClick={() => void runImport(false)}>
          استيراد المسودات
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => void load()}>
          تحديث
        </Button>
      </PageTitle>

      <div className="panel space-y-3" dir="rtl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">فلاتر المكتبة ({activeCount} نشط)</h2>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setFilters({});
              void load();
            }}
          >
            إعادة ضبط
          </Button>
        </div>
        <div className="grid gap-2 md:grid-cols-3 lg:grid-cols-4">
          {FILTERS.map((f) => (
            <label key={f.key} className="text-xs space-y-1">
              <span>{f.label}</span>
              <input
                className="w-full rounded-md border px-2 py-1.5 text-sm"
                value={filters[f.key] || ""}
                onChange={(e) => setFilters((m) => ({ ...m, [f.key]: e.target.value }))}
                placeholder={f.label}
              />
            </label>
          ))}
        </div>
        <Button size="sm" disabled={busy} onClick={() => void load()}>
          تطبيق الفلاتر · النتائج: {total}
        </Button>
      </div>

      {importReport ? (
        <pre className="panel overflow-auto text-xs" dir="ltr">
          {JSON.stringify(importReport, null, 2)}
        </pre>
      ) : null}

      <div className="library-bulkbar sticky top-2 z-10" dir="rtl">
        <div className="library-bulkbar-row">
          <span className="library-bulkbar-label">اختيار</span>
          <label className="flex items-center gap-2 text-sm font-semibold">
            تحديد الكل ({visibleIds.length})
            <Switch checked={allSelected} onCheckedChange={(v) => toggleSelectAll(v)} />
          </label>
          <label className="flex items-center gap-2 text-sm font-semibold">
            المسودات فقط ({draftIds.length})
            <Switch checked={allDraftsSelected} onCheckedChange={(v) => toggleSelectAllDrafts(v)} />
          </label>
          <span className="library-bulkbar-count">
            محدد: {selectedIds.length} · مسودات: {selectedDraftCount} · إجمالي: {total}
          </span>
        </div>
        <div className="library-bulkbar-row">
          <span className="library-bulkbar-label">إجراءات</span>
          <div className="library-bulkbar-actions">
            <Button
              size="sm"
              variant="outline"
              className="library-bulk-btn is-review-action"
              disabled={bulkBusy || selectedDraftCount === 0}
              onClick={() => void bulkSendReview()}
            >
              {bulkBusy ? "جاري الإرسال…" : `إرسال للمراجعة (${selectedDraftCount})`}
            </Button>
          </div>
        </div>
        <div className="library-bulkbar-row">
          <span className="library-bulkbar-label">فلتر الحالة</span>
          <div className="library-legend" role="group" aria-label="فلتر الحالة">
            <button
              type="button"
              className={`library-legend-item is-all ${statusFilter === "" ? "is-active" : ""}`}
              onClick={() => {
                setStatusFilter("");
                setSelectedIds([]);
              }}
            >
              عرض الكل ({statusCounts.all})
            </button>
            <button
              type="button"
              className={`library-legend-item is-draft ${statusFilter === "draft" ? "is-active" : ""}`}
              onClick={() => {
                setStatusFilter("draft");
                setSelectedIds([]);
              }}
            >
              <i /> مسودة ({statusCounts.draft})
            </button>
            <button
              type="button"
              className={`library-legend-item is-review ${statusFilter === "review" ? "is-active" : ""}`}
              onClick={() => {
                setStatusFilter("review");
                setSelectedIds([]);
              }}
            >
              <i className="lg-review" /> قيد المراجعة ({statusCounts.review})
            </button>
            <button
              type="button"
              className={`library-legend-item is-published ${statusFilter === "published" ? "is-active" : ""}`}
              onClick={() => {
                setStatusFilter("published");
                setSelectedIds([]);
              }}
            >
              <i className="lg-published" /> منشور أونلاين ({statusCounts.published})
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-2" dir="rtl">
        {!visibleItems.length ? (
          <p className="text-sm text-muted-foreground">لا نتائج — شغّل الاستيراد أو عدّل الفلاتر.</p>
        ) : null}
        {visibleItems.map((l) => {
          const meta = (l.library_meta || {}) as Record<string, unknown>;
          const id = Number(l.id);
          const st = String(l.status || "draft");
          const selected = selectedIds.includes(id);
          const statusClass =
            st === "review" ? "is-review" : st === "published" ? "is-published" : "";
          const cover = lessonCoverUrl({
            cover_url: l.cover_url,
            category: meta.category_label_ar || l.category,
          });
          return (
            <article
              key={String(l.id)}
              className={`ar-lib-card ar-lib-row rounded-xl border p-3 ${statusClass} ${selected ? "is-selected" : ""}`.trim()}
            >
              <div className="flex flex-wrap items-start gap-3">
                <label
                  className="ar-lib-select shrink-0 flex flex-col items-center gap-1 rounded-lg border bg-muted/40 px-2 py-2 cursor-pointer"
                  title="اختيار للعمليات الجماعية"
                >
                  <span className="text-[10px] font-bold text-muted-foreground">اختيار</span>
                  <Switch checked={selected} onCheckedChange={(v) => toggleSelect(id, v)} />
                </label>
                <img
                  src={cover}
                  alt=""
                  className="h-20 w-28 shrink-0 rounded-lg object-cover border"
                  loading="lazy"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <span className={`ar-lib-status-chip is-${st}`}>{STATUS_LABEL[st] || st}</span>
                      </div>
                      <div className="font-semibold">
                        {String(l.external_id || "")} · {String(l.title)}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {String(meta.category_label_ar || l.category || "—")} · مستوى{" "}
                        {String(meta.level_id || "—")} · وحدة {String(meta.unit_ar || "—")} ·{" "}
                        {String(meta.content_type || "—")} / {String(meta.interaction_type || "—")} · صوت:{" "}
                        {String(meta.audio_availability || "—")}
                      </div>
                    </div>
                    <div className="book-footer-icons flex items-center gap-1.5 shrink-0">
                      <Button size="icon" variant="outline" className="h-8 w-8" asChild>
                        <a
                          href={`/study/lesson/${id}?preview=1&from=studio`}
                          title="معاينة"
                          aria-label="معاينة"
                        >
                          <Eye />
                        </a>
                      </Button>
                      {st === "draft" ? (
                        <Button
                          size="icon"
                          variant="outline"
                          className="h-8 w-8"
                          title="إرسال للمراجعة"
                          aria-label="إرسال للمراجعة"
                          onClick={() =>
                            void studyApi.lessons
                              .setStatus(id, "review")
                              .then(() => {
                                toast.success("أُرسل للمراجعة");
                                return load();
                              })
                              .catch((e) => toast.error(String(e)))
                          }
                        >
                          <Send />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-4 text-xs mt-2">
                    <label className="flex items-center gap-2">
                      موافقة لغوية
                      <Switch
                        checked={Boolean(l.linguistic_approved)}
                        onCheckedChange={(v) =>
                          void studyApi.library
                            .setApprovals(id, { linguistic_approved: v })
                            .then(load)
                            .catch((e) => toast.error(String(e)))
                        }
                      />
                    </label>
                    <label className="flex items-center gap-2">
                      موافقة تربوية
                      <Switch
                        checked={Boolean(l.educational_approved)}
                        onCheckedChange={(v) =>
                          void studyApi.library
                            .setApprovals(id, { educational_approved: v })
                            .then(load)
                            .catch((e) => toast.error(String(e)))
                        }
                      />
                    </label>
                    <span className="text-muted-foreground">النشر مقفل حتى الأهداف + الموافقات + الوسائط</span>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <GuideDrawer open={guide} onOpenChange={setGuide} title="المكتبة العربية">
        <ul className="list-disc space-y-2 pr-5 text-sm">
          <li>البطاقة البرتقالية = قيد المراجعة · الخضراء = منشور أونلاين.</li>
          <li>
            للاختيار الجماعي: فعّل «اختيار» على كل صف، أو «تحديد كل المسودات»، ثم «إرسال المسودات المحددة
            للمراجعة».
          </li>
          <li>الاختيار بمفتاح تبديل (ليس مربع اختيار) حسب معايير الواجهة.</li>
          <li>لا نشر تلقائي — الموافقات اللغوية والتربوية والأهداف إلزامية.</li>
        </ul>
      </GuideDrawer>
    </>
  );
}
