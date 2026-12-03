import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { studyApi } from "@/lib/study-api";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";

function Title({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="section-title mb-6 flex flex-wrap items-start justify-between gap-3" dir="rtl">
      <h1 className="text-2xl font-extrabold">{title}</h1>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function ImageLightbox({
  open,
  url,
  title,
  meta,
  onClose,
}: {
  open: boolean;
  url: string;
  title?: string;
  meta?: string;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !url) return null;
  return (
    <div
      className="asset-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={title || "معاينة الصورة"}
      onClick={onClose}
    >
      <div className="asset-lightbox-panel" onClick={(e) => e.stopPropagation()} dir="rtl">
        <div className="asset-lightbox-head">
          <div>
            <div className="font-bold">{title || "معاينة"}</div>
            {meta ? <div className="text-xs text-muted-foreground">{meta}</div> : null}
          </div>
          <Button size="sm" variant="outline" onClick={onClose} aria-label="إغلاق">
            <X size={16} />
          </Button>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={title || ""} className="asset-lightbox-img" />
      </div>
    </div>
  );
}

export function StudioIconLibrary() {
  const [items, setItems] = useState<Record<string, unknown>[]>([]);
  const [total, setTotal] = useState(0);
  const [cats, setCats] = useState<string[]>([]);
  const [category, setCategory] = useState("");
  const [q, setQ] = useState("");
  const [listView, setListView] = useState(false);
  const [busy, setBusy] = useState(false);
  const [guide, setGuide] = useState(false);
  const [stats, setStats] = useState<Record<string, unknown> | null>(null);
  const [selected, setSelected] = useState<Record<string, unknown> | null>(null);

  const load = async () => {
    const [list, categories, st] = await Promise.all([
      studyApi.assets.list({
        q: q || undefined,
        category: category || undefined,
        kind: "icon",
        limit: 200,
      }),
      studyApi.assets.categories(),
      studyApi.assets.stats(),
    ]);
    setItems(list.items || []);
    setTotal(list.total || 0);
    setCats(categories.categories || []);
    setStats(st);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(String(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div dir="rtl">
      <Title title="مكتبة الأيقونات">
        <GuideButton onClick={() => setGuide(true)} />
        <Button
          disabled={busy}
          variant="outline"
          onClick={() =>
            void (async () => {
              setBusy(true);
              try {
                const r = await studyApi.assets.importFluent({});
                toast.success(`Fluent: أُنشئ ${r.created} · تخطي ${r.skipped_duplicates} · فشل ${r.failed}`);
                await load();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : String(e));
              } finally {
                setBusy(false);
              }
            })()
          }
        >
          استيراد Fluent Emoji
        </Button>
        <Button
          disabled={busy}
          onClick={() =>
            void (async () => {
              setBusy(true);
              try {
                const r = await studyApi.assets.importKenney();
                toast.success(`Kenney: ${JSON.stringify(r.packs)}`);
                await load();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : String(e));
              } finally {
                setBusy(false);
              }
            })()
          }
        >
          استيراد Kenney
        </Button>
      </Title>
      <div className="mb-4 grid gap-2 md:grid-cols-4 text-sm">
        <div className="rounded-xl border p-3">أيقونات: {total}</div>
        <div className="rounded-xl border p-3">التصنيفات: {cats.length}</div>
        <div className="rounded-xl border p-3">Fluent: {String((stats?.by_source as Record<string, number> | undefined)?.fluent_emoji ?? 0)}</div>
        <div className="rounded-xl border p-3">Kenney أصوات: {String((stats?.by_source as Record<string, number> | undefined)?.kenney ?? 0)}</div>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          className="rounded-md border px-3 py-2 text-sm"
          placeholder="بحث عربي…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select className="rounded-md border px-3 py-2 text-sm" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">كل التصنيفات</option>
          {cats.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          تصفية
        </Button>
        <label className="flex items-center gap-2 text-sm">
          عرض قائمة
          <Switch checked={listView} onCheckedChange={setListView} />
        </label>
      </div>
      <div className={listView ? "space-y-2" : "library-grid asset-icon-grid"}>
        {items.map((it) => (
          <button
            key={String(it.id)}
            type="button"
            className={listView ? "flex w-full items-center gap-3 rounded-xl border p-2 text-right" : "book"}
            onClick={() => setSelected(it)}
          >
            <div className={listView ? "h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-muted" : "cover asset-cover"}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={String(it.thumb_url || it.public_url)} alt={String(it.name_ar)} />
            </div>
            <div className={listView ? "" : "p-2"}>
              <div className="font-semibold text-sm">{String(it.name_ar)}</div>
              <div className="text-xs text-muted-foreground">{String(it.category)}</div>
            </div>
          </button>
        ))}
      </div>
      {!items.length ? <p className="text-sm text-muted-foreground">لا أيقونات مطابقة — جرّب تصفية أخرى أو الاستيراد.</p> : null}
      <ImageLightbox
        open={Boolean(selected)}
        url={String(selected?.public_url || selected?.thumb_url || "")}
        title={String(selected?.name_ar || "")}
        meta={
          selected
            ? `${String(selected.category || "")} · ${String(selected.source || "")} · ${String(selected.licence || "")}`
            : undefined
        }
        onClose={() => setSelected(null)}
      />
      <GuideDrawer open={guide} onOpenChange={setGuide} title="مكتبة الأيقونات" description="Fluent MIT و Kenney CC0">
        <p>الأيقونات تُخزَّن محلياً مع بصمة SHA-256 لمنع التكرار. انقر أي أيقونة لعرضها بالحجم الكامل.</p>
      </GuideDrawer>
    </div>
  );
}

export function StudioCharacters() {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [estimate, setEstimate] = useState<Record<string, unknown> | null>(null);
  const [approvedBudget, setApprovedBudget] = useState(false);
  const [busy, setBusy] = useState(false);
  const [guide, setGuide] = useState(false);
  const [preview, setPreview] = useState<{ url: string; title: string; meta?: string } | null>(null);

  const load = () =>
    void studyApi.characters
      .list()
      .then((all) => setRows(all.filter((ch) => String(ch.status || "") !== "archived")))
      .catch((e) => toast.error(String(e)));

  useEffect(() => {
    load();
    void studyApi.characters.estimateMasters("front").then(setEstimate).catch(() => undefined);
  }, []);

  const cost = Number(estimate?.estimated_cost_usd ?? 0);
  const castCount = Number(estimate?.characters ?? rows.length) || 4;

  return (
    <div dir="rtl">
      <Title title="الشخصيات الثابتة">
        <GuideButton onClick={() => setGuide(true)} />
        <Button
          variant="outline"
          onClick={() =>
            void studyApi.characters
              .seed()
              .then((r) => {
                toast.success(`تجهيز ${r.created} شخصية`);
                load();
              })
              .catch((e) => toast.error(String(e)))
          }
        >
          تجهيز الشخصيات ({castCount})
        </Button>
      </Title>
      <div className="panel mb-4 space-y-3 text-sm">
        <p>
          تقدير توليد الصور الرئيسية (واجهة أمامية × {castCount}): <strong>${cost.toFixed(4)}</strong> عبر Recraft
        </p>
        <label className="flex items-center gap-2">
          <Switch checked={approvedBudget} onCheckedChange={setApprovedBudget} />
          اعتماد الميزانية قبل التوليد المدفوع
        </label>
        <Button
          disabled={busy || !approvedBudget}
          onClick={() =>
            void (async () => {
              setBusy(true);
              try {
                const r = await studyApi.characters.generateMasters({
                  budget_approved: true,
                  views: ["front"],
                });
                toast.success(`توليد: تكلفة فعلية $${Number(r.actual_cost_usd || 0).toFixed(4)}`);
                load();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : String(e));
              } finally {
                setBusy(false);
              }
            })()
          }
        >
          توليد الصور الرئيسية
        </Button>
        <p className="text-xs text-muted-foreground">
          بعد المراجعة والاعتماد يمكن توليد الوضعيات والتعابير. انقر الصورة لعرضها بالحجم الكامل.
        </p>
      </div>
      <div className="library-grid">
        {rows.map((ch) => {
          const assets = (ch.assets as Record<string, unknown>[]) || [];
          const masterId = Number(ch.master_asset_id || 0);
          const byMasterId = masterId
            ? assets.find((a) => Number(a.id) === masterId)
            : undefined;
          const frontAssets = assets.filter((a) => String(a.pose || "") === "front");
          const master =
            byMasterId ||
            frontAssets[frontAssets.length - 1] ||
            assets[assets.length - 1];
          const masterUrl =
            (master ? String(master.public_url || "") : "") ||
            String(ch.master_url || "");
          return (
            <div key={String(ch.id)} className="book">
              <button
                type="button"
                className="cover asset-cover bg-muted w-full border-0 p-0 text-start"
                disabled={!masterUrl}
                onClick={() =>
                  masterUrl
                    ? setPreview({
                        url: masterUrl,
                        title: String(ch.name_ar),
                        meta: `العمر ${String(ch.age)} · ${String(ch.status)}`,
                      })
                    : undefined
                }
                title={masterUrl ? "عرض بالحجم الكامل" : undefined}
              >
                {masterUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={masterUrl} alt={String(ch.name_ar)} />
                ) : (
                  <div className="cover-fallback">{String(ch.name_ar)}</div>
                )}
              </button>
              <div className="p-3 space-y-2">
                <div className="font-bold">{String(ch.name_ar)}</div>
                <div className="text-xs text-muted-foreground">
                  العمر {String(ch.age)} · {String(ch.status)} · ${Number(ch.total_generation_cost_usd || 0).toFixed(4)}
                </div>
                <p className="text-xs line-clamp-3">{String(ch.description_ar || "")}</p>
                {masterUrl ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setPreview({
                        url: masterUrl,
                        title: String(ch.name_ar),
                        meta: `العمر ${String(ch.age)} · ${String(ch.status)}`,
                      })
                    }
                  >
                    عرض الصورة كاملة
                  </Button>
                ) : null}
                {ch.status === "pending_review" ? (
                  <Button
                    size="sm"
                    onClick={() =>
                      void studyApi.characters
                        .approve(Number(ch.id))
                        .then(() => {
                          toast.success("تم الاعتماد");
                          load();
                        })
                        .catch((e) => toast.error(String(e)))
                    }
                  >
                    اعتماد
                  </Button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
      <ImageLightbox
        open={Boolean(preview)}
        url={preview?.url || ""}
        title={preview?.title}
        meta={preview?.meta}
        onClose={() => setPreview(null)}
      />
      <GuideDrawer open={guide} onOpenChange={setGuide} title="الشخصيات الثابتة" description="شخصيات مدرستي الأصلية">
        <p>لا تُستورد شخصيات بشرية من مكتبات خارجية. التوليد عبر Recraft بعد اعتماد التكلفة فقط. انقر الصورة أو زر العرض لفتح الحجم الكامل.</p>
      </GuideDrawer>
    </div>
  );
}

export function StudioMediaHub({ tab }: { tab: "images" | "sounds" | "rewards" | "h5p-admin" }) {
  const kind = tab === "images" ? "illustration" : tab === "sounds" ? "sound" : tab === "rewards" ? "reward" : undefined;
  const [items, setItems] = useState<Record<string, unknown>[]>([]);
  useEffect(() => {
    if (!kind) return;
    void studyApi.assets
      .list({ kind, limit: 100 })
      .then((r) => setItems(r.items || []))
      .catch((e) => toast.error(String(e)));
  }, [kind]);

  if (tab === "h5p-admin") {
    return (
      <div dir="rtl">
        <Title title="إدارة مكتبات الألعاب (تقني)" />
        <p className="text-sm text-muted-foreground mb-3">إعدادات متقدمة لحزم الألعاب التعليمية — المصطلح التقني H5P يظهر هنا فقط.</p>
        <StudioH5pImport />
      </div>
    );
  }

  const titles = { images: "مكتبة الصور", sounds: "مكتبة الأصوات", rewards: "المكافآت والمؤثرات" } as const;
  return (
    <div dir="rtl">
      <Title title={titles[tab]} />
      <div className="library-grid">
        {items.map((it) => (
          <div key={String(it.id)} className="book">
            <div className="cover">
              {String(it.mime_type || "").startsWith("audio") ? (
                <audio controls src={String(it.public_url)} className="w-full p-2" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={String(it.public_url)} alt={String(it.name_ar)} className="h-full w-full object-contain" />
              )}
            </div>
            <div className="p-2 text-sm font-semibold">{String(it.name_ar)}</div>
          </div>
        ))}
      </div>
      {!items.length ? <p className="text-sm text-muted-foreground">لا عناصر بعد — استخدم الاستيراد أو الرفع.</p> : null}
    </div>
  );
}

function StudioH5pImport() {
  const [pkgs, setPkgs] = useState<Record<string, unknown>[]>([]);
  const load = () => void studyApi.h5p.list().then(setPkgs).catch((e) => toast.error(String(e)));
  useEffect(() => {
    load();
  }, []);
  return (
    <div className="panel space-y-3">
      <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm">
        استيراد لعبة
        <input
          type="file"
          accept=".h5p,.zip"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            void studyApi.h5p
              .upload(f)
              .then(() => {
                toast.success("تم استيراد اللعبة");
                load();
              })
              .catch((err) => toast.error(String(err)));
          }}
        />
      </label>
      <ul className="space-y-2 text-sm">
        {pkgs.map((p) => (
          <li key={String(p.id)} className="rounded-lg border p-2">
            {String(p.title)}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AssetPicker({
  onPick,
}: {
  onPick: (asset: Record<string, unknown>) => void;
}) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Record<string, unknown>[]>([]);
  useEffect(() => {
    const t = window.setTimeout(() => {
      void studyApi.assets
        .list({ q: q || undefined, kind: "icon", limit: 48 })
        .then((r) => setItems(r.items || []))
        .catch(() => undefined);
    }, 250);
    return () => window.clearTimeout(t);
  }, [q]);
  const filtered = useMemo(() => items, [items]);
  return (
    <div className="rounded-xl border p-3 space-y-2" dir="rtl">
      <input className="w-full rounded-md border px-2 py-1 text-sm" placeholder="اختر من مكتبة الأيقونات…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="grid max-h-56 grid-cols-4 gap-2 overflow-auto">
        {filtered.map((it) => (
          <button key={String(it.id)} type="button" className="rounded-lg border p-1" onClick={() => onPick(it)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={String(it.thumb_url || it.public_url)} alt={String(it.name_ar)} className="h-12 w-full object-contain bg-muted/40" />
            <div className="truncate text-[10px]">{String(it.name_ar)}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
