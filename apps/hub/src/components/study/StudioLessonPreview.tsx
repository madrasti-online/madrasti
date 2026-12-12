import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  getStudioLesson,
  inList,
  isAudioCategory,
  lessonKey,
  listHref,
  nextHref,
  queueStatus,
  refreshStudio,
  serverQueue,
  statusLabel,
  useStudioCounts,
  useStudioQueue,
  useStudioUser,
  type LessonRow,
  type StudioList,
} from "@/lib/studio-review";
import { LessonReviewComments } from "./LessonReviewComments";
import { StudioQueueActions } from "./StudioQueueActions";

export function isStudioLesson(search: URLSearchParams) {
  return (
    search.has("queue") ||
    search.get("preview") === "1" ||
    ["publishing", "studio"].includes((search.get("from") || "").toLowerCase())
  );
}

export function StudioLessonPreview({
  id,
  search,
  children,
}: {
  id: number;
  search: URLSearchParams;
  children: ReactNode;
}) {
  const user = useStudioUser();
  const access = useStudioCounts(); // Same admin-only authorization as the Studio shell.
  const detail = useQuery({
    queryKey: lessonKey(user.id, id),
    queryFn: () => getStudioLesson(id),
    enabled: access.isSuccess,
    refetchOnMount: "always",
  });
  const explicit = search.get("from")?.toLowerCase() === "publishing" || search.has("queue");
  const requested = search.get("queue")?.toLowerCase();
  if (
    explicit &&
    requested !== "review" &&
    requested !== "approved" &&
    requested !== "published" &&
    requested !== "holding" &&
    requested !== "silent"
  )
    return (
      <p dir="rtl" role="alert">
        قائمة الدروس غير معروفة. <a href="/study/creation">العودة إلى الاستوديو</a>
      </p>
    );
  if (access.isError || detail.isError)
    return (
      <p dir="rtl" role="alert">
        تعذّر فتح معاينة الاستوديو.{" "}
        <a
          href={
            explicit &&
            (requested === "approved" || requested === "review" || requested === "holding" || requested === "silent")
              ? listHref(requested)
              : "/study/creation/lessons"
          }
        >
          العودة إلى القائمة
        </a>
      </p>
    );
  if (!detail.data || !detail.isFetchedAfterMount || !access.isSuccess)
    return <p dir="rtl">جارٍ تحميل المعاينة…</p>;
  return (
    <Scoped
      key={`${id}:${explicit ? requested : "general"}`}
      initialQueue={explicit ? (requested as StudioList | "published") : null}
      lesson={detail.data}
      userId={user.id}
      admin={user.role === "admin"}
    >
      {children}
    </Scoped>
  );
}

function Scoped({
  initialQueue,
  lesson,
  userId,
  admin,
  children,
}: {
  initialQueue: StudioList | "published" | null;
  lesson: LessonRow;
  userId: string;
  admin: boolean;
  children: ReactNode;
}) {
  // Infer the queue only once for a general Studio preview. Never infer one for a queue link.
  const [queue] = useState<StudioList | "published">(
    () =>
      initialQueue ??
      (lesson.status === "published"
        ? "published"
        : lesson.status === "approved"
          ? "approved"
          : lesson.status === "review"
            ? "review"
            : lesson.status === "archived" || isAudioCategory(lesson.category) || Number(lesson.id) === 335
              ? "holding"
              : "silent"),
  );
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const id = Number(lesson.id);
  if (queue === "published")
    return (
      <>
        <section dir="rtl" className="publish-review-bar">
          <strong>{statusLabel(lesson.status)}</strong>
          {lesson.status === "published" && (
            <Button
              variant="destructive"
              size="sm"
              disabled={busy}
              onClick={async () => {
                if (!window.confirm("إلغاء نشر هذا الدرس؟")) return;
                setBusy(true);
                try {
                  if ((await getStudioLesson(id)).status !== "published")
                    throw new Error("تغيّرت حالة الدرس");
                  await queueStatus(id, "draft", "published");
                  toast.success("أُلغي النشر");
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : String(e));
                } finally {
                  await refreshStudio(client);
                  setBusy(false);
                }
              }}
            >
              إلغاء النشر
            </Button>
          )}
          <a href={initialQueue ? "/study/creation/published" : "/study/creation/lessons"}>
            العودة إلى القائمة
          </a>
        </section>
        {(!initialQueue || lesson.status === "published") && children}
      </>
    );
  return (
    <QueuePreview
      list={queue}
      {...{ lesson, userId, admin }}
      exit={initialQueue ? listHref(queue) : "/study/creation/lessons"}
    >
      {children}
    </QueuePreview>
  );
}

function QueuePreview({
  list: scope,
  lesson,
  userId,
  admin,
  exit,
  children,
}: {
  list: StudioList;
  lesson: LessonRow;
  userId: string;
  admin: boolean;
  exit: string;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const queue = serverQueue(scope);
  const list = useStudioQueue(scope);
  const id = Number(lesson.id);
  const member =
    list.isSuccess &&
    list.isFetchedAfterMount &&
    inList(scope, lesson.status, lesson.category, lesson.id) &&
    list.data.some((l) => Number(l.id) === id);
  async function advance() {
    setBusy(true);
    setError("");
    try {
      window.location.assign(await nextHref(scope, id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر تحميل الدرس التالي");
    } finally {
      setBusy(false);
    }
  }
  const pos = list.data?.findIndex((l) => Number(l.id) === id) ?? -1;
  return (
    <>
      <header dir="rtl" className="mx-auto max-w-5xl space-y-3 p-3 text-start">
        <div className="publish-review-bar">
          <div className="publish-review-meta">
            <strong>{statusLabel(lesson.status)}</strong>
            <span>
              {String(lesson.title || "")} · #{id}
              {pos >= 0 ? ` · ${pos + 1} / ${list.data?.length}` : ""}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void advance()}>
              تخطّي للتالي
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => window.location.assign(exit)}
            >
              إنهاء والخروج
            </Button>
          </div>
        </div>
        {error && <p role="alert">{error}</p>}
        {list.isError ? (
          <Button variant="outline" onClick={() => void list.refetch()}>
            تعذّر تحميل القائمة · إعادة المحاولة
          </Button>
        ) : list.isPending || !list.isFetchedAfterMount ? (
          <p>جارٍ تحميل القائمة…</p>
        ) : !member ? (
          <p role="status">لم يعد هذا الدرس ضمن القائمة المحددة.</p>
        ) : null}
        {admin && (
          <LessonReviewComments
            {...{
              userId,
              lessonId: id,
              title: String(lesson.title || ""),
              queue,
              member,
              onBusy: setBusy,
              onReturned: advance,
            }}
            disabled={busy}
          />
        )}
        {member && (
          <StudioQueueActions
            {...{
              userId,
              queue,
              lesson,
              preview: true,
              disabled: busy,
              onBusy: setBusy,
              onAdvance: advance,
            }}
          />
        )}
      </header>
      {member && children}
    </>
  );
}
