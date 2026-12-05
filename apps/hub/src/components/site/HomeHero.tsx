import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowRight, BookOpen, ClipboardList, GraduationCap, Smartphone, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLang } from "@/lib/i18n";
import { selfStudyApi } from "@/lib/self-study-api";
import logo from "@/assets/madrasti-logo.png.asset.json";
import classroom from "@/assets/madrasti-hero-classroom.jpg";

export function HomeHero() {
  const { t, lang } = useLang();
  const isAr = lang === "ar";
  const ssStatus = useQuery({
    queryKey: ["self-study-public-status"],
    queryFn: () => selfStudyApi.publicStatus(),
    retry: false,
    staleTime: 60_000,
  });
  const showAssessment = Boolean(
    ssStatus.data?.module_enabled && ssStatus.data?.public_assessment_enabled,
  );
  const assessmentCta = isAr ? "اكتشف مستوى طفلك في اللغة العربية" : "Discover Your Child’s Arabic Level";
  return (
    <section className="home-hero relative isolate overflow-hidden" aria-labelledby="home-hero-title">
      <img src={classroom} alt={t("Learning. Belonging. Growing.")} width={1920} height={1024} fetchPriority="high" className="home-hero-photo absolute inset-0 h-full w-full object-cover" />
      <div className="home-hero-content relative mx-auto flex w-full max-w-7xl flex-col justify-center px-6 lg:px-10">
        <div className="home-hero-copy max-w-lg">
          <div className="hero-enter mb-6">
            <img src={logo.url} alt="مدرستي" className="h-16 w-auto object-contain sm:h-20" width={240} height={80} />
          </div>
          <p className="hero-enter mb-5 flex items-center gap-2 text-xs font-semibold uppercase tracking-normal text-primary"><Sparkles className="h-4 w-4" /> {t("Big dreams start here")}</p>
          <h1 id="home-hero-title" className="hero-enter hero-brand font-display font-extrabold text-foreground">Madrasti<span className="text-primary">.online</span></h1>
          <p className="hero-enter hero-promise mt-4 font-display font-bold leading-tight text-foreground">{t("Little learners.")}<br /><span className="hero-underline relative inline-block">{t("Limitless futures.")}</span></p>
          <p className="hero-enter mt-5 max-w-sm text-base leading-relaxed text-muted-foreground">{t("Find their perfect school, an inspiring tutor, or a new passion. A world of learning, close to home.")}</p>
          <div className="hero-enter mt-7 flex flex-wrap items-center gap-3">
            {showAssessment ? (
              <Button asChild size="lg" className="h-12 rounded-full px-6 font-semibold shadow-[var(--shadow-soft)]">
                <Link to="/self-study/assessment">
                  <ClipboardList /> {assessmentCta}
                </Link>
              </Button>
            ) : (
              <Button asChild size="lg" className="h-12 rounded-full px-6 font-semibold shadow-[var(--shadow-soft)]"><a href="#search">{t("Find your next adventure")} <ArrowRight /></a></Button>
            )}
            <Button asChild variant="outline" size="lg" className="h-12 rounded-full border-primary/20 bg-card/80 px-5"><Link to="/parent-app"><Smartphone /> {t("Parent app")}</Link></Button>
          </div>
          <div className="hero-enter mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold text-primary">
            <span className="flex items-center gap-1.5"><BookOpen className="h-4 w-4" /> {t("Quran & Arabic")}</span>
            <span className="flex items-center gap-1.5"><GraduationCap className="h-4 w-4" /> {t("Schools, tutors & more")}</span>
          </div>
        </div>
      </div>
      <div className="hero-photo-caption absolute bottom-8 end-8 hidden items-center gap-3 rounded-lg border border-card/70 bg-card/95 px-4 py-3 shadow-[var(--shadow-soft)] lg:flex">
        <span className="grid h-10 w-10 place-items-center rounded-full bg-accent text-accent-foreground"><BookOpen className="h-5 w-5" /></span>
        <div><p className="font-display text-sm font-bold">{t("Learning. Belonging. Growing.")}</p><p className="mt-0.5 text-xs text-muted-foreground">{t("Their next chapter starts with you.")}</p></div>
      </div>
      <a href="#search" aria-label={t("Explore learning options")} className="absolute bottom-6 start-6 hidden h-9 w-9 items-center justify-center rounded-full border border-primary/20 text-primary xl:flex"><ArrowDown className="h-4 w-4" /></a>
    </section>
  );
}
