import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { categoryTitleStyle, lessonCoverUrl } from "@/lib/category-covers";
import {
  getStudioLesson,
  inList,
  lessonKey,
  listHref,
  nextHref,
  previewHref,
  serverQueue,
  statusLabel,
  useStudioQueue,
  useStudioUser,
  type LessonRow,
  type StudioList,
} from "@/lib/studio-review";
import { LessonReviewComments } from "./LessonReviewComments";
import { StudioQueueActions } from "./StudioQueueActions";

const pageSize = 12;

export function StudioPublishing({ mode = "approved" }: { mode?: StudioList } = {}) {
  return <Queue key={mode} list={mode} />;
}

function listTitle(list: StudioList) {
  if (list === "holding") return "تجريبي و مؤرشف";
  if (list === "silent") return "قيد المراجعة (بدون صوت)";
  if (list === "review") return "قيد المراجعة (صوت)";
  return "معتمد — جاهز للنشر";
}

function Queue({ list }: { list: StudioList }) {
  const user = useStudioUser();
  const queue = useStudioQueue(list);
  const server = serverQueue(list);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [guide, setGuide] = useState(false);
  const [target, setTarget] = useState<LessonRow | null>(null);
  const [commentBusy, setCommentBusy] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const rows = queue.data ?? [];
  const needle = search.trim().toLowerCase();
  const filtered = rows.filter((l) =>
    /^#?\d+$/.test(needle)
      ? String(l.id) === needle.replace(/^#/, "")
      : `${l.title} ${l.external_id || ""}`.toLowerCase().includes(needle),
  );
  const last = Math.max(0, Math.ceil(filtered.length / pageSize) - 1);
  const index = Math.min(page, last);
  const title = listTitle(list);
  const comment =
    user.role === "admin"
      ? (row: LessonRow) => {
          setCommentBusy(false);
          setTarget(row);
        }
      : undefined;
  async function start() {
    setStarting(true);
    setError("");
    try {
      const href = await nextHref(list);
      if (href === listHref(list)) await queue.refetch();
      else window.location.assign(href);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر فتح القائمة");
    } finally {
      setStarting(false);
    }
  }
  return (
    <>
      <header className="section-title mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">{title}</h1>
        <div className="flex flex-wrap gap-2">
          <GuideButton onClick={() => setGuide(true)} />
          <Button variant="outline" asChild>
            <a href="/study/creation/lessons">مكتبة الدروس</a>
          </Button>
          <Button variant="outline" asChild>
            <a href="/study/creation/published">المنشور</a>
          </Button>
        </div>
      </header>
      <section className={`publish-queue panel tone-${list}`} dir="rtl">
        <div className="publish-queue-head flex-wrap gap-2">
          <h2 className="font-bold">
            {title} <span className="library-bulkbar-count">{queue.data ? rows.length : "—"}</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              aria-label="بحث عن درس"
              placeholder="بحث بالاسم أو رقم الدرس"
              value={search}
              className="rounded-md border p-2 text-sm"
              onChange={(e) => {
                setPage(0);
                setSearch(e.target.value);
              }}
            />
            {comment && (
              <select
                aria-label="تعليقات درس محدد"
                value=""
                className="max-w-64 rounded-md border p-2 text-sm"
                onChange={(e) => {
                  const row = rows.find((l) => Number(l.id) === Number(e.target.value));
                  if (row) comment(row);
                }}
              >
                <option value="">تعليقات درس محدد…</option>
                {filtered.map((l) => (
                  <option key={String(l.id)} value={String(l.id)}>
                    #{String(l.id)} · {String(l.title)}
                  </option>
                ))}
              </select>
            )}
            <Button size="sm" disabled={starting || !rows.length} onClick={() => void start()}>
              {list === "approved" ? "ابدأ المعاينة والنشر" : list === "holding" ? "ابدأ المعاينة" : "ابدأ المعاينة والاعتماد"}
            </Button>
          </div>
        </div>
        {error && <p role="alert">{error}</p>}
        {queue.isError ? (
          <Button variant="outline" onClick={() => void queue.refetch()}>
            تعذّر تحميل القائمة · إعادة المحاولة
          </Button>
        ) : queue.isPending ? (
          <p>جارٍ تحميل القائمة…</p>
        ) : !filtered.length ? (
          <p>لا دروس مطابقة.</p>
        ) : (
          <div className="library-grid publish-grid">
            {filtered.slice(index * pageSize, (index + 1) * pageSize).map((row) => (
              <Card key={String(row.id)} {...{ userId: user.id, list, row, comment }} />
            ))}
          </div>
        )}
        {last > 0 && (
          <nav aria-label="صفحات الدروس" className="mt-4 flex items-center justify-center gap-3">
            <Button
              size="sm"
              variant="outline"
              disabled={!index}
              onClick={() => setPage(index - 1)}
            >
              السابق
            </Button>
            <span>
              {index + 1} / {last + 1}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={index >= last}
              onClick={() => setPage(index + 1)}
            >
              التالي
            </Button>
          </nav>
        )}
      </section>
      <Dialog
        open={!!target}
        onOpenChange={(open) => {
          if (!open && !commentBusy) setTarget(null);
        }}
      >
        {target && (
          <DialogContent
            dir="rtl"
            aria-describedby={undefined}
            className="max-h-[90dvh] overflow-y-auto"
          >
            <DialogTitle>مراجعة الدرس</DialogTitle>
            <LessonReviewComments
              userId={user.id}
              lessonId={Number(target.id)}
              title={String(target.title)}
              queue={server}
              member={rows.some((r) => Number(r.id) === Number(target.id))}
              onBusy={setCommentBusy}
              onReturned={() => {
                setCommentBusy(false);
                setTarget(null);
              }}
            />
          </DialogContent>
        )}
      </Dialog>
      <GuideDrawer open={guide} onOpenChange={setGuide} title={title}>
        <p>
          {list === "holding"
            ? "هذه الخانة للدروس التجريبية والمؤرشفة ودروس الاستماع التي لم تدخل مراجعة الصوت بعد."
            : list === "silent"
              ? "هذه القائمة للدروس التي تُراجع من غير مسار الصوت. دروس الاستماع تبقى في قيد المراجعة (صوت) أو في الخانة التجريبية."
              : list === "review"
                ? "هذه القائمة للدروس التي حالتها «قيد المراجعة» وجاهزة لمراجعة الصوت والاعتماد."
                : "هذه القائمة للدروس المعتمدة والجاهزة للنشر."}
        </p>
        <p>
          اكتب الأهداف التعليمية قبل الاعتماد. حفظ التعليق وحده لا يغيّر حالة الدرس؛ لإعادته اختر
          «حفظ وإعادة إلى المراجعة».
        </p>
        <p>تنتقل المعاينة للأمام في القائمة المحددة فقط. يُنشر الدرس عند اختيار «نشر» صراحةً.</p>
      </GuideDrawer>
    </>
  );
}

function Card({
  userId,
  list,
  row,
  comment,
}: {
  userId: string;
  list: StudioList;
  row: LessonRow;
  comment: ((lesson: LessonRow) => void) | undefined;
}) {
  const id = Number(row.id);
  const detail = useQuery({ queryKey: lessonKey(userId, id), queryFn: () => getStudioLesson(id) });
  const lesson = detail.data ?? row;
  const st = String(lesson.status);
  return (
    <article className={`publish-card book is-${st}`}>
      <div className="book-title-block" style={{ ...categoryTitleStyle(String(lesson.category || "")), marginTop: 12 }}>
        <h3>{String(lesson.title)}</h3>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 p-2">
        <span className={`book-status-chip is-${st}`}>{statusLabel(lesson.status)}</span>
        {Boolean(lesson.school_distributed) && (
          <span className="book-status-chip is-published">موزّع</span>
        )}
        {comment && (
          <Button
            variant="outline"
            size="sm"
            aria-label={`تعليقات الدرس ${id}`}
            onClick={() => comment(lesson)}
          >
            التعليقات
          </Button>
        )}
      </div>
      <div className={`cover ${!lesson.cover_url ? "cover-category" : ""}`}>
        <img src={lessonCoverUrl(lesson)} alt="" loading="lazy" />
      </div>
      <div className="book-info">
        <p className="mb-2 text-xs text-muted-foreground">
          #{id} · {String(lesson.external_id || "—")} · {String(lesson.category || "—")} ·{" "}
          {String(lesson.age_band || "—")}
        </p>
        {detail.isError ? (
          <Button variant="outline" size="sm" onClick={() => void detail.refetch()}>
            تعذّر تحميل التفاصيل · إعادة المحاولة
          </Button>
        ) : (
          detail.data && (
            <StudioQueueActions {...{ userId, queue: serverQueue(list), lesson }} />
          )
        )}
        <div className="book-footer">
          {inList(list, st, lesson.category, lesson.id) && (
            <Button variant="outline" size="sm" asChild>
              <a href={previewHref(list, id)}>معاينة</a>
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
