import { useLocalePath } from "@/lib/locale-link";

export type RegisterRole = "school" | "tutor" | "family";

const OPTIONS: { id: RegisterRole; label: string; path: string }[] = [
  { id: "school", label: "School", path: "/register/school" },
  { id: "tutor", label: "Tutor", path: "/register/tutor" },
  { id: "family", label: "Parent/Student", path: "/auth?mode=register" },
];

export function RegisterRolePicker({ current }: { current: RegisterRole }) {
  const lp = useLocalePath();
  return (
    <div className="mb-4 grid grid-cols-3 gap-2">
      {OPTIONS.map((option) => {
        const active = option.id === current;
        return (
          <a
            key={option.id}
            href={lp(option.path)}
            className={`rounded-xl border py-2 text-center text-sm font-semibold transition ${
              active ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary"
            }`}
          >
            {option.label}
          </a>
        );
      })}
    </div>
  );
}
