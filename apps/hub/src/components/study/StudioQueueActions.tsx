import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { hasUnsentReviewComment } from "./LessonReviewComments";
import {
  currentMember,
  inQueue,
  lessonKey,
  queueApproval,
  queueMediaApproval,
  queueObjectives,
  queueStatus,
  refreshStudio,
  type LessonRow,
  type StudioQueue,
} from "@/lib/studio-review";

type Props = {
  userId: string;
  queue: StudioQueue;
  lesson: LessonRow;
  preview?: boolean;
  disabled?: boolean;
  onBusy?: (value: boolean) => void;
  onAdvance?: () => Promise<void>;
};

export function StudioQueueActions({
  userId,
  queue,
  lesson,
  preview,
  disabled,
  onBusy,
  onAdvance,
}: Props) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const id = Number(lesson.id);
  const savedObjectives = String(lesson.version?.objectives || "");
  const [edited, setEdited] = useState<string | null>(null);
  const objectives = edited ?? savedObjectives;
  const blocked = busy || disabled || !inQueue(queue, lesson.status);
  async function act(action: (latest: LessonRow) => Promise<unknown>, advance = false) {
    if (lock.current || blocked) return;
    if (advance && queue === "approved" && hasUnsentReviewComment(userId, id)) {
      toast.error("يوجد تعليق غير محفوظ لهذا الدرس. احفظه أو امسحه قبل النشر.");
      return;
    }
    lock.current = true;
    setBusy(true);
    onBusy?.(true);
    try {
      const latest = await currentMember(queue, id);
      const result = await action(latest);
      if (result && typeof result === "object") {
        client.setQueryData(lessonKey(userId, id), (old?: LessonRow) => ({ ...old, ...result }));
      }
      if (advance) {
        setEdited(null);
        toast.success(queue === "review" ? "تم تحديث حالة الدرس" : "نُشر الدرس");
      }
      await refreshStudio(client);
      if (advance) await onAdvance?.();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(
        msg,
        msg.includes("صور الصفحات")
          ? {
              duration: 10000,
              action: {
                label: "فتح اكتمال الوسائط",
                onClick: () => {
                  window.location.href = "/study/creation/media-completion";
                },
              },
            }
          : undefined,
      );
      void refreshStudio(client);
    } finally {
      lock.current = false;
      setBusy(false);
      onBusy?.(false);
    }
  }
  const isArchived = lesson.status === "archived";
  const transition = async (latest: LessonRow) => {
    if (latest.status === "archived") {
      if (!isArchived) throw new Error("تغيّرت حالة الدرس. راجع الحالة قبل المتابعة.");
      return queueStatus(id, "review", queue);
    }
    if (isArchived) throw new Error("تغيّرت حالة الدرس. راجع الحالة قبل المتابعة.");
    if (!preview && edited !== null) {
      if (!edited.trim()) throw new Error("أدخل الأهداف التعليمية أولاً");
      await queueObjectives(id, queue, edited.trim());
    }
    return queueStatus(id, queue === "review" ? "approved" : "published", queue);
  };
  const label = isArchived ? "إعادة فتح للمراجعة" : queue === "review" ? "اعتماد" : "نشر";
  const meta = lesson.library_meta;
  return (
    <div className="space-y-2">
      {!preview && (
        <label className="block text-xs font-semibold">
          الأهداف التعليمية
          <textarea
            value={objectives}
            disabled={blocked}
            onChange={(e) => setEdited(e.target.value)}
            className="mt-1 block w-full rounded-md border p-2 text-sm font-normal"
            rows={2}
          />
        </label>
      )}
      <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
        {(
          [
            ["linguistic_approved", "موافقة لغوية"],
            ["educational_approved", "موافقة تربوية"],
          ] as const
        ).map(([field, text]) => (
          <label key={field} className="flex items-center gap-1">
            {text}
            <Switch
              disabled={blocked}
              checked={Boolean(lesson[field])}
              onCheckedChange={(v) => void act(() => queueApproval(id, queue, field, v))}
            />
          </label>
        ))}
        <label className="flex items-center gap-1">
          الصور معتمدة
          <Switch
            disabled={blocked}
            checked={meta?.review_gates?.media === "approved"}
            onCheckedChange={(v) => void act(() => queueMediaApproval(id, queue, v))}
          />
        </label>
        <Button
          type="button"
          size="sm"
          disabled={
            blocked ||
            (queue === "approved" && !(lesson.linguistic_approved && lesson.educational_approved))
          }
          onClick={() => void act(transition, true)}
        >
          {label}
          {preview ? " والانتقال للتالي" : ""}
        </Button>
      </div>
    </div>
  );
}
