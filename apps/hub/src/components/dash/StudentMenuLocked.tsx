import { Link } from "@tanstack/react-router";
import { useLang } from "@/lib/i18n";
import { SELF_STUDY_PAGE_IDS } from "@/lib/student-menu";

/** Shown when a student opens a menu page their account is not entitled to (direct link). */
export function StudentMenuLocked({ page }: { page: string }) {
  const { lang } = useLang();
  const isAr = lang === "ar";
  const selfStudy = SELF_STUDY_PAGE_IDS.has(page);
  const title = selfStudy
    ? isAr
      ? "هذا القسم ضمن التعلم الذاتي"
      : "This area is part of Self-study learning"
    : isAr
      ? "هذا القسم لطلاب المدرسة"
      : "This area is for school-linked students";
  const body = selfStudy
    ? isAr
      ? "حسابك غير مشترك في هذا المسار. اشترك في التعلم الذاتي (القرآن أو العربية) لتفعيله."
      : "Your account does not have this subscription. Subscribe to Self-study learning (Quran or Arabic) to unlock it."
    : isAr
      ? "حسابك غير مرتبط بمدرسة. اربط حسابك بمدرستك لترى واجباتها هنا."
      : "Your account is not linked to a school. Link your account to your school to see its homework here.";
  return (
    <section className="mx-auto max-w-lg rounded-2xl border bg-card p-6" dir={isAr ? "rtl" : "ltr"}>
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{body}</p>
      <Link to="/dashboard/$page" params={{ page: "home" }} search={{}} className="mt-4 inline-block text-primary">
        {isAr ? "العودة للرئيسية" : "Back to home"}
      </Link>
    </section>
  );
}
