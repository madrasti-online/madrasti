import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { commentKey, refreshStudio, reviewComments, type StudioQueue } from "@/lib/studio-review";

type Draft = { text: string; request?: { id: string; sendBack: boolean } };
const memory = new Map<string, Draft>();
const draftKeyFor = (userId: string, lessonId: number) => `madrasti.studio.comment:${userId}:${lessonId}`;
export function hasUnsentReviewComment(userId: string, lessonId: number) {
  return Boolean(read(draftKeyFor(userId, lessonId)).text.trim());
}
function read(key: string): Draft {
  const unsynced = memory.get(key);
  if (unsynced) return unsynced;
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || "null") as Draft | null;
    if (typeof saved?.text === "string") return saved;
  } catch {
    /* storage disabled */
  }
  return { text: "" };
}
function write(key: string, value: Draft) {
  try {
    if (value.text) sessionStorage.setItem(key, JSON.stringify(value));
    else sessionStorage.removeItem(key);
    memory.delete(key);
    return true;
  } catch {
    memory.set(key, value);
    return false;
  }
}

export function LessonReviewComments(props: {
  userId: string;
  lessonId: number;
  title: string;
  queue: StudioQueue;
  member: boolean;
  onReturned?: () => Promise<void> | void;
  onBusy?: (value: boolean) => void;
  disabled?: boolean;
}) {
  const key = draftKeyFor(props.userId, props.lessonId);
  // Remount for every target: no text, in-flight request or response crosses lesson IDs.
  return <Editor key={key} {...props} draftKey={key} />;
}

function Editor({
  userId,
  lessonId,
  title,
  queue,
  member,
  onReturned,
  onBusy,
  disabled,
  draftKey,
}: Parameters<typeof LessonReviewComments>[0] & { draftKey: string }) {
  const client = useQueryClient();
  const history = useQuery({
    queryKey: commentKey(userId, lessonId),
    queryFn: () => reviewComments.list(lessonId),
    retry: false,
  });
  const [draft, setDraft] = useState<Draft>(() => read(draftKey));
  const [storageFailed, setStorageFailed] = useState(() => memory.has(draftKey));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!storageFailed || !draft.text) return;
    const protect = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [storageFailed, draft.text]);
  function update(value: Draft) {
    setStorageFailed(!write(draftKey, value));
    setDraft(value);
  }
  async function save(sendBack: boolean) {
    if (disabled || lock.current || !draft.text.trim()) return;
    lock.current = true;
    setBusy(true);
    onBusy?.(true);
    setMessage("");
    try {
      const replay = draft.request?.sendBack === sendBack ? draft.request : undefined;
      // Replays keep their request ID even after the first response was lost on return.
      if (!member && !replay) return;
      const request = replay ?? { id: crypto.randomUUID(), sendBack };
      update({ text: draft.text, request });
      await reviewComments.add(lessonId, draft.text.trim(), sendBack, request.id, queue);
      // A newer editor may have mounted and typed while this request was in flight.
      if (read(draftKey).request?.id === request.id) write(draftKey, { text: "" });
      if (mounted.current) {
        setDraft({ text: "" });
        setMessage(sendBack ? "حُفظ التعليق وأُعيد الدرس للمراجعة" : "حُفظ التعليق");
      }
      await refreshStudio(client);
      if (sendBack && mounted.current) await onReturned?.();
    } catch (error) {
      if (mounted.current) setMessage(error instanceof Error ? error.message : "تعذّر حفظ التعليق");
      void refreshStudio(client);
    } finally {
      lock.current = false;
      if (mounted.current) {
        setBusy(false);
        onBusy?.(false);
      }
    }
  }
  return (
    <section
      dir="rtl"
      aria-label="تعليقات المراجعة"
      className="space-y-2 rounded-lg border bg-card p-3 text-start text-sm"
    >
      <h2 className="font-bold">
        تعليقات المراجعة · {title} <small>#{lessonId}</small>
      </h2>
      {(member || draft.text) && (
        <>
          <label className="block font-medium" htmlFor={`review-comment-${lessonId}`}>
            تعليق على هذا الدرس
          </label>
          <textarea
            id={`review-comment-${lessonId}`}
            className="block w-full rounded-md border p-2"
            rows={2}
            maxLength={4000}
            value={draft.text}
            disabled={busy || disabled}
            onChange={(e) => {
              update({ text: e.target.value });
              setMessage("");
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={
                disabled ||
                busy ||
                !draft.text.trim() ||
                (!member && draft.request?.sendBack !== false)
              }
              onClick={() => void save(false)}
            >
              حفظ التعليق
            </Button>
            {queue === "approved" && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={
                  disabled || busy || !draft.text.trim() || (!member && !draft.request?.sendBack)
                }
                onClick={() => void save(true)}
              >
                حفظ وإعادة إلى المراجعة
              </Button>
            )}
          </div>
        </>
      )}
      {storageFailed && draft.text && <p role="alert">تعذّر حفظ المسودة على هذا الجهاز.</p>}
      {message && <p role="status">{message}</p>}
      <h3 className="font-semibold">سجل التعليقات</h3>
      {history.isError ? (
        <Button variant="outline" size="sm" onClick={() => void history.refetch()}>
          تعذّر تحميل التعليقات · إعادة المحاولة
        </Button>
      ) : history.isPending ? (
        <p>جارٍ تحميل التعليقات…</p>
      ) : !history.data.length ? (
        <p className="text-muted-foreground">لا تعليقات بعد.</p>
      ) : (
        <ul className="max-h-48 space-y-2 overflow-auto">
          {history.data.map((c) => (
            <li className="border-s-2 ps-2" key={c.id}>
              <div className="text-xs text-muted-foreground">
                {c.author_name} ·{" "}
                <time dateTime={c.created_at}>{new Date(c.created_at).toLocaleString("ar")}</time>
                {c.returned_to_review && " · أُعيد إلى المراجعة"}
              </div>
              <p className="whitespace-pre-wrap break-words">{c.comment}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
