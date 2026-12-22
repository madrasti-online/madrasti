import { ArrowRight, GraduationCap, School, Users } from "lucide-react";
import { useLocalePath } from "@/lib/locale-link";
import { useLang } from "@/lib/i18n";

export type RegisterRole = "school" | "tutor" | "family";

const OPTIONS: {
  id: RegisterRole;
  path: string;
  titleKey: string;
  title: string;
  blurbKey: string;
  blurb: string;
  icon: typeof School;
}[] = [
  {
    id: "school",
    path: "/register/school",
    titleKey: "register.role_school",
    title: "School",
    blurbKey: "register.role_school_blurb",
    blurb: "For schools managing students, staff, classes, and families.",
    icon: School,
  },
  {
    id: "tutor",
    path: "/register/tutor",
    titleKey: "register.role_tutor",
    title: "Tutor",
    blurbKey: "register.role_tutor_blurb",
    blurb: "For teachers who offer lessons and manage their students.",
    icon: GraduationCap,
  },
  {
    id: "family",
    path: "/auth?mode=register",
    titleKey: "register.role_family",
    title: "Student / Parent",
    blurbKey: "register.role_family_blurb",
    blurb: "For parents and students joining lessons and following progress.",
    icon: Users,
  },
];

export function RegisterRolePicker() {
  const lp = useLocalePath();
  const { t } = useLang();
  const label = (key: string, fallback: string) => {
    const value = t(key);
    return value && value !== key ? value : fallback;
  };

  return (
    <div className="grid gap-4">
      {OPTIONS.map((option) => {
        const Icon = option.icon;
        return (
          <a
            key={option.id}
            href={lp(option.path)}
            className="group flex items-center gap-5 rounded-[1.75rem] border bg-card p-5 text-start shadow-[var(--shadow-soft)] transition hover:-translate-y-1 hover:border-primary sm:p-6"
          >
            <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-primary-foreground">
              <Icon className="h-8 w-8" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-2xl font-extrabold tracking-tight sm:text-3xl">
                {label(option.titleKey, option.title)}
              </span>
              <span className="mt-1 block text-sm leading-6 text-muted-foreground sm:text-base">
                {label(option.blurbKey, option.blurb)}
              </span>
            </span>
            <span className="hidden items-center gap-1 text-sm font-semibold text-primary sm:inline-flex">
              {label("register.continue", "Continue")}
              <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
            </span>
          </a>
        );
      })}
    </div>
  );
}
