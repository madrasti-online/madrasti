import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Award, BadgeCheck, Clock, Languages, Users } from "lucide-react";
import { findTutor, classes } from "@/data/catalog";
import { PageShell } from "@/components/site/SiteHeader";
import { Chip, Initials, NotFoundBlock, Panel, ReviewList, Stars } from "@/components/site/bits";
import { API_BASE, mediaUrl } from "@/lib/api";
import { tx, useLang } from "@/lib/i18n";
import { getAccessToken } from "@/lib/api-auth";

type ApiTutor = {
  id: number;
  display_name: string;
  slug: string;
  city?: string | null;
  subjects?: string | null;
  bio?: string | null;
  rate_from_gbp?: number | null;
  is_verified?: boolean;
  photo_url?: string | null;
};

type Offering = {
  id: number;
  title: string;
  schedule?: string | null;
  price_gbp?: number | null;
  status: string;
};

export type TutorPageData =
  | { source: "api"; api: ApiTutor; catalog: null }
  | { source: "catalog"; api: null; catalog: NonNullable<ReturnType<typeof findTutor>> };

export async function loadTutorSlug(slug: string): Promise<TutorPageData> {
  try {
    const lang = typeof window !== "undefined" && window.location.pathname.startsWith("/ar") ? "ar" : "en";
    const res = await fetch(`${API_BASE}/modules/directory/tutors/${encodeURIComponent(slug)}?lang=${lang}`);
    if (res.ok) {
      const api = (await res.json()) as ApiTutor;
      return { source: "api", api, catalog: null };
    }
  } catch {
    /* fall through */
  }
  const tutor = findTutor(slug);
  if (!tutor) throw notFound();
  return { source: "catalog", api: null, catalog: tutor };
}

export const Route = createFileRoute("/tutors/$slug")({
  beforeLoad: async ({ params }) => redirectLegacyPublic(`/tutors/${params.slug}`),
});

function TutorPage({ data }: { data: TutorPageData }) {
  const { lang } = useLang();
  const [ar, setAr] = useState<{ display_name_ar?: string | null; bio_ar?: string | null; subjects_ar?: string | null } | null>(null);
  const [offerings, setOfferings] = useState<Offering[]>([]);
  const [familyChildren, setFamilyChildren] = useState<{ id: number; full_name: string }[]>([]);
  const [familyChildId, setFamilyChildId] = useState<number | "">("");
  const [slot, setSlot] = useState("");
  const [offeringId, setOfferingId] = useState<number | "">("");
  const [busy, setBusy] = useState(false);

  const isApi = data.source === "api" && data.api;
  const catalog = data.catalog;
  const useAr = isApi && lang === "ar" && !!ar;
  const name = isApi ? (useAr && ar?.display_name_ar) || data.api!.display_name : catalog!.name;
  const bio = isApi
    ? (useAr && ar?.bio_ar) || data.api!.bio || tx("Tutor on Madrasti.", "معلم على مدرستي.")
    : catalog!.bio;
  const subjects = isApi
    ? ((useAr && ar?.subjects_ar) || data.api!.subjects || "").split(/[,،]/).map((s) => s.trim()).filter(Boolean)
    : catalog!.subjects;
  const price = isApi
    ? data.api!.rate_from_gbp != null
      ? `${tx("From", "ابتداءً من")} £${data.api!.rate_from_gbp}${tx("/hr", "/ساعة")}`
      : tx("Rate on request", "السعر عند الطلب")
    : catalog!.price;

  useEffect(() => {
    if (!isApi || !data.api || lang !== "ar") return;
    void fetch(`${API_BASE}/modules/tutor_tools/public/tutors/${encodeURIComponent(data.api.slug)}/ar`)
      .then(async (r) => (r.ok ? setAr(await r.json()) : undefined))
      .catch(() => undefined);
  }, [isApi, data.api, lang]);

  useEffect(() => {
    if (!isApi) return;
    // Public offerings via tutor bookings require auth for create; list via directory slug page uses ops only when logged in.
    // Load catalog classes for preview; for API tutors show booking form without listing private offerings.
    void fetch(`${API_BASE}/modules/directory/tutors`)
      .then((r) => r.json())
      .then(() => setOfferings([]))
      .catch(() => undefined);
  }, [isApi]);

  // Expose live offerings to signed-in parents via a lightweight public endpoint — use first Live offering id after login booking.
  useEffect(() => {
    const token = getAccessToken();
    if (!token || !isApi) return;
    void fetch(`${API_BASE}/modules/ops/tutor/offerings`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        if (!r.ok) return;
        // Only works for the tutor themselves — parents need public offerings. Add public list below.
      })
      .catch(() => undefined);
  }, [isApi]);

  useEffect(() => {
    if (!isApi || !data.api) return;
    void fetch(`${API_BASE}/modules/ops/public/tutor-offerings/${data.api.slug}`)
      .then(async (r) => {
        if (!r.ok) return;
        const list = (await r.json()) as Offering[];
        setOfferings(list.filter((o) => o.status === "Live"));
        if (list[0]) setOfferingId(list[0].id);
      })
      .catch(() => undefined);
  }, [isApi, data.api]);

  useEffect(() => {
    const token = getAccessToken();
    if (!token || !isApi) return;
    void fetch(`${API_BASE}/modules/academic/parent/family-children`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (r) => {
        if (!r.ok) return;
        const list = (await r.json()) as { id: number; full_name: string }[];
        setFamilyChildren(list);
        if (list[0]) setFamilyChildId(list[0].id);
      })
      .catch(() => undefined);
  }, [isApi]);

  const book = async () => {
    if (!offeringId || !familyChildId) {
      toast.error("Choose a class and a child from your family list");
      return;
    }
    setBusy(true);
    try {
      const token = getAccessToken();
      const res = await fetch(`${API_BASE}/modules/ops/parent/bookings`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          offering_id: offeringId,
          family_child_id: familyChildId,
          requested_slot: slot || null,
        }),
      });
      if (res.status === 401) {
        toast.error("Sign in as a parent to book");
        return;
      }
      if (!res.ok) throw new Error((await res.json()).detail || `Booking failed (${res.status})`);
      const booked = (await res.json()) as { payment?: { payment_reference?: string; amount_gbp?: number } };
      toast.success(
        booked.payment?.payment_reference
          ? `Awaiting transfer · ${booked.payment.payment_reference} · £${Number(booked.payment.amount_gbp || 0).toFixed(2)}`
          : "Booking requested — tutor will confirm",
      );
      setSlot("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Booking failed");
    } finally {
      setBusy(false);
    }
  };

  const mine = catalog ? classes.filter((c) => c.tutorSlug === catalog.slug) : [];

  return (
    <PageShell>
      <div className="bg-deep py-14 text-deep-foreground">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-6 px-6">
          <Initials
            name={name}
            src={isApi ? mediaUrl(data.api!.photo_url) : null}
            className="h-28 w-28 animate-float text-3xl ring-4 ring-accent"
          />
          <div>
            <h1 className="flex items-center gap-2 text-4xl font-extrabold">
              {name} {(isApi ? data.api!.is_verified : true) && <BadgeCheck className="h-7 w-7 text-accent" />}
            </h1>
            <p className="mt-1 text-lg opacity-90">{isApi ? subjects.join(" · ") || tx("Tutor", "معلم") : catalog!.headline}</p>
            {!isApi && (
              <div className="mt-2 text-sm opacity-90">
                ★ {catalog!.rating} ({catalog!.reviews} reviews) · {catalog!.experience} years experience
              </div>
            )}
            {isApi && data.api!.city && <div className="mt-2 text-sm opacity-90">{data.api!.city}</div>}
          </div>
        </div>
      </div>
      <div className="mx-auto grid max-w-7xl gap-6 px-6 py-10 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Panel title={tx("About me", "نبذة عني")}>
            <p className="text-muted-foreground">{bio}</p>
          </Panel>
          <Panel title={tx("Subjects", "المواد")}>
            <div className="flex flex-wrap gap-2">
              {subjects.map((s) => (
                <Chip key={s}>{s}</Chip>
              ))}
            </div>
          </Panel>
          {!isApi && (
            <>
              <Panel title="Qualifications">
                <ul className="space-y-2">
                  {catalog!.qualifications.map((q) => (
                    <li key={q} className="flex gap-2">
                      <Award className="h-5 w-5 text-primary" />
                      {q}
                    </li>
                  ))}
                </ul>
              </Panel>
              {mine.length > 0 && (
                <Panel title="Classes">
                  <div className="grid gap-3 sm:grid-cols-2">
                    {mine.map((c) => (
                      <Link
                        key={c.slug}
                        to="/classes/$slug"
                        params={{ slug: c.slug }}
                        className="rounded-2xl border p-4 transition hover:-translate-y-1 hover:border-primary"
                      >
                        <b>{c.title}</b>
                        <div className="text-sm text-muted-foreground">
                          {c.time} · {c.price}
                        </div>
                      </Link>
                    ))}
                  </div>
                </Panel>
              )}
              <Panel title="Reviews">
                <Stars value={catalog!.rating} reviews={catalog!.reviews} />
                <div className="mt-4">
                  <ReviewList items={catalog!.reviewList} />
                </div>
              </Panel>
            </>
          )}
          {isApi && offerings.length > 0 && (
            <Panel title={tx("Classes", "الحصص")}>
              <div className="grid gap-3 sm:grid-cols-2">
                {offerings.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setOfferingId(o.id)}
                    className={`rounded-2xl border p-4 text-start transition hover:border-primary ${offeringId === o.id ? "border-primary" : ""}`}
                  >
                    <b>{o.title}</b>
                    <div className="text-sm text-muted-foreground">
                      {o.schedule || tx("Schedule flexible", "الموعد مرن")}
                      {o.price_gbp != null ? ` · £${o.price_gbp}` : ""}
                    </div>
                  </button>
                ))}
              </div>
            </Panel>
          )}
        </div>
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="reveal rounded-3xl border bg-card p-6 shadow-[var(--shadow-soft)]">
            <div className="font-display text-3xl font-extrabold text-primary">{price}</div>
            {!isApi && (
              <div className="mt-4 space-y-2 text-sm">
                <div className="flex gap-2">
                  <Languages className="h-4 w-4 text-primary" />
                  {catalog!.languages}
                </div>
                <div className="flex gap-2">
                  <Users className="h-4 w-4 text-primary" />
                  {catalog!.ages}
                </div>
                {catalog!.availability.map((a) => (
                  <div key={a} className="flex gap-2">
                    <Clock className="h-4 w-4 text-primary" />
                    {a}
                  </div>
                ))}
              </div>
            )}
            {isApi ? (
              <div className="mt-5 space-y-2">
                <select
                  className="w-full rounded-md border px-3 py-2 text-sm"
                  value={familyChildId}
                  onChange={(e) => setFamilyChildId(e.target.value ? Number(e.target.value) : "")}
                >
                  <option value="">{tx("Choose your child", "اختر طفلك")}</option>
                  {familyChildren.map((child) => (
                    <option key={child.id} value={child.id}>
                      {child.full_name}
                    </option>
                  ))}
                </select>
                {familyChildren.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    {tx("Sign in as a parent and add the child on My children first.", "سجّل الدخول كولي أمر وأضف الطفل من صفحة أطفالي أولاً.")}
                  </p>
                ) : null}
                <input className="w-full rounded-md border px-3 py-2 text-sm" placeholder={tx("Preferred time", "الوقت المفضل")} value={slot} onChange={(e) => setSlot(e.target.value)} />
                <button
                  type="button"
                  disabled={busy || !offerings.length}
                  onClick={() => void book()}
                  className="w-full rounded-full bg-primary py-3 font-semibold text-primary-foreground transition hover:-translate-y-0.5 disabled:opacity-50"
                >
                  {offerings.length ? (busy ? tx("Booking…", "جارٍ الحجز…") : tx("Book a lesson", "احجز حصة")) : tx("No live classes yet", "لا توجد حصص حالية")}
                </button>
                <p className="text-xs text-muted-foreground">{tx("Sign in as a parent, then request a booking. The tutor confirms in their dashboard.", "سجّل الدخول كولي أمر ثم اطلب الحجز. يؤكد المعلم الحجز من لوحته.")}</p>
                <p className="text-xs">
                  <Link to="/report" className="font-semibold text-primary hover:underline">
                    {tx("Report a safety concern", "الإبلاغ عن مخاوف تتعلق بالسلامة")}
                  </Link>
                </p>
              </div>
            ) : (
              <p className="mt-5 text-sm text-muted-foreground">Sample catalogue profile for preview. Live tutors from the directory support real bookings.</p>
            )}
          </div>
        </aside>
      </div>
    </PageShell>
  );
}

export { TutorPage as TutorsSlugPage };
