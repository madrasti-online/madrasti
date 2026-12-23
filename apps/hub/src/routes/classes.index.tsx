import { createFileRoute, Link } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";

import { useQuery } from "@tanstack/react-query";
import { Clock, Users } from "lucide-react";
import { classes as catalogClasses } from "@/data/catalog";
import { PageShell } from "@/components/site/SiteHeader";
import { Chip } from "@/components/site/bits";
import { fetchCourses } from "@/lib/api";
import { readSearchParam } from "@/lib/teaching-catalog";

export const Route = createFileRoute("/classes/")({
  beforeLoad: async () => redirectLegacyPublic("/classes"),
});

function ClassesPage() {
  const subject = readSearchParam("subject");
  const language = readSearchParam("language");
  const { data, isLoading, isError } = useQuery({
    queryKey: ["directory-courses", subject, language],
    queryFn: () => {
      const params: { subject?: string; language?: string } = {};
      if (subject) params.subject = subject;
      if (language) params.language = language;
      return fetchCourses(params);
    },
    staleTime: 60_000,
  });

  const apiList = data ?? [];
  const live = apiList.map((c) => ({
    key: `api-${c.id}`,
    title: c.name,
    teacher: c.teacher_name || "School teacher",
    subject: c.year_label || "Class",
    level: c.school.name,
    time: c.school.city || "Local",
    seats: `${c.student_count}${c.capacity ? `/${c.capacity}` : ""} enrolled`,
    price: c.school.is_featured ? "Featured school" : "School class",
    featured: Boolean(c.school.is_featured),
    href: `/schools/${c.school.slug}` as const,
    slug: null as string | null,
  }));

  const catalog = catalogClasses.map((c) => ({
    key: c.slug,
    title: c.title,
    teacher: c.teacher,
    subject: c.subject,
    level: c.level,
    time: c.time,
    seats: c.seats,
    price: c.price,
    featured: false,
    href: null as string | null,
    slug: c.slug,
    img: c.img,
  }));

  const list = live.length > 0 || subject || language ? live : catalog;

  return (
    <PageShell>
      <div className="mx-auto max-w-7xl px-6 py-12">
        <h1 className="reveal text-4xl font-extrabold">Courses & classes</h1>
        <p className="mt-2 text-muted-foreground">
          {isLoading ? "Loading…" : `${list.length} courses`}
          {isError ? " · sample catalogue (API offline)" : live.length ? " · live from schools" : ""}
        </p>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {list.map((c, k) => {
            const inner = (
              <>
                {"img" in c && c.img ? (
                  <img src={c.img as string} alt="" className="h-36 w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                ) : (
                  <div className="flex h-36 items-center justify-center bg-gradient-to-br from-teal-50 to-emerald-100 text-3xl font-bold text-teal-800">
                    {c.title.slice(0, 1)}
                  </div>
                )}
                <div className="p-5">
                  <h2 className="font-display text-lg font-bold">
                    {c.title}
                    {c.featured ? (
                      <span className="ms-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800">Featured</span>
                    ) : null}
                  </h2>
                  <div className="text-sm text-muted-foreground">{c.teacher}</div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <Chip>{c.subject}</Chip>
                    <Chip>{c.level}</Chip>
                  </div>
                  <div className="mt-3 space-y-1 text-sm text-muted-foreground">
                    <div className="flex gap-1.5">
                      <Clock className="h-3.5 w-3.5" />
                      {c.time}
                    </div>
                    <div className="flex gap-1.5">
                      <Users className="h-3.5 w-3.5" />
                      {c.seats}
                    </div>
                  </div>
                  <b className="mt-3 block text-primary">{c.price}</b>
                </div>
              </>
            );
            const cls =
              "reveal group overflow-hidden rounded-3xl border bg-card transition-all duration-500 hover:-translate-y-1.5 hover:shadow-[var(--shadow-soft)]";
            if (c.slug) {
              return (
                <Link key={c.key} to="/classes/$slug" params={{ slug: c.slug }} className={cls} style={{ transitionDelay: `${k * 80}ms` }}>
                  {inner}
                </Link>
              );
            }
            return (
              <Link key={c.key} to="/schools/$slug" params={{ slug: c.href!.replace("/schools/", "") }} className={cls} style={{ transitionDelay: `${k * 80}ms` }}>
                {inner}
              </Link>
            );
          })}
        </div>
      </div>
    </PageShell>
  );
}

export { ClassesPage as ClassesIndexPage };
