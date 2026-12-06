import { useEffect, useState } from "react";
import { Languages, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { tx, useLang } from "@/lib/i18n";
import { tt } from "@/lib/tutor-tools-api";

type Ar = { display_name_ar: string; bio_ar: string; subjects_ar: string };

/** Arabic version of the public tutor profile (visitors who browse in Arabic see this). */
export function TutorProfileArabic() {
  useLang();
  const [f, setF] = useState<Ar>({ display_name_ar: "", bio_ar: "", subjects_ar: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    tt<Ar>("/profile-ar")
      .then((d) => setF({ display_name_ar: d.display_name_ar || "", bio_ar: d.bio_ar || "", subjects_ar: d.subjects_ar || "" }))
      .catch(() => undefined);
  }, []);

  const save = async () => {
    setBusy(true);
    try {
      await tt("/profile-ar", { method: "PUT", body: JSON.stringify(f) });
      toast.success(tx("Arabic profile saved", "تم حفظ الملف بالعربية"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Save failed", "تعذّر الحفظ"));
    } finally {
      setBusy(false);
    }
  };

  const cls = "mt-1 w-full rounded-md border bg-background px-3 py-2";
  return (
    <section className="mt-6 space-y-3 rounded-2xl border bg-card p-4">
      <h3 className="flex items-center gap-2 font-semibold">
        <Languages className="h-4 w-4 text-primary" /> {tx("Arabic profile (الملف بالعربية)", "الملف بالعربية (Arabic profile)")}
      </h3>
      <p className="text-xs text-muted-foreground">
        {tx(
          "Visitors who browse Madrasti in Arabic will see these texts on your public page. The English fields above stay for English visitors.",
          "الزوار الذين يتصفحون مدرستي بالعربية سيرون هذه النصوص في صفحتك العامة. تبقى الحقول الإنجليزية أعلاه للزوار بالإنجليزية.",
        )}
      </p>
      <div className="grid gap-3 md:grid-cols-2" dir="rtl">
        <label className="text-sm">
          {tx("Display name (Arabic)", "الاسم المعروض بالعربية")}
          <input className={cls} lang="ar" value={f.display_name_ar} onChange={(e) => setF({ ...f, display_name_ar: e.target.value })} />
        </label>
        <label className="text-sm">
          {tx("Subjects (Arabic)", "المواد بالعربية")}
          <input className={cls} lang="ar" placeholder="القرآن، التجويد، اللغة العربية" value={f.subjects_ar} onChange={(e) => setF({ ...f, subjects_ar: e.target.value })} />
        </label>
        <label className="text-sm md:col-span-2">
          {tx("Bio (Arabic)", "النبذة بالعربية")}
          <textarea className={cls} lang="ar" rows={4} value={f.bio_ar} onChange={(e) => setF({ ...f, bio_ar: e.target.value })} />
        </label>
      </div>
      <Button disabled={busy} onClick={() => void save()}>
        <Save className="h-4 w-4" /> {busy ? tx("Saving…", "جارٍ الحفظ…") : tx("Save Arabic profile", "حفظ الملف بالعربية")}
      </Button>
    </section>
  );
}
