import { Link } from "@tanstack/react-router";
import { ClipboardList, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLang } from "@/lib/i18n";

export function TutorArabicLevel() {
  const { lang } = useLang();
  const isAr = lang === "ar";
  const title = isAr ? "اكتشف مستوى طفلك في اللغة العربية" : "Discover Your Child’s Arabic Level";
  const body = isAr
    ? "شارك هذا التقييم المجاني مع أولياء الأمور لفهم مستوى طفلهم في العربية كلغة ثانية أو تراثية، ثم بناء مسار تعلّم مناسب معك كمعلم."
    : "Share this free placement assessment with parents to understand a child’s Arabic level as a second or heritage language, then build a suited learning path with you as their tutor.";

  return (
    <div className="mx-auto max-w-3xl space-y-6" dir={isAr ? "rtl" : "ltr"}>
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-primary">{isAr ? "المعلمون" : "Tutors"}</p>
        <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">{body}</p>
      </div>

      <div className="rounded-2xl border bg-card p-6 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
            <ClipboardList className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1 space-y-4">
            <p className="text-sm leading-relaxed text-muted-foreground">
              {isAr
                ? "التقييم عام ويمكن فتحه بدون تسجيل دخول. استخدم الرابط أدناه أو افتح الصفحة لتجربته."
                : "The assessment is public and works without signing in. Use the link below or open the page to try it."}
            </p>
            <div className="flex flex-wrap gap-3">
              <Button asChild className="rounded-full">
                <Link to="/self-study/assessment">
                  {title}
                  <ExternalLink className="ms-1 h-4 w-4" />
                </Link>
              </Button>
              <Button
                type="button"
                variant="outline"
                className="rounded-full"
                onClick={async () => {
                  const url = `${window.location.origin}/self-study/assessment`;
                  try {
                    await navigator.clipboard.writeText(url);
                  } catch {
                    /* ignore */
                  }
                }}
              >
                {isAr ? "نسخ الرابط" : "Copy link"}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
