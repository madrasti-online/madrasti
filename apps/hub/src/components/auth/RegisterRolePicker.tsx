import { GraduationCap, School, Users } from "lucide-react";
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

export function RegisterRolePicker({
  current,
  size = "lg",
}: {
  current?: RegisterRole;
  size?: "lg" | "md";
}) {
  const lp = useLocalePath();
  const { t } = useLang();
  const label = (key: string, fallback: string) => {
    const value = t(key);
    return value && value !== key ? value : fallback;
  };
  const large = size === "lg";

  return (
    <div className={`grid gap-4 ${large ? "md:grid-cols-3" : "sm:grid-cols-3"}`}>
      {OPTIONS.map((option) => {
        const active = option.id === current;
        const Icon = option.icon;
        return (
          <a
            key={option.id}
            href={lp(option.path)}
            aria-current={active ? "page" : undefined}
            className={`group flex flex-col rounded-[1.75rem] border bg-card text-start shadow-[var(--shadow-soft)] transition hover:-translate-y-1 hover:border-primary ${
              large ? "min-h-72 p-8" : "min-h-40 p-4"
            } ${active ? "border-primary ring-2 ring-primary/20" : ""}`}
          >
            <span
              className={`grid place-items-center rounded-2xl ${
                large ? "h-16 w-16" : "h-11 w-11"
              } ${active ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary"}`}
            >
              <Icon className={large ? "h-8 w-8" : "h-5 w-5"} />
            </span>
            <span className={`mt-5 font-extrabold ${large ? "text-3xl" : "text-lg"}`}>
              {label(option.titleKey, option.title)}
            </span>
            <span className={`mt-2 text-muted-foreground ${large ? "text-base leading-7" : "text-xs leading-5"}`}>
              {label(option.blurbKey, option.blurb)}
            </span>
            <span className="mt-auto pt-4 text-sm font-semibold text-primary">
              {label("register.continue", "Continue")}
            </span>
          </a>
        );
      })}
    </div>
  );
}
