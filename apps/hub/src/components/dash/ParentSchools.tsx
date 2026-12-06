import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Building2, ExternalLink, Globe, Mail, MapPin, Phone, RefreshCw, Trophy, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { TutorMessageButton } from "@/components/dash/TutorMessageButton";
import { mediaUrl } from "@/lib/api";
import { tx, useLang } from "@/lib/i18n";
import { ft } from "@/lib/tutor-tools-api";

type School = {
  id: number;
  name: string;
  name_ar?: string | null;
  slug: string;
  city?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  logo_url?: string | null;
  description?: string | null;
  description_ar?: string | null;
  children: { id: number; name: string; year_label?: string | null; status?: string | null }[];
  activities_open: number;
};

/** Parent “My schools”: cards, and a detail panel with the school’s contact details and page. */
export function ParentSchools() {
  const { lang } = useLang();
  const isAr = lang === "ar";
  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setSchools(await ft<School[]>("/parent/schools"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Load failed", "تعذّر التحميل"));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const nameOf = (s: School) => (isAr && s.name_ar) || s.name;
  const current = schools.find((s) => s.id === openId) ?? null;

  const row = (icon: React.ReactNode, label: string, value: React.ReactNode) => (
    <div className="flex items-start gap-3 rounded-xl border bg-background px-3 py-2.5">
      <span className="mt-0.5 text-primary">{icon}</span>
      <div className="min-w-0">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="break-words text-sm font-medium">{value}</div>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-5" dir={isAr ? "rtl" : "ltr"}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">{tx("My schools", "مدارسي")}</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            {tx(
              "The schools your children attend. Open a school to see how to contact it, read about it and see its activities.",
              "المدارس التي يدرس فيها أطفالك. افتح المدرسة لتعرف كيف تتواصل معها وتقرأ عنها وتشاهد أنشطتها.",
            )}
          </p>
        </div>
        <Button variant="outline" onClick={() => void load()}>
          <RefreshCw className="h-4 w-4" /> {tx("Refresh", "تحديث")}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {schools.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setOpenId(s.id)}
            className="group flex flex-col gap-3 rounded-2xl border bg-card p-4 text-start shadow-sm transition hover:-translate-y-0.5 hover:border-primary hover:shadow-md"
          >
            <div className="flex items-center gap-3">
              <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-primary/10 text-primary">
                {mediaUrl(s.logo_url ?? null) ? (
                  <img src={mediaUrl(s.logo_url ?? null)!} alt="" className="h-full w-full object-cover" />
                ) : (
                  <Building2 className="h-6 w-6" />
                )}
              </span>
              <div className="min-w-0">
                <div className="truncate text-lg font-bold">{nameOf(s)}</div>
                <div className="text-sm text-muted-foreground">{s.city || "—"}</div>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {s.children.map((c) => (
                <span key={c.id} className="rounded-full border bg-background px-2.5 py-0.5 text-xs font-medium">
                  {c.name}
                </span>
              ))}
            </div>
            <div className="mt-auto flex items-center justify-between gap-2 text-sm">
              {s.activities_open ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                  <Trophy className="h-3.5 w-3.5" /> {s.activities_open} {tx("activities open", "نشاط متاح")}
                </span>
              ) : (
                <span />
              )}
              <span className="font-semibold text-primary">{tx("Open", "فتح")} →</span>
            </div>
          </button>
        ))}
        {!schools.length ? (
          <div className="rounded-2xl border bg-card p-8 text-center text-sm text-muted-foreground sm:col-span-2">
            {loading
              ? tx("Loading…", "جارٍ التحميل…")
              : tx(
                  "No schools linked yet. Ask your school for its join QR code to link your children.",
                  "لا توجد مدارس مرتبطة بعد. اطلب من مدرستك رمز الانضمام (QR) لربط أطفالك.",
                )}
          </div>
        ) : null}
      </div>

      <Sheet open={!!current} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent side={isAr ? "left" : "right"} className="flex w-full flex-col gap-4 overflow-y-auto p-5 sm:max-w-lg">
          {current ? (
            <>
              <SheetHeader className="text-start">
                <SheetTitle className="text-xl">{nameOf(current)}</SheetTitle>
                <p className="text-sm text-muted-foreground">{current.city || ""}</p>
              </SheetHeader>

              {(isAr ? current.description_ar || current.description : current.description || current.description_ar) ? (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {isAr ? current.description_ar || current.description : current.description || current.description_ar}
                </p>
              ) : null}

              <section className="space-y-2">
                <h3 className="text-sm font-semibold">{tx("Contact the school", "تواصل مع المدرسة")}</h3>
                {current.phone
                  ? row(
                      <Phone className="h-4 w-4" />,
                      tx("Phone", "الهاتف"),
                      <a href={`tel:${current.phone}`} dir="ltr" className="text-primary underline-offset-2 hover:underline">
                        {current.phone}
                      </a>,
                    )
                  : null}
                {current.email
                  ? row(
                      <Mail className="h-4 w-4" />,
                      tx("Email", "البريد الإلكتروني"),
                      <a href={`mailto:${current.email}`} dir="ltr" className="text-primary underline-offset-2 hover:underline">
                        {current.email}
                      </a>,
                    )
                  : null}
                {current.website
                  ? row(
                      <Globe className="h-4 w-4" />,
                      tx("Website", "الموقع الإلكتروني"),
                      <a
                        href={/^https?:/i.test(current.website) ? current.website : `https://${current.website}`}
                        target="_blank"
                        rel="noreferrer"
                        dir="ltr"
                        className="text-primary underline-offset-2 hover:underline"
                      >
                        {current.website}
                      </a>,
                    )
                  : null}
                {current.address || current.city
                  ? row(
                      <MapPin className="h-4 w-4" />,
                      tx("Address", "العنوان"),
                      <>
                        {[current.address, current.city].filter(Boolean).join(", ")}
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([nameOf(current), current.address, current.city].filter(Boolean).join(" "))}`}
                          target="_blank"
                          rel="noreferrer"
                          className="ms-2 text-xs text-primary underline-offset-2 hover:underline"
                        >
                          {tx("Map", "الخريطة")}
                        </a>
                      </>,
                    )
                  : null}
                {!current.phone && !current.email && !current.website && !current.address ? (
                  <p className="text-sm text-muted-foreground">
                    {tx("This school has not added contact details yet. You can still send a message below.", "لم تضف هذه المدرسة بيانات التواصل بعد. يمكنك مع ذلك إرسال رسالة من الأسفل.")}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2 pt-1">
                  {current.email ? (
                    <TutorMessageButton
                      email={current.email}
                      size="default"
                      label={tx("Message the school", "راسل المدرسة")}
                      heading={`${tx("Message", "رسالة إلى")} ${nameOf(current)}`}
                      defaultSubject={tx("Message from a parent", "رسالة من ولي أمر")}
                      studentName={current.children[0]?.name ?? null}
                    />
                  ) : null}
                  {current.phone ? (
                    <Button asChild variant="outline">
                      <a href={`tel:${current.phone}`}>
                        <Phone className="h-4 w-4" /> {tx("Call", "اتصال")}
                      </a>
                    </Button>
                  ) : null}
                </div>
              </section>

              <section className="space-y-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <Users className="h-4 w-4 text-primary" /> {tx("Your children here", "أطفالك في هذه المدرسة")}
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {current.children.map((c) => (
                    <span key={c.id} className="rounded-full border bg-background px-3 py-1 text-sm">
                      {c.name}
                      {c.year_label ? <span className="text-muted-foreground"> · {c.year_label}</span> : null}
                    </span>
                  ))}
                </div>
              </section>

              <div className="mt-auto flex flex-col gap-2">
                <Button asChild>
                  <Link to="/dashboard/$page" params={{ page: "activities" }}>
                    <Trophy className="h-4 w-4" /> {tx("Clubs & activities", "الأندية والأنشطة")}
                    {current.activities_open ? ` (${current.activities_open})` : ""}
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link to="/schools/$slug" params={{ slug: current.slug }}>
                    <ExternalLink className="h-4 w-4" /> {tx("Open the school page", "افتح صفحة المدرسة")}
                  </Link>
                </Button>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
