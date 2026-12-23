import { useEffect, useState } from "react";
import { ImagePlus, Palette, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { toast } from "sonner";
import cover from "@/assets/school-2.jpg";
import logo from "@/assets/madrasti-logo.png.asset.json";
import { getDemoUser } from "@/lib/demo-accounts";
import { tx, useLang } from "@/lib/i18n";

type Banner = {
  id: string;
  title: string;
  subtitle: string;
  image: string;
  alt: string;
  cta: string;
  url: string;
  visible: boolean;
};
type Theme = {
  name: string;
  logo: string;
  cover: string;
  palette: string;
  layout: string;
  banners: Banner[];
  gallery: string[];
};

const defaultTheme: Theme = {
  name: "Al-Noor Academy",
  logo: logo.url,
  cover,
  palette: "Teal",
  layout: "Full width",
  banners: [
    {
      id: "welcome",
      title: "Welcome to Al-Noor Academy",
      subtitle: "Learning, faith and community",
      image: cover,
      alt: "School building",
      cta: "Register interest",
      url: "",
      visible: true,
    },
  ],
  gallery: [],
};

const STORAGE_PREFIX = "madrasti.school-theme.v1";

function storageKey() {
  const demo = getDemoUser();
  return `${STORAGE_PREFIX}:${demo?.email ?? "school"}`;
}

function loadTheme(): Theme {
  if (typeof window === "undefined") return defaultTheme;
  try {
    const raw = localStorage.getItem(storageKey());
    if (!raw) return defaultTheme;
    const parsed = JSON.parse(raw) as Partial<Theme>;
    return {
      ...defaultTheme,
      ...parsed,
      banners: Array.isArray(parsed.banners) && parsed.banners.length > 0 ? parsed.banners : defaultTheme.banners,
      gallery: Array.isArray(parsed.gallery) ? parsed.gallery : [],
    };
  } catch {
    return defaultTheme;
  }
}

function persistTheme(theme: Theme) {
  localStorage.setItem(storageKey(), JSON.stringify(theme));
}

const input = "w-full rounded-md border bg-background px-3 py-2";

function tabLabel(id: string): string {
  if (id === "Banners") return tx("Banners", "اللافتات");
  if (id === "Images") return tx("Images", "الصور");
  if (id === "Appearance") return tx("Appearance", "المظهر العام");
  return id;
}

function paletteLabel(p: string): string {
  if (p === "Teal") return tx("Teal", "فيروزي");
  if (p === "Gold") return tx("Gold", "ذهبي");
  if (p === "Charcoal") return tx("Charcoal", "فحمي");
  return p;
}

export function SchoolTheme() {
  useLang();
  const [saved, setSaved] = useState<Theme>(defaultTheme);
  const [draft, setDraft] = useState<Theme>(defaultTheme);
  const [hydrated, setHydrated] = useState(false);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("Banners");
  const [error, setError] = useState("");

  useEffect(() => {
    const theme = loadTheme();
    setSaved(theme);
    setDraft(theme);
    setHydrated(true);
  }, []);

  const updateBanner = (id: string, patch: Partial<Banner>) =>
    setDraft((d) => ({ ...d, banners: d.banners.map((b) => (b.id === id ? { ...b, ...patch } : b)) }));

  const upload = (file: File | undefined, apply: (src: string) => void) => {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) {
      setError(tx("Choose an image smaller than 5 MB.", "اختر صورة أصغر من 5 ميغابايت."));
      return;
    }
    setError("");
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") apply(reader.result);
    };
    reader.onerror = () => setError(tx("Could not read that image. Try another file.", "تعذّر قراءة هذه الصورة. جرّب ملفاً آخر."));
    reader.readAsDataURL(file);
  };

  const save = () => {
    try {
      persistTheme(draft);
      setSaved(draft);
      setOpen(false);
      toast.success(tx("Theme saved — it will stay after refresh", "حُفظ المظهر — سيبقى بعد التحديث"));
    } catch {
      setError(tx("Could not save theme (browser storage may be full). Try smaller images.", "تعذّر حفظ المظهر (قد تكون مساحة المتصفح ممتلئة). جرّب صوراً أصغر."));
      toast.error(tx("Save failed — images may be too large for browser storage", "فشل الحفظ — قد تكون الصور أكبر من مساحة المتصفح"));
    }
  };

  const imageInput = (label: string, src: string, apply: (v: string) => void) => (
    <label className="block space-y-2 text-sm font-medium">
      {label}
      {src ? <img src={src} alt={label} className="h-32 w-full rounded-md border bg-muted object-contain" /> : null}
      <span className="flex items-center gap-2">
        <ImagePlus className="h-4 w-4 text-primary" />
        <input
          aria-label={label}
          type="file"
          accept="image/*"
          className="w-full text-sm"
          onChange={(e) => upload(e.target.files?.[0], apply)}
        />
      </span>
    </label>
  );

  const preview = (theme: Theme) => (
    <div
      className={`overflow-hidden rounded-lg border ${
        theme.palette === "Gold" ? "bg-accent/15" : theme.palette === "Charcoal" ? "bg-muted" : "bg-secondary"
      }`}
    >
      <div className="flex items-center gap-3 border-b p-4">
        <img src={theme.logo} alt={tx("School logo", "شعار المدرسة")} className="h-10 w-16 object-contain" />
        <b>{theme.name}</b>
      </div>
      {theme.banners
        .filter((b) => b.visible)
        .map((b) => (
          <div key={b.id} className={theme.layout === "Contained" ? "m-4" : ""}>
            <img src={b.image || theme.cover} alt={b.alt} className="aspect-[3/1] w-full object-cover" />
            <div className="p-5">
              <h2 className="text-xl font-bold">{b.title}</h2>
              <p className="mt-1 text-muted-foreground">{b.subtitle}</p>
              {b.cta ? <span className="mt-3 inline-block font-semibold text-primary">{b.cta}</span> : null}
            </div>
          </div>
        ))}
      {theme.gallery.length > 0 ? (
        <div className="grid grid-cols-3 gap-2 p-4">
          {theme.gallery.map((src, i) => (
            <img key={i} src={src} alt={`${tx("School gallery", "معرض المدرسة")} ${i + 1}`} className="aspect-square rounded-md object-cover" />
          ))}
        </div>
      ) : null}
    </div>
  );

  if (!hydrated) {
    return (
      <div className="space-y-6">
        <h1 className="flex items-center gap-3 text-3xl font-bold">
          <Palette className="text-primary" />
          {tx("Theme", "المظهر")}
        </h1>
        <p className="text-sm text-muted-foreground">{tx("Loading saved theme…", "جارٍ تحميل المظهر المحفوظ…")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="flex items-center gap-3 text-3xl font-bold">
          <Palette className="text-primary" />
          {tx("Theme", "المظهر")}
        </h1>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => {
              localStorage.removeItem(storageKey());
              setSaved(defaultTheme);
              setDraft(defaultTheme);
              toast.message(tx("Theme reset to defaults", "أُعيد المظهر إلى الإعدادات الافتراضية"));
            }}
          >
            {tx("Reset", "إعادة ضبط")}
          </Button>
          <Button
            onClick={() => {
              setDraft(saved);
              setOpen(true);
            }}
          >
            <Pencil />
            {tx("Edit theme", "تعديل المظهر")}
          </Button>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        {tx("Saved in this browser for your school account.", "محفوظ في هذا المتصفح لحساب مدرستك.")}
      </p>
      {preview(saved)}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="flex w-full flex-col sm:max-w-2xl">
          <SheetHeader>
            <SheetTitle>{tx("School theme", "مظهر المدرسة")}</SheetTitle>
            <SheetDescription>{tx("Banners, school images and appearance", "اللافتات وصور المدرسة والمظهر")}</SheetDescription>
          </SheetHeader>
          <div className="flex gap-1 border-b pb-3">
            {["Banners", "Images", "Appearance"].map((t) => (
              <Button key={t} variant={tab === t ? "secondary" : "ghost"} onClick={() => setTab(t)}>
                {tabLabel(t)}
              </Button>
            ))}
          </div>
          <div className="flex-1 space-y-6 overflow-y-auto py-2">
            {tab === "Banners" && (
              <>
                <Button
                  variant="outline"
                  onClick={() =>
                    setDraft((d) => ({
                      ...d,
                      banners: [
                        ...d.banners,
                        {
                          id: crypto.randomUUID(),
                          title: tx("New banner", "لافتة جديدة"),
                          subtitle: "",
                          image: cover,
                          alt: tx("School banner", "لافتة المدرسة"),
                          cta: "",
                          url: "",
                          visible: true,
                        },
                      ],
                    }))
                  }
                >
                  <Plus />
                  {tx("Create banner", "إنشاء لافتة")}
                </Button>
                {draft.banners.map((b, i) => (
                  <section key={b.id} className="space-y-4 border-b pb-6">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold">{tx("Banner", "لافتة")} {i + 1}</h3>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`${tx("Delete banner", "حذف اللافتة")} ${i + 1}`}
                        onClick={() => setDraft((d) => ({ ...d, banners: d.banners.filter((x) => x.id !== b.id) }))}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                    {(
                      [
                        ["title", tx("Title", "العنوان")],
                        ["subtitle", tx("Subtitle", "العنوان الفرعي")],
                        ["alt", tx("Image description", "وصف الصورة")],
                        ["cta", tx("Button label", "نص الزر")],
                        ["url", tx("Button link", "رابط الزر")],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="block space-y-1 text-sm font-medium">
                        {label}
                        <input
                          className={input}
                          value={b[key]}
                          onChange={(e) => updateBanner(b.id, { [key]: e.target.value })}
                        />
                      </label>
                    ))}
                    {imageInput(`${tx("Banner", "لافتة")} ${i + 1} ${tx("image", "صورة")}`, b.image, (image) => updateBanner(b.id, { image }))}
                    <label className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm">
                      <span>{tx("Show banner", "إظهار اللافتة")}</span>
                      <Switch checked={b.visible} onCheckedChange={(v) => updateBanner(b.id, { visible: v })} />
                    </label>
                  </section>
                ))}
              </>
            )}
            {tab === "Images" && (
              <>
                {imageInput(tx("School logo", "شعار المدرسة"), draft.logo, (nextLogo) => setDraft((d) => ({ ...d, logo: nextLogo })))}
                {imageInput(tx("Cover image", "صورة الغلاف"), draft.cover, (nextCover) => setDraft((d) => ({ ...d, cover: nextCover })))}
                {imageInput(tx("Add gallery image", "إضافة صورة للمعرض"), "", (src) => setDraft((d) => ({ ...d, gallery: [...d.gallery, src] })))}
                <div className="grid grid-cols-3 gap-3">
                  {draft.gallery.map((src, i) => (
                    <div key={i}>
                      <img src={src} alt={`${tx("Gallery image", "صورة المعرض")} ${i + 1}`} className="aspect-square rounded-md object-cover" />
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`${tx("Remove gallery image", "إزالة صورة المعرض")} ${i + 1}`}
                        onClick={() => setDraft((d) => ({ ...d, gallery: d.gallery.filter((_, n) => n !== i) }))}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  ))}
                </div>
              </>
            )}
            {tab === "Appearance" && (
              <>
                <label className="block space-y-1 text-sm font-medium">
                  {tx("School name", "اسم المدرسة")}
                  <input
                    value={draft.name}
                    className={input}
                    onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                  />
                </label>
                <fieldset>
                  <legend className="mb-2 text-sm font-medium">{tx("Colour theme", "سمة الألوان")}</legend>
                  <div className="flex gap-3">
                    {["Teal", "Gold", "Charcoal"].map((p) => (
                      <label key={p} className="flex items-center gap-2 text-sm">
                        <input
                          type="radio"
                          name="palette"
                          checked={draft.palette === p}
                          onChange={() => setDraft((d) => ({ ...d, palette: p }))}
                        />
                        <span
                          className={`h-4 w-4 rounded-full ${
                            p === "Teal" ? "bg-primary" : p === "Gold" ? "bg-accent" : "bg-foreground"
                          }`}
                        />
                        {paletteLabel(p)}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label className="block space-y-1 text-sm font-medium">
                  {tx("Banner layout", "تخطيط اللافتة")}
                  <select
                    className={input}
                    value={draft.layout}
                    onChange={(e) => setDraft((d) => ({ ...d, layout: e.target.value }))}
                  >
                    <option value="Full width">{tx("Full width", "عرض كامل")}</option>
                    <option value="Contained">{tx("Contained", "محدود")}</option>
                  </select>
                </label>
              </>
            )}
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <h3 className="font-semibold">{tx("Preview", "معاينة")}</h3>
            {preview(draft)}
          </div>
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button variant="outline" onClick={() => setOpen(false)}>
              {tx("Cancel", "إلغاء")}
            </Button>
            <Button onClick={save}>
              <Save />
              {tx("Save changes", "حفظ التغييرات")}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
