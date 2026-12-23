import { useMemo, useState } from "react";
import { GraduationCap, School, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { LocaleLink } from "@/components/site/LocaleLink";
import { useLang } from "@/lib/i18n";

export type PricingRate = {
  code: string;
  name: string;
  description: string;
  price_gbp: number;
  unit: string;
};

type Audience = "student" | "tutor" | "school";

const CORE_BANDS = [
  { code: "core_100", max: 100, labelKey: "pricing.band_100", label: "Up to 100" },
  { code: "core_200", max: 200, labelKey: "pricing.band_200", label: "101 to 200" },
  { code: "core_300", max: 300, labelKey: "pricing.band_300", label: "201 to 300" },
  { code: "core_500", max: 500, labelKey: "pricing.band_500", label: "301 to 500" },
  { code: "core_501", max: null, labelKey: "pricing.band_501", label: "501 or more" },
] as const;

const FALLBACK: Record<string, number> = {
  listing: 0,
  core_100: 99,
  core_200: 170,
  core_300: 250,
  core_500: 350,
  core_501: 450,
  interactive_learning: 150,
  live_class_hour: 4,
  arabic_hour: 7,
  recording_hour: 7,
};

function money(value: number) {
  return `£${value.toFixed(2)}`;
}

function bandForStudents(count: number) {
  const n = Math.max(0, Math.floor(count));
  if (n <= 100) return "core_100";
  if (n <= 200) return "core_200";
  if (n <= 300) return "core_300";
  if (n <= 500) return "core_500";
  return "core_501";
}

export function PricingWizard({
  rates,
  commissionPercent,
}: {
  rates: PricingRate[];
  commissionPercent: number;
}) {
  const { t } = useLang();
  const label = (key: string, fallback: string) => (t(key) !== key ? t(key) : fallback);
  const price = (code: string) => {
    const row = rates.find((rate) => rate.code === code);
    return Number(row?.price_gbp ?? FALLBACK[code] ?? 0);
  };

  const [step, setStep] = useState(0);
  const [audience, setAudience] = useState<Audience | null>(null);
  const [students, setStudents] = useState(80);
  const [interactive, setInteractive] = useState(false);
  const [live, setLive] = useState(false);
  const [liveHours, setLiveHours] = useState(8);
  const [arabicHours, setArabicHours] = useState(4);
  const [recordingHours, setRecordingHours] = useState(0);
  const [lessonPrice, setLessonPrice] = useState(20);
  const [lessonHours, setLessonHours] = useState(8);

  const band = bandForStudents(students);
  const corePrice = price(band);
  const interactivePrice = interactive ? price("interactive_learning") : 0;
  const yearlyTotal = corePrice + interactivePrice;
  const liveEstimate = live ? Math.max(0, liveHours) * price("live_class_hour") : 0;
  const studentTotal = Math.max(0, arabicHours) * price("arabic_hour") + Math.max(0, recordingHours) * price("recording_hour");
  const familyPays = Math.max(0, lessonPrice) * Math.max(0, lessonHours);
  const commission = (familyPays * Math.max(0, commissionPercent)) / 100;
  const tutorKeeps = familyPays - commission;

  const steps = [
    label("pricing.step_who", "Who"),
    label("pricing.step_details", "Details"),
    label("pricing.step_total", "Total"),
  ];

  const audiences = useMemo(
    () =>
      [
        {
          id: "student" as const,
          icon: Users,
          title: label("pricing.who_student", "Student"),
          blurb: label("pricing.who_student_blurb", "Self-study Arabic and Quran at home."),
        },
        {
          id: "tutor" as const,
          icon: GraduationCap,
          title: label("pricing.who_tutor", "Tutor"),
          blurb: label("pricing.who_tutor_blurb", "Teach lessons. You set the price."),
        },
        {
          id: "school" as const,
          icon: School,
          title: label("pricing.who_school", "School"),
          blurb: label("pricing.who_school_blurb", "Core follows the number of active students."),
        },
      ],
    [t],
  );

  const choose = (next: Audience) => {
    setAudience(next);
    setStep(1);
  };

  return (
    <div className="mt-8">
      <ol className="flex flex-wrap gap-2">
        {steps.map((name, index) => (
          <li
            key={name}
            className={`rounded-full px-3 py-1 text-sm font-semibold ${
              index === step ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
            }`}
          >
            {index + 1}. {name}
          </li>
        ))}
      </ol>

      {step === 0 ? (
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {audiences.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => choose(item.id)}
                className="rounded-[1.75rem] border bg-card p-6 text-start shadow-[var(--shadow-soft)] transition hover:-translate-y-0.5 hover:border-primary"
              >
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                  <Icon className="h-6 w-6" />
                </span>
                <span className="mt-4 block text-2xl font-extrabold tracking-tight">{item.title}</span>
                <span className="mt-2 block text-sm leading-6 text-muted-foreground">{item.blurb}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {step === 1 && audience === "school" ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="space-y-6">
            <section className="rounded-[1.75rem] border bg-card p-6">
              <h2 className="text-2xl font-extrabold">{label("pricing.students_q", "How many active students?")}</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {label("pricing.students_help", "Core is the yearly school plan. The price follows active students.")}
              </p>
              <label className="mt-4 block text-sm font-medium">
                {label("pricing.students_col", "Active students")}
                <input
                  className="mt-2 w-full rounded-xl border px-3 py-3 text-lg"
                  type="number"
                  min="0"
                  value={students}
                  onChange={(e) => setStudents(Number(e.target.value))}
                />
              </label>
              <p className="mt-3 text-sm">
                {label("pricing.your_core", "Your Core price")}: <strong>{money(corePrice)}</strong>{" "}
                {label("pricing.per_year", "per year")}
              </p>
            </section>

            <section className="overflow-hidden rounded-[1.75rem] border bg-card">
              <div className="border-b px-6 py-4">
                <h2 className="text-xl font-extrabold">{label("pricing.core", "Core")}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {label(
                    "pricing.core_includes",
                    "Core includes the school app, families, classes, staff, messages, Quran, fees, safeguarding, and HR.",
                  )}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {label("pricing.free_listing", "Website listing and announcements stay free.")}
                </p>
              </div>
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-start">
                  <tr>
                    <th className="px-6 py-3 font-semibold">{label("pricing.students_col", "Active students")}</th>
                    <th className="px-6 py-3 font-semibold">{label("pricing.price_col", "Core per year")}</th>
                  </tr>
                </thead>
                <tbody>
                  {CORE_BANDS.map((row) => (
                    <tr key={row.code} className={row.code === band ? "bg-primary/10" : ""}>
                      <td className="px-6 py-3">{label(row.labelKey, row.label)}</td>
                      <td className="px-6 py-3 font-semibold">{money(price(row.code))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="space-y-4 rounded-[1.75rem] border bg-card p-6">
              <h2 className="text-xl font-extrabold">{label("pricing.addons", "Add-ons")}</h2>
              <label className="flex items-center justify-between gap-4">
                <span>
                  <span className="block font-semibold">{label("pricing.interactive", "Interactive learning")}</span>
                  <span className="block text-sm text-muted-foreground">
                    {label("pricing.interactive_blurb", "Learning library, homework builder, and student reports.")}{" "}
                    {money(price("interactive_learning"))} {label("pricing.per_year", "per year")}
                  </span>
                </span>
                <Switch checked={interactive} onCheckedChange={setInteractive} />
              </label>
              <label className="flex items-center justify-between gap-4">
                <span>
                  <span className="block font-semibold">{label("pricing.live", "Live classroom")}</span>
                  <span className="block text-sm text-muted-foreground">
                    {label("pricing.live_blurb", "Invoiced at the end of the month. A started hour counts as one hour.")}{" "}
                    {money(price("live_class_hour"))} {label("pricing.per_hour", "per hour")}
                  </span>
                </span>
                <Switch checked={live} onCheckedChange={setLive} />
              </label>
              {live ? (
                <label className="block text-sm font-medium">
                  {label("pricing.live_hours", "Live hours this month")}
                  <input
                    className="mt-2 w-32 rounded-xl border px-3 py-2"
                    type="number"
                    min="0"
                    value={liveHours}
                    onChange={(e) => setLiveHours(Number(e.target.value))}
                  />
                </label>
              ) : null}
            </section>
          </div>
          <TotalCard
            title={label("pricing.yearly_total", "Yearly total")}
            amount={yearlyTotal}
            note={
              live
                ? `${label("pricing.live_estimate", "Estimated live classroom this month")}: ${money(liveEstimate)}`
                : label("pricing.free_listing", "Website listing and announcements stay free.")
            }
          />
        </div>
      ) : null}

      {step === 1 && audience === "student" ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <section className="space-y-4 rounded-[1.75rem] border bg-card p-6">
            <h2 className="text-2xl font-extrabold">{label("pricing.student_q", "What does the student need?")}</h2>
            <div className="rounded-2xl bg-muted/60 p-4">
              <p className="font-semibold">{label("pricing.quran_free", "Quran self-study")}</p>
              <p className="text-sm text-muted-foreground">{label("pricing.free", "Free")}</p>
            </div>
            <label className="block text-sm font-medium">
              {label("pricing.arabic_hours", "Arabic self-study hours")} · {money(price("arabic_hour"))}{" "}
              {label("pricing.per_hour", "per hour")}
              <input
                className="mt-2 w-32 rounded-xl border px-3 py-2"
                type="number"
                min="0"
                value={arabicHours}
                onChange={(e) => setArabicHours(Number(e.target.value))}
              />
            </label>
            <label className="block text-sm font-medium">
              {label("pricing.recording_hours", "Quran recording hours")} · {money(price("recording_hour"))}{" "}
              {label("pricing.per_hour", "per hour")}
              <input
                className="mt-2 w-32 rounded-xl border px-3 py-2"
                type="number"
                min="0"
                value={recordingHours}
                onChange={(e) => setRecordingHours(Number(e.target.value))}
              />
            </label>
          </section>
          <TotalCard title={label("pricing.prepaid_total", "Prepaid total")} amount={studentTotal} />
        </div>
      ) : null}

      {step === 1 && audience === "tutor" ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <section className="space-y-4 rounded-[1.75rem] border bg-card p-6">
            <h2 className="text-2xl font-extrabold">{label("pricing.tutor_q", "What do you charge for a lesson?")}</h2>
            <p className="text-sm text-muted-foreground">{label("pricing.tutor_join", "Joining as a tutor is free.")}</p>
            <label className="block text-sm font-medium">
              {label("pricing.tutor_q", "What do you charge for a lesson?")}
              <input
                className="mt-2 w-40 rounded-xl border px-3 py-2"
                type="number"
                min="0"
                step="0.01"
                value={lessonPrice}
                onChange={(e) => setLessonPrice(Number(e.target.value))}
              />
            </label>
            <label className="block text-sm font-medium">
              {label("pricing.tutor_hours", "Lessons per month")}
              <input
                className="mt-2 w-32 rounded-xl border px-3 py-2"
                type="number"
                min="0"
                value={lessonHours}
                onChange={(e) => setLessonHours(Number(e.target.value))}
              />
            </label>
          </section>
          <TotalCard
            title={label("pricing.tutor_keeps", "You receive")}
            amount={tutorKeeps}
            note={`${label("pricing.family_pays", "Families pay")} ${money(familyPays)} · ${label("pricing.tutor_commission", "Madrasti commission")} ${commissionPercent}%`}
          />
        </div>
      ) : null}

      {step === 2 && audience ? (
        <section className="mt-6 rounded-[1.75rem] border bg-card p-6">
          <h2 className="text-2xl font-extrabold">{label("pricing.step_total", "Total")}</h2>
          {audience === "school" ? (
            <ul className="mt-4 space-y-2 text-sm">
              <li className="flex justify-between gap-4">
                <span>{label("pricing.free_listing", "Website listing and announcements stay free.")}</span>
                <span>{money(price("listing"))}</span>
              </li>
              <li className="flex justify-between gap-4">
                <span>
                  {label("pricing.core", "Core")} · {students} {label("pricing.students_col", "Active students")}
                </span>
                <span>{money(corePrice)}</span>
              </li>
              {interactive ? (
                <li className="flex justify-between gap-4">
                  <span>{label("pricing.interactive", "Interactive learning")}</span>
                  <span>{money(interactivePrice)}</span>
                </li>
              ) : null}
              <li className="flex justify-between gap-4 border-t pt-3 text-lg font-extrabold">
                <span>{label("pricing.yearly_total", "Yearly total")}</span>
                <span>{money(yearlyTotal)}</span>
              </li>
              {live ? (
                <li className="flex justify-between gap-4 text-muted-foreground">
                  <span>{label("pricing.live_estimate", "Estimated live classroom this month")}</span>
                  <span>{money(liveEstimate)}</span>
                </li>
              ) : null}
            </ul>
          ) : null}
          {audience === "student" ? (
            <ul className="mt-4 space-y-2 text-sm">
              <li className="flex justify-between gap-4">
                <span>{label("pricing.quran_free", "Quran self-study")}</span>
                <span>{label("pricing.free", "Free")}</span>
              </li>
              <li className="flex justify-between gap-4">
                <span>
                  {label("pricing.arabic_hours", "Arabic self-study hours")} · {arabicHours}
                </span>
                <span>{money(Math.max(0, arabicHours) * price("arabic_hour"))}</span>
              </li>
              <li className="flex justify-between gap-4">
                <span>
                  {label("pricing.recording_hours", "Quran recording hours")} · {recordingHours}
                </span>
                <span>{money(Math.max(0, recordingHours) * price("recording_hour"))}</span>
              </li>
              <li className="flex justify-between gap-4 border-t pt-3 text-lg font-extrabold">
                <span>{label("pricing.prepaid_total", "Prepaid total")}</span>
                <span>{money(studentTotal)}</span>
              </li>
            </ul>
          ) : null}
          {audience === "tutor" ? (
            <ul className="mt-4 space-y-2 text-sm">
              <li className="flex justify-between gap-4">
                <span>{label("pricing.tutor_join", "Joining as a tutor is free.")}</span>
                <span>{money(0)}</span>
              </li>
              <li className="flex justify-between gap-4">
                <span>{label("pricing.family_pays", "Families pay")}</span>
                <span>{money(familyPays)}</span>
              </li>
              <li className="flex justify-between gap-4">
                <span>
                  {label("pricing.tutor_commission", "Madrasti commission")} · {commissionPercent}%
                </span>
                <span>{money(commission)}</span>
              </li>
              <li className="flex justify-between gap-4 border-t pt-3 text-lg font-extrabold">
                <span>{label("pricing.tutor_keeps", "You receive")}</span>
                <span>{money(tutorKeeps)}</span>
              </li>
            </ul>
          ) : null}
          <div className="mt-6">
            <LocaleLink
              path={audience === "school" ? "/register/school" : audience === "tutor" ? "/register/tutor" : "/auth?mode=register"}
              className="inline-flex rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
            >
              {audience === "school"
                ? label("pricing.start_school", "Register your school")
                : audience === "tutor"
                  ? label("pricing.start_tutor", "Register as a tutor")
                  : label("pricing.start_student", "Create a family account")}
            </LocaleLink>
          </div>
        </section>
      ) : null}

      {step > 0 ? (
        <div className="mt-6 flex flex-wrap gap-3">
          <Button type="button" variant="outline" onClick={() => setStep((current) => Math.max(0, current - 1))}>
            {label("pricing.back", "Back")}
          </Button>
          {step === 1 ? (
            <Button type="button" onClick={() => setStep(2)}>
              {label("pricing.next", "See total")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function TotalCard({ title, amount, note }: { title: string; amount: number; note?: string }) {
  return (
    <aside className="h-fit rounded-[1.75rem] border bg-primary p-6 text-primary-foreground lg:sticky lg:top-24">
      <p className="text-sm font-semibold opacity-90">{title}</p>
      <p className="mt-2 text-4xl font-extrabold tracking-tight">{money(amount)}</p>
      {note ? <p className="mt-3 text-sm opacity-90">{note}</p> : null}
    </aside>
  );
}
