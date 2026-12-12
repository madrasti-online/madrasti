import { getRouteApi } from "@tanstack/react-router";
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { studyApi, studyFetch } from "@/lib/study-api";

export type StudioQueue = "review" | "approved";
export type StudioList = StudioQueue | "holding" | "silent";
export interface LessonRow extends Record<string, unknown> {
  id: number;
  title: string;
  status: string | null;
  external_id?: string | null;
  category?: string | null;
  age_band?: string | null;
  cover_url?: string | null;
  linguistic_approved?: boolean;
  educational_approved?: boolean;
  school_distributed?: boolean;
  library_meta?: { review_gates?: { media?: string } } | null;
  version?: { objectives?: string | null } | null;
}
export type ReviewComment = {
  id: number;
  comment: string;
  author_name: string;
  created_at: string;
  returned_to_review: boolean;
};

const rootKey = ["studio-review"] as const;
export const useStudioUser = () => getRouteApi("/study").useRouteContext().user;
export const refreshStudio = (client: QueryClient) =>
  client.invalidateQueries({ queryKey: rootKey });
export const lessonKey = (user: string, id: number) => [...rootKey, user, "lesson", id] as const;
export const commentKey = (user: string, id: number) => [...rootKey, user, "comments", id] as const;
export const getStudioLesson = (id: number) => studyFetch<LessonRow>(`/lessons/${id}`);

export function inQueue(queue: StudioQueue, status: unknown) {
  return queue === "approved"
    ? status === "approved"
    : status !== "approved" && status !== "published";
}

const AUDIO_CATEGORIES = new Set(["الاستماع والمحادثة"]);
const HOLDING_LESSON_IDS = new Set([335]);

export function isAudioCategory(category: unknown) {
  return AUDIO_CATEGORIES.has(String(category || ""));
}

/** Audio review is status "review". Non-audio drafts sit in the silent review menu. Archived and listening leftovers stay in the holding bin. */
export function inList(list: StudioList, status: unknown, category?: unknown, id?: unknown) {
  if (list === "approved") return status === "approved";
  if (list === "review") return status === "review";
  const parked = inQueue("review", status) && status !== "review";
  if (!parked) return false;
  const forcedHolding = HOLDING_LESSON_IDS.has(Number(id));
  if (list === "holding") return status === "archived" || isAudioCategory(category) || forcedHolding;
  return status !== "archived" && !isAudioCategory(category) && !forcedHolding;
}

export function serverQueue(list: StudioList): StudioQueue {
  return list === "approved" ? "approved" : "review";
}

export function statusLabel(status: unknown) {
  const labels: Record<string, string> = {
    draft: "مسودة",
    review: "قيد المراجعة",
    approved: "معتمد",
    published: "منشور",
    archived: "مؤرشف",
  };
  return Object.prototype.hasOwnProperty.call(labels, String(status))
    ? labels[String(status)]
    : String(status || "—");
}

export function useStudioCounts() {
  const user = useStudioUser();
  return useQuery({
    queryKey: [...rootKey, user.id, "counts"],
    queryFn: async () => {
      const counts = await studyApi.navCounts();
      const review = counts.lessons_total - counts.approved - counts.published;
      const audio = counts.audio_review ?? 0;
      const silent = counts.silent_review ?? 0;
      return {
        ...counts,
        review,
        audio_review: audio,
        silent_review: silent,
        holding: counts.holding ?? Math.max(0, review - audio - silent),
      };
    },
  });
}

// /lessons is capped; /library/inventory omits non-library lessons. The admin index is
// complete, scoped in SQL, lightweight and in immutable descending ID order.
export async function fetchQueue(list: StudioList): Promise<LessonRow[]> {
  const rows = await studyFetch<LessonRow[]>(
    `/studio/lesson-queue?queue=${serverQueue(list)}`,
  );
  return rows.filter((l) => inList(list, l.status, l.category, l.id)).sort((a, b) => Number(b.id) - Number(a.id));
}

export function useStudioQueue(list: StudioList) {
  const user = useStudioUser();
  return useQuery({
    queryKey: [...rootKey, user.id, "queue", list],
    queryFn: () => fetchQueue(list),
  });
}

export function listHref(list: StudioList) {
  if (list === "holding") return "/study/creation/experimental";
  if (list === "silent") return "/study/creation/review-silent";
  return `/study/creation/${list === "review" ? "review" : "publishing"}`;
}
export function studioQueueExit(search: URLSearchParams) {
  const queue = search.get("queue")?.toLowerCase();
  if (queue === "approved" || queue === "review" || queue === "holding" || queue === "silent")
    return listHref(queue);
  if (queue === "published") return "/study/creation/published";
  return search.has("queue") || search.get("from")?.toLowerCase() === "publishing"
    ? "/study/creation"
    : null;
}
export const previewHref = (list: StudioList, id: number) =>
  `/study/lesson/${id}?preview=1&from=publishing&queue=${list}`;

// Stable strictly descending IDs make the current lesson its own cursor, even if another
// reviewer moves/deletes it. Old tabs and stale sessionStorage never choose a queue or target.
export async function nextHref(list: StudioList, beforeId = Infinity) {
  const rows = await fetchQueue(list);
  const next = rows.find((row) => Number(row.id) < beforeId);
  return next ? previewHref(list, Number(next.id)) : listHref(list);
}

export async function currentMember(queue: StudioQueue, id: number) {
  const latest = await getStudioLesson(id);
  if (!inQueue(queue, latest.status))
    throw new Error(`لم يعد الدرس ضمن هذه القائمة (${statusLabel(latest.status)})`);
  return latest;
}

export const reviewComments = {
  list: (id: number) => studyFetch<ReviewComment[]>(`/lessons/${id}/review-comments`),
  add: (
    id: number,
    comment: string,
    returnToReview: boolean,
    requestId: string,
    queue: StudioQueue,
  ) =>
    studyFetch<unknown>(`/lessons/${id}/review-comments`, {
      method: "POST",
      body: JSON.stringify({
        comment,
        return_to_review: returnToReview,
        request_id: requestId,
        expected_queue: queue,
      }),
    }),
};

// The server checks expected_queue under its lesson row lock, including on an explicit
// retry after a quality warning. A preliminary GET alone cannot protect concurrent edits.
export async function queueStatus(id: number, status: string, queue: StudioQueue | "published") {
  const call = (force: boolean) =>
    studyFetch<LessonRow>(`/lessons/${id}/status`, {
      method: "POST",
      body: JSON.stringify({ status, expected_queue: queue, force }),
    });
  try {
    return await call(false);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (
      (status === "approved" || status === "published") &&
      /^(جودة المحتوى|صور الصفحات|الصوت المطلوب|نشاط الفيديو|نشاط الإملاء)/.test(msg) &&
      window.confirm(`${msg}\n\nهل تريد تجاوز التحذير والمتابعة؟`)
    )
      return call(true);
    throw e;
  }
}

export async function queueApproval(
  id: number,
  queue: StudioQueue,
  field: "educational_approved" | "linguistic_approved",
  value: boolean,
) {
  return studyFetch<LessonRow>(
    `/lessons/${id}/approvals?expected_queue=${queue}&${field}=${value}`,
    { method: "PATCH", body: "{}" },
  );
}

export const queueMediaApproval = (id: number, queue: StudioQueue, value: boolean) =>
  studyFetch<LessonRow>(`/lessons/${id}/media-approval?expected_queue=${queue}&approved=${value}`, {
    method: "PATCH",
    body: "{}",
  });
export const queueObjectives = (id: number, queue: StudioQueue, objectives: string) =>
  studyFetch<LessonRow>(`/lessons/${id}?expected_queue=${queue}`, {
    method: "PATCH",
    body: JSON.stringify({ objectives }),
  });
