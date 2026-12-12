import { useRef, useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { studyApi } from "@/lib/study-api";
import { toast } from "sonner";

/** Studio preview only: replace the current page/cover illustration (server converts to WebP). */
export function PreviewPageImageEditor({
  lessonId,
  pageId,
  isCover = false,
  onReplaced,
}: {
  lessonId: number;
  pageId?: string | null;
  isCover?: boolean;
  onReplaced: (lesson: Record<string, unknown>) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const onPick = async (file: File | null) => {
    if (!file) return;
    setBusy(true);
    try {
      const role = isCover ? "cover" : "page";
      const uploaded = await studyApi.media.upload(file, {
        kind: isCover ? "cover" : "image",
        role,
        title: file.name,
      });
      const url = String(uploaded.url || "");
      if (!url) throw new Error("لم يُرجع الرفع رابطاً");
      const lesson = await studyApi.lessons.patchPageImage(lessonId, {
        image_url: url,
        page_id: pageId || undefined,
        is_cover: isCover,
        change_note: isCover ? "تحديث الغلاف من المعاينة" : "تحديث صورة الصفحة من المعاينة",
      });
      onReplaced(lesson);
      const saved = uploaded.bytes_out
        ? `${uploaded.bytes_in}→${uploaded.bytes_out} بايت · WebP`
        : "WebP";
      toast.success(`تم حفظ الصورة (${saved})`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="preview-image-editor" dir="rtl">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif"
        className="hidden"
        disabled={busy}
        onChange={(e) => void onPick(e.target.files?.[0] || null)}
      />
      <Button
        type="button"
        size="sm"
        variant="secondary"
        disabled={busy}
        className="shadow-md"
        onClick={() => inputRef.current?.click()}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
        {busy ? "جارٍ التحويل والحفظ…" : isCover ? "تغيير الغلاف" : "تغيير الصورة"}
      </Button>
    </div>
  );
}
