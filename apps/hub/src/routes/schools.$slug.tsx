import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";

import { useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  Clock,
  Globe,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Users,
  CheckCircle2,
  BadgeCheck,
  Megaphone,
} from "lucide-react";
import { findSchool, classes as allClasses, type School } from "@/data/catalog";
import { PageShell } from "@/components/site/SiteHeader";
import { Chip, NotFoundBlock, Panel, ReviewList, Stars } from "@/components/site/bits";
import { ClaimListingForm } from "@/components/site/ClaimListingForm";
import { SchoolEnrolForm } from "@/components/site/SchoolEnrolForm";
import { SchoolMap } from "@/components/site/SchoolMap";
import { fetchSchool, type ApiSchool } from "@/lib/api";
import { useLang } from "@/lib/i18n";

export type SchoolPageData =
  | { source: "catalog"; school: School; api: null }
  | { source: "api"; school: null; api: ApiSchool };

export async function loadSchoolSlug(slug: string): Promise<SchoolPageData> {
  const catalog = findSchool(slug);
  if (catalog) return { source: "catalog", school: catalog, api: null };
  try {
    const lang = typeof window !== "undefined" && window.location.pathname.startsWith("/ar") ? "ar" : "en";
    const api = await fetchSchool(slug, lang);
    return { source: "api", school: null, api };
  } catch {
    throw notFound();
  }
}

export const Route = createFileRoute("/schools/$slug")({
  beforeLoad: async ({ params }) => redirectLegacyPublic(`/schools/${params.slug}`),
});

function SchoolChrome({ preview, children }: { preview?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!preview) return;
    const root = ref.current;
    if (!root) return;
    const show = () => {
      root.querySelectorAll(".reveal:not(.in)").forEach((el) => el.classList.add("in"));
    };
    show();
    const observer = new MutationObserver(show);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [preview]);
  if (preview) {
    return (
      <div ref={ref} className="bg-background">
        {children}
      </div>
    );
  }
  return <PageShell>{children}</PageShell>;
}

function SchoolPage({ data, preview = false }: { data: SchoolPageData; preview?: boolean }) {
  if (data.source === "catalog") return <CatalogSchoolPage s={data.school} preview={preview} />;
  return <ApiSchoolPage s={data.api} preview={preview} />;
}

function ApiSchoolPage({ s, preview = false }: { s: ApiSchool; preview?: boolean }) {
  const { lang } = useLang();
  const [photo, setPhoto] = useState(0);
  const gallery = [
    ...(s.cover_image_url ? [s.cover_image_url] : []),
    ...((s.gallery || []).filter((g) => g && g !== s.cover_image_url)),
  ];
  const hero = gallery[0] || s.logo_url || "";
  const classes = s.classes || [];
  const announcement = (s.announcements || [])[0] || null;
  const claimed = Boolean(s.is_claimed);

  return (
    <SchoolChrome preview={preview}>
      <div className="relative h-[46vh] min-h-[320px] overflow-hidden bg-gradient-to-br from-teal-800 to-slate-900">
        {hero ? (
          <img src={hero} alt="" className="h-full w-full scale-105 object-cover" />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-t from-deep via-deep/50 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 mx-auto max-w-7xl px-6 pb-8 text-deep-foreground">
          <div className="flex flex-wrap items-center gap-2">
            {s.is_verified ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1 text-xs font-bold text-accent-foreground">
                <BadgeCheck className="h-3.5 w-3.5" /> Verified
              </span>
            ) : null}
            {s.is_trusted ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-3 py-1 text-xs font-bold">
                <BadgeCheck className="h-3.5 w-3.5" /> Trusted
              </span>
            ) : null}
            {s.is_featured ? (
              <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-bold">Featured</span>
            ) : null}
            {!claimed ? (
              <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold">Unclaimed listing</span>
            ) : null}
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-4">
            {s.logo_url ? (
              <img
                src={s.logo_url}
                alt=""
                className="h-16 w-16 rounded-2xl border-2 border-white/40 object-cover shadow-lg"
              />
            ) : null}
            <div>
              <h1 className="text-4xl font-extrabold md:text-5xl">{s.name}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-4 text-sm opacity-90">
                {s.city || s.country_code ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-4 w-4" />
                    {[s.city, s.country_code].filter(Boolean).join(", ")}
                  </span>
                ) : null}
                {s.name_ar ? <span>{s.name_ar}</span> : null}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-7xl gap-6 px-6 py-10 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {gallery.length > 0 ? (
            <Panel title="Gallery">
              <img
                src={gallery[Math.min(photo, gallery.length - 1)]}
                alt=""
                className="aspect-video w-full rounded-2xl object-cover"
              />
              {gallery.length > 1 ? (
                <div className="mt-3 grid grid-cols-4 gap-3">
                  {gallery.map((g, i) => (
                    <button
                      key={`${g}-${i}`}
                      type="button"
                      onClick={() => setPhoto(i)}
                      className={`overflow-hidden rounded-xl border-2 ${i === photo ? "border-primary" : "border-transparent"}`}
                    >
                      <img src={g} alt="" className="aspect-video w-full object-cover transition-transform hover:scale-110" />
                    </button>
                  ))}
                </div>
              ) : null}
            </Panel>
          ) : null}

          <Panel title="About the school">
            <p className="text-muted-foreground whitespace-pre-wrap">
              {s.description ||
                (claimed
                  ? "School profile is live on Madrasti."
                  : "This school was imported from the public directory. Claim it to add a full profile.")}
            </p>
            {s.description_ar ? (
              <p className="mt-3 text-muted-foreground whitespace-pre-wrap" dir="rtl" lang="ar">
                {s.description_ar}
              </p>
            ) : null}
          </Panel>

          {(s.teaching || []).length ? (
            <Panel title="What this school teaches">
              <div className="divide-y">
                {(s.teaching || []).map((row) => (
                  <div key={row.subject_code} className="py-3">
                    <b>{((lang === "ar" || s.display_lang === "ar") && row.label_ar) || row.label}</b>
                    {row.days?.length ? <p className="mt-1 text-sm text-muted-foreground">{row.days.join(", ")}</p> : null}
                  </div>
                ))}
              </div>
            </Panel>
          ) : null}

          {classes.length ? (
            <Panel title="Classes">
              <div className="divide-y">
                {classes.map((c) => {
                  const blurb = (c.description || c.year_label || "").trim();
                  return (
                    <div key={c.id} className="py-4">
                      <b>{c.name}</b>
                      {blurb ? <p className="mt-1 text-sm text-muted-foreground">{blurb}</p> : null}
                    </div>
                  );
                })}
              </div>
            </Panel>
          ) : null}

          {s.address || s.city || s.postcode || (s.latitude != null && s.longitude != null) ? (
            <Panel title="Location">
              {s.address || s.city || s.postcode ? (
                <div className="mb-3 flex gap-2 text-sm">
                  <MapPin className="h-4 w-4 shrink-0 text-primary" />
                  {[s.address, s.city, s.postcode, s.country_code].filter(Boolean).join(", ")}
                </div>
              ) : null}
              <SchoolMap
                latitude={s.latitude}
                longitude={s.longitude}
                name={s.name}
                address={s.address}
                city={s.city}
              />
            </Panel>
          ) : null}
        </div>

        <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          {announcement ? (
            <div className="rounded-3xl border bg-card p-5 shadow-[var(--shadow-soft)]">
              <div className="flex items-start gap-2">
                <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Announcement</div>
                  <h2 className="mt-1 font-display text-lg font-bold">{announcement.title}</h2>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{announcement.body}</p>
                  {announcement.created_at ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      {new Date(announcement.created_at).toLocaleDateString()}
                    </p>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

          {claimed ? (
            <div className="rounded-3xl border bg-card p-6 shadow-[var(--shadow-soft)]">
              <div className="text-sm text-muted-foreground">Join this school</div>
              <div className="mt-1 font-display text-2xl font-extrabold text-primary">On Madrasti</div>
              <p className="mt-3 text-sm text-muted-foreground">
                Send an enrol request and the school will contact you to arrange a place.
              </p>
              <SchoolEnrolForm schoolSlug={s.slug} schoolName={s.name} />
              <Link
                to="/auth"
                className="mt-2 block w-full rounded-full border py-3 text-center font-semibold transition hover:border-primary"
              >
                Parent sign in
              </Link>
              <a
                href={s.email ? `mailto:${s.email}` : undefined}
                className="mt-2 block w-full rounded-full border py-3 text-center font-semibold transition hover:border-primary"
              >
                Message school
              </a>
            </div>
          ) : (
            <ClaimListingForm
              listingType="school"
              listingId={s.id}
              listingName={s.name}
              alreadyClaimed={false}
            />
          )}

          <Panel title="Address & contacts">
            <div className="space-y-3 text-sm">
              {(s.address || s.city) && (
                <div className="flex gap-2">
                  <MapPin className="h-4 w-4 shrink-0 text-primary" />
                  {[s.address, s.city, s.postcode, s.country_code].filter(Boolean).join(", ")}
                </div>
              )}
              {s.phone ? (
                <a href={`tel:${s.phone}`} className="flex gap-2 hover:text-primary">
                  <Phone className="h-4 w-4 text-primary" />
                  {s.phone}
                </a>
              ) : null}
              {s.email ? (
                <a href={`mailto:${s.email}`} className="flex gap-2 hover:text-primary">
                  <Mail className="h-4 w-4 text-primary" />
                  {s.email}
                </a>
              ) : null}
              {s.website ? (
                <a
                  href={s.website.startsWith("http") ? s.website : `https://${s.website}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex gap-2 hover:text-primary"
                >
                  <Globe className="h-4 w-4 text-primary" />
                  {s.website}
                </a>
              ) : null}
            </div>
          </Panel>
        </aside>
      </div>
    </SchoolChrome>
  );
}

function CatalogSchoolPage({ s, preview = false }: { s: School; preview?: boolean }) {
  const [photo, setPhoto] = useState(0);
  const online = allClasses.filter((c) => s.subjects.includes(c.subject));
  return (
    <SchoolChrome preview={preview}>
      <div className="relative h-[46vh] min-h-[320px] overflow-hidden">
        <img
          src={s.img}
          alt={s.name}
          className="h-full w-full scale-105 object-cover animate-[float_12s_ease-in-out_infinite]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-deep via-deep/40 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 mx-auto max-w-7xl px-6 pb-8 text-deep-foreground">
          <div className="reveal in">
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${s.open ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground"}`}
            >
              {s.open ? "Registration Open" : "Registration Closed"}
            </span>
            <h1 className="mt-3 text-4xl font-extrabold md:text-5xl">{s.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-4 text-sm opacity-90">
              <span>{s.type}</span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-4 w-4" /> {s.city}
              </span>
              <span>
                ★ {s.rating} ({s.reviews} reviews)
              </span>
              <span>Since {s.established}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-7xl gap-6 px-6 py-10 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Panel title="Gallery">
            <img src={s.gallery[photo]} alt="" className="aspect-video w-full rounded-2xl object-cover transition-all duration-500" />
            <div className="mt-3 grid grid-cols-4 gap-3">
              {s.gallery.map((g, i) => (
                <button
                  key={i}
                  onClick={() => setPhoto(i)}
                  className={`overflow-hidden rounded-xl border-2 ${i === photo ? "border-primary" : "border-transparent"}`}
                >
                  <img src={g} alt="" className="aspect-video w-full object-cover transition-transform hover:scale-110" />
                </button>
              ))}
            </div>
          </Panel>
          <Panel title="About the school">
            <p className="text-muted-foreground">{s.about}</p>
          </Panel>
          <Panel title="Classes">
            <div className="divide-y">
              {s.classes.map((c) => (
                <div key={c.name} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <b>{c.name}</b>
                    <div className="text-sm text-muted-foreground">
                      Ages {c.ages} · {c.time}
                    </div>
                  </div>
                  <b className="text-primary">{c.fee}</b>
                </div>
              ))}
            </div>
          </Panel>
          <Panel title="Subjects">
            <div className="flex flex-wrap gap-2">
              {s.subjects.map((x) => (
                <Chip key={x}>{x}</Chip>
              ))}
            </div>
          </Panel>
          <Panel title="Facilities">
            <ul className="grid gap-2 sm:grid-cols-2">
              {s.facilities.map((f) => (
                <li key={f} className="flex items-center gap-2 text-sm">
                  <CheckCircle2 className="h-4 w-4 text-primary" />
                  {f}
                </li>
              ))}
            </ul>
          </Panel>
          {online.length > 0 && (
            <Panel title="Related online classes">
              <div className="grid gap-3 sm:grid-cols-2">
                {online.map((c) => (
                  <Link
                    key={c.slug}
                    to="/classes/$slug"
                    params={{ slug: c.slug }}
                    className="rounded-2xl border p-4 transition hover:-translate-y-1 hover:border-primary"
                  >
                    <b>{c.title}</b>
                    <div className="text-sm text-muted-foreground">
                      {c.teacher} · {c.price}
                    </div>
                  </Link>
                ))}
              </div>
            </Panel>
          )}
          <Panel title="Reviews">
            <Stars value={s.rating} reviews={s.reviews} />
            <div className="mt-4">
              <ReviewList items={s.reviewList} />
            </div>
          </Panel>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          <div className="reveal rounded-3xl border bg-card p-6 shadow-[var(--shadow-soft)]">
            <div className="text-sm text-muted-foreground">Fees</div>
            <div className="font-display text-3xl font-extrabold text-primary">{s.fees}</div>
            <div className="mt-4 space-y-2 text-sm">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" />
                {s.ages} · {s.capacity} places
              </div>
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-primary" />
                {s.days}
              </div>
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-primary" />
                {s.hours}
              </div>
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-primary" />
                {s.languages.join(", ")}
              </div>
            </div>
            <p className="mt-5 rounded-2xl border border-dashed bg-muted/40 p-4 text-sm text-muted-foreground">
              Sample catalogue listing — interest forms run on live school pages only.{" "}
              <Link to="/schools" className="font-semibold text-primary">
                Browse live schools
              </Link>
              .
            </p>
            {s.email ? (
              <a
                href={`mailto:${s.email}`}
                className="mt-2 block w-full rounded-full border py-3 text-center font-semibold transition hover:border-primary"
              >
                Message school
              </a>
            ) : null}
          </div>
          <Panel title="Address & contacts">
            <div className="space-y-3 text-sm">
              <div className="flex gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-primary" />
                {s.address}, {s.city} {s.postcode}
              </div>
              <a href={`tel:${s.phone}`} className="flex gap-2 hover:text-primary">
                <Phone className="h-4 w-4 text-primary" />
                {s.phone}
              </a>
              <a href={`mailto:${s.email}`} className="flex gap-2 hover:text-primary">
                <Mail className="h-4 w-4 text-primary" />
                {s.email}
              </a>
              <div className="flex gap-2">
                <MessageCircle className="h-4 w-4 text-primary" />
                WhatsApp {s.whatsapp}
              </div>
              <div className="flex gap-2">
                <Globe className="h-4 w-4 text-primary" />
                {s.website}
              </div>
            </div>
            <div className="pattern mt-4 grid h-40 place-items-center rounded-2xl bg-muted text-sm font-semibold text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-5 w-5 animate-bounce text-primary" /> {s.postcode}
              </span>
            </div>
          </Panel>
          <div className="rounded-3xl border border-dashed p-5 text-sm text-muted-foreground">
            Sample catalogue school. Open a live listing from{" "}
            <Link to="/schools" className="font-semibold text-primary">
              Schools
            </Link>{" "}
            to use <b>Claim this listing</b>.
          </div>
        </aside>
      </div>
    </SchoolChrome>
  );
}

export { SchoolPage as SchoolsSlugPage };
