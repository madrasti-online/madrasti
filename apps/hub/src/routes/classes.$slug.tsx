import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";

import { BadgeCheck, CalendarDays, CheckCircle2, Clock, Globe, Layers, Users } from "lucide-react";
import { findClass, findTutor, type ClassItem, type Tutor } from "@/data/catalog";
import { PageShell } from "@/components/site/SiteHeader";
import { Chip, Initials, NotFoundBlock, Panel, ReviewList, Stars } from "@/components/site/bits";

export type ClassPageData = { item: ClassItem; tutor: Tutor };

export async function loadClassSlug(slug: string): Promise<ClassPageData> {
  const item = findClass(slug);
  if (!item) throw notFound();
  const tutor = findTutor(item.tutorSlug);
  if (!tutor) throw notFound();
  return { item, tutor };
}

export const Route = createFileRoute("/classes/$slug")({
  beforeLoad: async ({ params }) => redirectLegacyPublic(`/classes/${params.slug}`),
});

function ClassPage({ data }: { data: ClassPageData }) {
  const { item: c, tutor } = data;
  return (
    <PageShell>
      <div className="relative h-[40vh] min-h-[280px] overflow-hidden">
        <img src={c.img} alt={c.title} className="h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-deep via-deep/50 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 mx-auto max-w-7xl px-6 pb-8 text-deep-foreground">
          <div className="flex flex-wrap gap-2">
            {[c.subject, c.audience, c.level, c.format].map((x) => (
              <span key={x} className="rounded-full bg-deep-foreground/15 px-3 py-1 text-xs font-bold backdrop-blur">
                {x}
              </span>
            ))}
          </div>
          <h1 className="mt-3 text-4xl font-extrabold md:text-5xl">{c.title}</h1>
        </div>
      </div>
      <div className="mx-auto grid max-w-7xl gap-6 px-6 py-10 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Panel title="About this class">
            <p className="text-muted-foreground">{c.description}</p>
          </Panel>
          <Panel title="What students will learn">
            <ul className="space-y-2">
              {c.outcomes.map((o) => (
                <li key={o} className="flex gap-2">
                  <CheckCircle2 className="h-5 w-5 text-primary" />
                  {o}
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Requirements">
            <ul className="list-disc space-y-1 ps-5 text-muted-foreground">
              {c.requirements.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </Panel>
          <Panel title="Included">
            <div className="flex flex-wrap gap-2">
              {c.features.map((f) => (
                <Chip key={f}>{f}</Chip>
              ))}
            </div>
          </Panel>
          <Panel title="Your teacher">
            <Link
              to="/tutors/$slug"
              params={{ slug: tutor.slug }}
              className="flex items-center gap-4 rounded-2xl border p-4 transition hover:border-primary"
            >
              <Initials name={tutor.name} className="h-16 w-16 text-lg" />
              <div>
                <div className="flex items-center gap-1 font-bold">
                  {tutor.name} <BadgeCheck className="h-4 w-4 text-primary" />
                </div>
                <div className="text-sm text-muted-foreground">{tutor.headline}</div>
                <Stars value={tutor.rating} reviews={tutor.reviews} />
              </div>
            </Link>
          </Panel>
          <Panel title="Reviews">
            <ReviewList items={c.reviewList} />
          </Panel>
        </div>
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="reveal rounded-3xl border bg-card p-6 shadow-[var(--shadow-soft)]">
            <div className="font-display text-3xl font-extrabold text-primary">{c.price}</div>
            <div className="mt-1 text-sm font-semibold text-accent-foreground">{c.seats}</div>
            <div className="mt-4 space-y-2 text-sm">
              <div className="flex gap-2">
                <CalendarDays className="h-4 w-4 text-primary" />
                {c.time} · starts {c.startDate}
              </div>
              <div className="flex gap-2">
                <Clock className="h-4 w-4 text-primary" />
                {c.duration} per lesson
              </div>
              <div className="flex gap-2">
                <Layers className="h-4 w-4 text-primary" />
                {c.lessons} lessons
              </div>
              <div className="flex gap-2">
                <Globe className="h-4 w-4 text-primary" />
                {c.language}
              </div>
              <div className="flex gap-2">
                <Users className="h-4 w-4 text-primary" />
                {c.format} · {c.audience}
              </div>
            </div>
            <Link
              to="/tutors/$slug"
              params={{ slug: tutor.slug }}
              className="mt-5 block w-full rounded-full bg-primary py-3 text-center font-semibold text-primary-foreground transition hover:-translate-y-0.5"
            >
              View tutor / book
            </Link>
            <p className="mt-3 text-xs text-muted-foreground">
              Sample catalogue class. Live school classes open enrolment from the school page.
            </p>
          </div>
        </aside>
      </div>
    </PageShell>
  );
}

export { ClassPage as ClassesSlugPage };
