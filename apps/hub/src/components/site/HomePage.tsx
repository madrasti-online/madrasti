import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { PageShell } from "@/components/site/SiteHeader";
import { LocaleLink } from "@/components/site/LocaleLink";
import { HomeHero } from "@/components/site/HomeHero";
import { schools as cSchools, classes as cClasses, tutors as cTutors } from "@/data/catalog";
import { API_BASE, fetchTeachingCatalog, fetchTutors, mediaUrl, type TeachingCatalog, type TeachingCatalogOption } from "@/lib/api";
import { catalogLabel, discoveryOptions, subjectQuery } from "@/lib/teaching-catalog";
import { useLocalePath } from "@/lib/locale-link";
import { selfStudyApi } from "@/lib/self-study-api";
import { useLang } from "@/lib/i18n";
import { usePublicI18n } from "@/lib/public-i18n";
import { Button } from "@/components/ui/button";
const slugOf = (list: { slug: string; name?: string; title?: string }[], key: string) => list.find((x) => x.name === key || x.title === key)?.slug ?? "";
import { useEffect, useMemo, useState } from "react";
import {
  Apple,
  ArrowRight,
  BadgeCheck,
  Bell,
  BookOpen,
  Calendar,
  Calculator,
  ClipboardList,
  Clock,
  Film,
  Gift,
  Globe,
  GraduationCap,
  HandHeart,
  Heart,
  Languages,
  Landmark,
  Laptop,
  MapPin,
  MessageCircle,
  MessagesSquare,
  PenLine,
  School as SchoolIcon,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Users,
  Video,
  Wallet,
} from "lucide-react";
import logoWhite from "@/assets/madrasti-logo-white.png.asset.json";
import school1 from "@/assets/school-1.jpg";
import school2 from "@/assets/school-2.jpg";
import school3 from "@/assets/school-3.jpg";
import school4 from "@/assets/school-4.jpg";
import productQaida from "@/assets/product-qaida.jpg";
import productStories from "@/assets/product-stories.jpg";
import productPuzzle from "@/assets/product-puzzle.jpg";
import productGift from "@/assets/product-gift.jpg";
import assessmentHero from "@/assets/self-study/assessment-hero.jpg";

function useReveal(deps: unknown[] = []) {
  useEffect(() => {
    let io: IntersectionObserver | null = null;
    const observe = () => {
      io?.disconnect();
      io = new IntersectionObserver(
        (entries) =>
          entries.forEach((e) => {
            if (e.isIntersecting) {
              e.target.classList.add("in");
              io?.unobserve(e.target);
            }
          }),
        { threshold: 0.05, rootMargin: "120px 0px" },
      );
      document.querySelectorAll(".reveal:not(.in)").forEach((el) => io?.observe(el));
    };
    observe();
    // Tutor cards remount when the directory API resolves — re-observe new nodes.
    const root = document.querySelector("body");
    const mo = new MutationObserver(() => observe());
    if (root) mo.observe(root, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      io?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- caller passes content deps
  }, deps);
}

/* ---------- Search ---------- */

type Field = {
  key: string;
  label: string;
  icon: typeof MapPin;
  control: "text" | "select";
  placeholder?: string;
  options?: { value: string; label: string }[];
};

const SUBJECT_ICONS: Record<string, typeof BookOpen> = {
  arabic: Languages,
  quran: BookOpen,
  "islamic-studies": Landmark,
  turkish: Languages,
  english: PenLine,
  maths: Calculator,
  science: Sparkles,
  "school-support": GraduationCap,
  "private-lessons": Users,
  "group-classes": MessagesSquare,
  books: BookOpen,
  "educational-gifts": Gift,
  tajweed: BookOpen,
  hifz: BookOpen,
};

function anyOption(label: string): { value: string; label: string } {
  return { value: "", label };
}

function catalogChoices(rows: TeachingCatalogOption[] | undefined, lang: string, anyLabel: string) {
  return [anyOption(anyLabel), ...discoveryOptions(rows).map((row) => ({ value: subjectQuery(row), label: catalogLabel(row, lang) }))];
}

function searchTypesFor(catalog: TeachingCatalog | undefined, lang: string): { id: string; label: string; icon: typeof SchoolIcon; cta: string; fields: Field[] }[] {
  const subjects = catalogChoices(catalog?.options.subject, lang, "Any subject");
  const languages = catalogChoices(catalog?.options.language, lang, "Any language");
  const ages = catalogChoices(catalog?.options.age_group, lang, "Any age");
  const levels = catalogChoices(catalog?.options.level, lang, "Any level");
  return [
    {
      id: "school",
      label: "School",
      icon: SchoolIcon,
      cta: "Search Schools",
      fields: [
        { key: "q", label: "Location / postcode", icon: MapPin, control: "text", placeholder: "City or postcode" },
        { key: "distance", label: "Distance", icon: MapPin, control: "select", options: [anyOption("Any distance"), { value: "5", label: "Within 5 km" }, { value: "10", label: "Within 10 km" }, { value: "25", label: "Within 25 km" }] },
        { key: "subject", label: "Subject / interest", icon: BookOpen, control: "select", options: subjects },
        { key: "age", label: "Age", icon: Users, control: "select", options: ages },
        { key: "language", label: "Language", icon: Languages, control: "select", options: languages },
      ],
    },
    {
      id: "tutor",
      label: "Tutor",
      icon: GraduationCap,
      cta: "Find Tutors",
      fields: [
        { key: "subject", label: "Subject", icon: BookOpen, control: "select", options: subjects },
        { key: "age", label: "Student age", icon: Users, control: "select", options: ages },
        { key: "level", label: "Level", icon: Sparkles, control: "select", options: levels },
        { key: "language", label: "Language", icon: Languages, control: "select", options: languages },
        { key: "availability", label: "Availability", icon: Clock, control: "select", options: [anyOption("Any time"), { value: "Weekends", label: "Weekends" }, { value: "Weekday evenings", label: "Weekday evenings" }, { value: "Weekday mornings", label: "Weekday mornings" }] },
      ],
    },
    {
      id: "class",
      label: "Online Class",
      icon: Video,
      cta: "Find Classes",
      fields: [
        { key: "subject", label: "Subject", icon: BookOpen, control: "select", options: subjects },
        { key: "age", label: "Age", icon: Users, control: "select", options: ages },
        { key: "level", label: "Level", icon: Sparkles, control: "select", options: levels },
        { key: "format", label: "Format", icon: Users, control: "select", options: [anyOption("Any format"), { value: "Individual", label: "Individual" }, { value: "Group", label: "Group" }] },
        { key: "language", label: "Language", icon: Languages, control: "select", options: languages },
        { key: "day", label: "Day / availability", icon: Calendar, control: "select", options: [anyOption("Any day"), { value: "Saturday", label: "Saturday" }, { value: "Sunday", label: "Sunday" }, { value: "Weekday", label: "Weekday" }] },
      ],
    },
    {
      id: "book",
      label: "Book",
      icon: BookOpen,
      cta: "Search Marketplace",
      fields: [
        { key: "q", label: "Search keyword", icon: Search, control: "text", placeholder: "Book title or keyword" },
        { key: "category", label: "Category", icon: BookOpen, control: "select", options: [anyOption("Any category"), { value: "Books", label: "Books" }, { value: "Arabic Books", label: "Arabic Books" }, { value: "Quran Books", label: "Quran Books" }, { value: "Educational Games", label: "Educational Games" }, { value: "Gifts", label: "Gifts" }, { value: "School Supplies", label: "School Supplies" }, { value: "Digital Content", label: "Digital Content" }] },
        { key: "language", label: "Language", icon: Languages, control: "select", options: languages },
        { key: "age", label: "Age", icon: Users, control: "select", options: ages },
      ],
    },
    {
      id: "product",
      label: "Gift / Product",
      icon: Gift,
      cta: "Search Marketplace",
      fields: [
        { key: "q", label: "Search keyword", icon: Search, control: "text", placeholder: "Product or gift idea" },
        { key: "category", label: "Category", icon: ShoppingBag, control: "select", options: [anyOption("Any category"), { value: "Gifts", label: "Gifts" }, { value: "Books", label: "Books" }, { value: "Arabic Books", label: "Arabic Books" }, { value: "Quran Books", label: "Quran Books" }, { value: "Educational Games", label: "Educational Games" }, { value: "School Supplies", label: "School Supplies" }, { value: "Digital Content", label: "Digital Content" }] },
        { key: "language", label: "Language", icon: Languages, control: "select", options: languages },
        { key: "age", label: "Age", icon: Users, control: "select", options: ages },
      ],
    },
  ];
}

function SearchBox({ catalog }: { catalog?: TeachingCatalog | undefined }) {
  const { t, lang } = useLang();
  const lp = useLocalePath();
  const [typeId, setTypeId] = useState("school");
  const [values, setValues] = useState<Record<string, string>>({});
  const types = searchTypesFor(catalog, lang);
  const active = types.find((row) => row.id === typeId) ?? types[0]!;

  const submit = () => {
    const params = new URLSearchParams();
    if (values["q"]) params.set("q", values["q"]);
    if (values["subject"]) params.set("subject", values["subject"]);
    if (values["language"]) params.set("language", values["language"]);
    const query = params.toString();
    const path =
      typeId === "tutor" ? "/tutors" : typeId === "class" ? "/classes" : typeId === "book" || typeId === "product" ? "/marketplace" : "/schools";
    window.location.assign(lp(query ? `${path}?${query}` : path));
  };

  return (
    <div className="reveal rounded-[2rem] border bg-card p-4 shadow-[var(--shadow-soft)] sm:p-6" style={{ transitionDelay: "150ms" }}>
      <div className="flex flex-wrap gap-2">
        {types.map((st) => (
          <button
            key={st.id}
            onClick={() => {
              setTypeId(st.id);
              setValues({});
            }}
            className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-all ${
              st.id === typeId
                ? "bg-primary text-primary-foreground shadow-sm"
                : "border bg-background text-muted-foreground hover:border-primary hover:text-primary"
            }`}
          >
            <st.icon className="h-4 w-4" /> {t(st.label)}
          </button>
        ))}
      </div>

      <div key={typeId} className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {active.fields.map((f) => (
          <label key={f.key} className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <f.icon className="h-3.5 w-3.5" /> {t(f.label)}
            </span>
            {f.control === "text" ? (
              <input
                type="text"
                value={values[f.key] || ""}
                onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                placeholder={t(f.placeholder ?? "")}
                className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-primary"
              />
            ) : (
              <select
                value={values[f.key] || ""}
                onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                className="w-full rounded-xl border bg-background px-3 py-2.5 text-sm outline-none transition-colors focus:border-primary"
              >
                {f.options!.map((o) => (
                  <option key={`${f.key}-${o.value || o.label}`} value={o.value}>
                    {t(o.label)}
                  </option>
                ))}
              </select>
            )}
          </label>
        ))}
      </div>

      <button
        type="button"
        onClick={submit}
        className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-primary py-4 font-display text-lg font-bold text-primary-foreground transition-all hover:brightness-110 active:scale-[0.99]"
      >
        <Search className="h-5 w-5" /> {t(active.cta)}
      </button>
    </div>
  );
}

/* ---------- Sample content ---------- */

const FALLBACK_SUBJECTS: TeachingCatalogOption[] = [
  { id: 0, category: "subject", label: "Arabic", label_ar: "العربية", code: "arabic", is_active: true, sort_order: 10 },
  { id: 0, category: "subject", label: "Quran", label_ar: "القرآن الكريم", code: "quran", is_active: true, sort_order: 20 },
];

const schools = [
  {
    img: school1,
    name: "Al-Noor Weekend School",
    distance: "1.2 km",
    rating: "4.8",
    reviews: 132,
    subjects: ["Arabic", "Quran", "Islamic Studies"],
    ages: "Ages 5–16",
    days: "Saturdays",
    open: true,
    sponsored: true,
  },
  {
    img: school2,
    name: "Madina Quran Academy",
    distance: "2.5 km",
    rating: "4.9",
    reviews: 98,
    subjects: ["Quran", "Hifz", "Tajweed"],
    ages: "Ages 6–18",
    days: "Sat & Sun",
    open: true,
    sponsored: false,
  },
  {
    img: school3,
    name: "Fatima Community School",
    distance: "3.1 km",
    rating: "4.6",
    reviews: 76,
    subjects: ["Arabic", "Turkish", "English"],
    ages: "Ages 4–14",
    days: "Sundays",
    open: true,
    sponsored: false,
  },
  {
    img: school4,
    name: "Sultan Turkish School",
    distance: "4.4 km",
    rating: "4.7",
    reviews: 54,
    subjects: ["Turkish", "Maths"],
    ages: "Ages 6–16",
    days: "Saturdays",
    open: false,
    sponsored: false,
  },
];

const classes = [
  {
    teacher: "Bilal",
    title: "Quran with Tajweed for Kids",
    subject: "Quran",
    audience: "Kids",
    level: "Beginner",
    format: "Group",
    time: "Sat 10:00",
    seats: "12 of 15 seats left",
    price: "£8 / lesson",
  },
  {
    teacher: "Layla",
    title: "Modern Standard Arabic — Level 2",
    subject: "Arabic",
    audience: "Kids",
    level: "Intermediate",
    format: "Individual",
    time: "Sun 11:00",
    seats: "2 seats left",
    price: "£20 / lesson",
  },
  {
    teacher: "Karim",
    title: "GCSE Maths Booster",
    subject: "Maths",
    audience: "Teens",
    level: "GCSE",
    format: "Group",
    time: "Wed 17:30",
    seats: "9 of 12 seats left",
    price: "£12 / lesson",
  },
  {
    teacher: "Amina",
    title: "Science Explorers Club",
    subject: "Science",
    audience: "Kids",
    level: "Beginner",
    format: "Group",
    time: "Sun 09:30",
    seats: "6 of 10 seats left",
    price: "£10 / lesson",
  },
];

const tutors = [
  { name: "Ustadh Yusuf", subjects: ["Quran", "Tajweed"], languages: "Arabic, English", ages: "Ages 5–18", price: "from £15 / hr", rating: "4.9", reviews: 64 },
  { name: "Layla Kaya", subjects: ["Turkish"], languages: "Turkish, English, German", ages: "Ages 8+", price: "from £22 / hr", rating: "4.8", reviews: 41 },
  { name: "Dr. Sami", subjects: ["Islamic Studies"], languages: "Arabic, English", ages: "Ages 10+", price: "from £18 / hr", rating: "4.7", reviews: 35 },
  { name: "Fatima R.", subjects: ["Maths", "English"], languages: "English", ages: "Ages 7–16", price: "from £25 / hr", rating: "5.0", reviews: 52 },
];

const marketplaceCategories = ["Books", "Arabic Books", "Quran Books", "Educational Games", "Gifts", "School Supplies", "Digital Content"];

const products = [
  { img: productQaida, name: "Noorani Qaida — Beginner's Arabic", vendor: "Iqra Books", price: "£5.50", shipping: "In stock · ships in 2 days" },
  { img: productStories, name: "Quran Stories for Children", vendor: "Dar Al-Fajr", price: "£14.00", shipping: "Ships across Europe" },
  { img: productPuzzle, name: "Arabic Letters Wooden Puzzle", vendor: "Little Mu'allim", price: "£18.00", shipping: "Handmade · ships in 5 days" },
  { img: productGift, name: "Ramadan Gift Box for Kids", vendor: "Noor Gifts", price: "£22.00", shipping: "Personalised · ships in 3 days" },
];

const reviews = [
  { stars: 5, text: "My daughter loves her Saturday Arabic class, and the teachers keep us updated every week.", name: "Aisha M.", type: "Verified Parent", about: "School" },
  { stars: 5, text: "Excellent Tajweed tutor. Very patient with young children and always on time.", name: "Omar S.", type: "Verified Parent", about: "Teacher" },
  { stars: 4, text: "Well-organised online classes with clear progress reports after every lesson.", name: "Lena H.", type: "Verified Student", about: "Class" },
];

const compareRows: [string, string, string, string][] = [
  ["Distance", "1.2 km", "2.5 km", "3.1 km"],
  ["Fees", "£850 / year", "£620 / year", "£740 / year"],
  ["Subjects", "Arabic, Quran, Islamic Studies", "Quran, Hifz, Tajweed", "Arabic, Turkish, English"],
  ["Ages", "5–16", "6–18", "4–14"],
  ["Days", "Saturdays", "Sat & Sun", "Sundays"],
  ["Rating", "★ 4.8 (132)", "★ 4.9 (98)", "★ 4.6 (76)"],
  ["Registration", "Open", "Open", "Open"],
];

const schoolModules = ["Students", "Attendance", "Homework", "Parent communication", "Fees", "Admissions", "Online classes"];

const teacherFeatures = ["Verified teacher profile", "Create online courses", "Individual or group lessons", "Schedule", "Students", "Payments", "Reviews"];

const appFeatures = ["Children", "Classes", "Homework", "Attendance", "Messages", "Calendar", "Notifications"];

/* ---------- Small pieces ---------- */

function Rating({ value, reviews, light = false }: { value: string; reviews?: number; light?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1 text-sm font-semibold ${light ? "text-accent-foreground" : ""}`}>
      <Star className="h-4 w-4 fill-accent text-accent" /> {value}
      {reviews !== undefined && <span className={`font-normal ${light ? "opacity-80" : "text-muted-foreground"}`}>({reviews})</span>}
    </span>
  );
}

function Avatar({
  name,
  src,
  className = "h-11 w-11 text-sm",
}: {
  name: string;
  src?: string | null;
  className?: string;
}) {
  const photo = mediaUrl(src);
  if (photo) {
    return <img src={photo} alt={name} className={`shrink-0 rounded-full object-cover bg-primary ${className}`} />;
  }
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("");
  return <div className={`grid shrink-0 place-items-center rounded-full bg-primary font-bold text-primary-foreground ${className}`}>{initials}</div>;
}

function SectionHead({ kicker, title, sub }: { kicker: string; title: string; sub?: string }) {
  return (
    <div className="reveal max-w-2xl">
      <p className="text-sm font-bold uppercase tracking-wider text-primary">{kicker}</p>
      <h2 className="mt-2 text-3xl font-extrabold md:text-4xl">{title}</h2>
      {sub && <p className="mt-3 text-muted-foreground">{sub}</p>}
    </div>
  );
}

function SelfStudyHomeSection() {
  const { t } = useLang();
  const { dir } = usePublicI18n();
  const statusQ = useQuery({
    queryKey: ["self-study-public-status"],
    queryFn: () => selfStudyApi.publicStatus(),
    retry: false,
    staleTime: 60_000,
  });
  if (!statusQ.data?.module_enabled || !statusQ.data?.public_assessment_enabled) {
    return null;
  }
  const title = t("home.assessment_title");
  const paragraphs = [t("home.assessment_p1"), t("home.assessment_p2"), t("home.assessment_p3")];
  return (
    <section
      id="self-study"
      className="relative overflow-hidden border-y border-[#11818F]/15 bg-white py-16"
      dir={dir}
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.55]"
        style={{
          background:
            "radial-gradient(ellipse 70% 80% at 100% 0%, rgba(229,180,69,0.18), transparent 55%), radial-gradient(ellipse 60% 70% at 0% 100%, rgba(17,129,143,0.12), transparent 50%)",
        }}
      />
      <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div>
          <p className="text-sm font-bold uppercase tracking-[0.16em] text-[#11818F]">{t("Tutors")}</p>
          <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-[#1A353F] sm:text-4xl">
            {title}
          </h2>
          <div className="mt-5 max-w-2xl space-y-3 text-base leading-relaxed text-slate-600">
            {paragraphs.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Button asChild size="lg" className="rounded-full bg-[#11818F] px-7 text-white hover:bg-[#0e6f7b]">
              <LocaleLink path="/self-study/assessment">{title}</LocaleLink>
            </Button>
            <span className="text-sm font-medium text-[#E5B445]">{t("home.assessment_badge")}</span>
          </div>
        </div>
        <div className="relative">
          <div className="absolute -inset-3 rounded-[2rem] bg-gradient-to-br from-[#11818F]/20 via-transparent to-[#E5B445]/25 blur-2xl" />
          <div className="relative overflow-hidden rounded-[1.75rem] border border-[#11818F]/15 shadow-[0_24px_60px_-28px_rgba(17,129,143,0.55)]">
            <img
              src={assessmentHero}
              alt={t("home.assessment_alt")}
              className="aspect-[16/10] w-full object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#11818F]/75 to-transparent p-5 pt-16">
              <p className="text-sm font-semibold text-white">{t("home.assessment_caption")}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- Page ---------- */

export function HomePage() {
  const { t, opt, lang } = useLang();
  const [favourites, setFavourites] = useState<Set<string>>(new Set());
  const [compare, setCompare] = useState<Set<string>>(new Set());
  const [banners, setBanners] = useState<{ id: number; name: string; message: string; school_name: string; slug: string }[]>([]);
  useEffect(() => {
    void fetch(`${API_BASE}/modules/ops/marketing/banners`)
      .then(async (res) => (res.ok ? ((await res.json()) as typeof banners) : []))
      .then((rows) => setBanners(Array.isArray(rows) ? rows : []))
      .catch(() => setBanners([]));
  }, []);
  const catalogLang = lang === "ar" ? "ar" : "en";
  const { data: catalog } = useQuery({
    queryKey: ["teaching-catalog", catalogLang],
    queryFn: () => fetchTeachingCatalog(catalogLang),
    staleTime: 60_000,
  });
  const visibleSubjects = discoveryOptions(catalog?.options.subject?.length ? catalog.options.subject : FALLBACK_SUBJECTS);
  const activeSubjectNames = useMemo(() => {
    const names = new Set<string>();
    for (const row of visibleSubjects) {
      names.add(row.label.toLowerCase());
      if (row.label_ar) names.add(row.label_ar.toLowerCase());
      names.add(row.code.toLowerCase());
    }
    return names;
  }, [visibleSubjects]);
  const { data: apiTutors } = useQuery({
    queryKey: ["home-tutors", catalogLang],
    queryFn: () => fetchTutors({ limit: 8, lang: catalogLang }),
    staleTime: 60_000,
  });
  useReveal([apiTutors, lang, visibleSubjects.length]);

  const homeTutors = useMemo(() => {
    if (apiTutors?.length) {
      return apiTutors.slice(0, 4).map((tu) => {
        const subjects = (tu.subjects || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 3);
        return {
          name: (lang === "ar" || tu.display_lang === "ar") && tu.display_name_ar ? tu.display_name_ar : tu.display_name,
          slug: tu.slug,
          subjects: subjects.length ? subjects : ["Tutor"],
          languages: (tu.languages || []).join(", ") || tu.city || tu.country_code || "Online",
          ages: "All ages",
          price: tu.rate_from_gbp != null ? `from £${tu.rate_from_gbp} / hr` : "Rate on request",
          rating: "5.0",
          reviews: 0,
          photo_url: tu.photo_url || null,
          verified: tu.is_verified,
        };
      });
    }
    return tutors
      .filter((tu) => tu.subjects.some((s) => activeSubjectNames.has(s.toLowerCase())))
      .map((tu) => ({
        ...tu,
        subjects: tu.subjects.filter((s) => activeSubjectNames.has(s.toLowerCase())),
        slug: slugOf(cTutors, tu.name),
        photo_url: null as string | null,
        verified: true,
      }));
  }, [apiTutors, lang, activeSubjectNames]);

  const visibleSchools = schools
    .map((s) => ({ ...s, subjects: s.subjects.filter((sj) => activeSubjectNames.has(sj.toLowerCase())) }))
    .filter((s) => s.subjects.length > 0);
  const visibleClasses = classes.filter((c) => activeSubjectNames.has(c.subject.toLowerCase()));

  const toggle = (setter: typeof setFavourites, key: string) =>
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const heart = (key: string) => (favourites.has(key) ? <Heart className="h-4 w-4 fill-accent text-accent" /> : <Heart className="h-4 w-4" />);

  return (
    <PageShell>
    <div className="home-page overflow-x-hidden">
      {/* HERO */}
      <HomeHero />

      {/* SELF STUDY — only when public assessment flag is on (HomeHero also gates CTA) */}
      <SelfStudyHomeSection />

      {/* SEARCH */}
      <section id="search" className="relative pb-12 pt-8">
        <div className="pattern absolute inset-0 opacity-50 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
        <div className="relative mx-auto max-w-5xl px-6">
          <div className="text-start">
            <SearchBox catalog={catalog} />
          </div>
        </div>
      </section>

      {/* CATEGORIES */}
      <section id="categories" className="mx-auto max-w-7xl px-6 py-16">
        <SectionHead kicker={t("Browse by category")} title={t("What would you like to learn?")} />
        <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {visibleSubjects.map((row, k) => {
            const Icon = SUBJECT_ICONS[row.code] || BookOpen;
            return (
              <LocaleLink
                key={row.code}
                path={`/schools?subject=${encodeURIComponent(subjectQuery(row))}`}
                className="reveal group flex flex-col items-center gap-3 rounded-2xl border bg-card px-4 py-6 text-center transition-all duration-300 hover:-translate-y-1 hover:border-primary hover:shadow-[var(--shadow-soft)]"
                style={{ transitionDelay: `${(k % 6) * 60}ms` }}
              >
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-secondary text-primary transition-transform duration-300 group-hover:scale-110">
                  <Icon className="h-6 w-6" />
                </div>
                <span className="text-sm font-semibold">{catalogLabel(row, lang)}</span>
              </LocaleLink>
            );
          })}
        </div>
      </section>

      {/* SCHOOLS NEAR YOU */}
      <section id="schools" className="bg-muted py-20">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <SectionHead kicker={t("Schools near you")} title={t("Weekend schools in your area")} sub={t("Distances shown are from the centre of your postcode.")} />
            <a href="#schools" className="reveal inline-flex items-center gap-2 rounded-full border bg-card px-5 py-2.5 text-sm font-semibold transition-colors hover:border-primary">
              {t("View all schools")} <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            </a>
          </div>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {visibleSchools.map((s, k) => (
              <div
                key={s.name}
                className="reveal group overflow-hidden rounded-3xl border bg-card transition-all duration-500 hover:-translate-y-1.5 hover:shadow-[var(--shadow-soft)]"
                style={{ transitionDelay: `${k * 80}ms` }}
              >
                <div className="relative h-44 overflow-hidden">
                  <img src={s.img} alt={s.name} loading="lazy" width={1024} height={768} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                  {s.sponsored && (
                    <span className="absolute start-3 top-3 rounded-full bg-accent px-2.5 py-1 text-[11px] font-bold text-accent-foreground">{t("Sponsored")}</span>
                  )}
                  <button
                    aria-label="Favourite"
                    onClick={() => toggle(setFavourites, s.name)}
                    className="absolute end-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-card/90 shadow transition-transform hover:scale-110"
                  >
                    {heart(s.name)}
                  </button>
                  <span className={`absolute bottom-3 start-3 rounded-full px-2.5 py-1 text-[11px] font-bold ${s.open ? "bg-primary text-primary-foreground" : "bg-muted-foreground text-primary-foreground"}`}>
                    {t(s.open ? "Registration Open" : "Registration Closed")}
                  </span>
                </div>
                <div className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-lg font-bold leading-snug">{s.name}</h3>
                    <button
                      type="button"
                      onClick={() => toggle(setCompare, s.name)}
                      className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-1 text-xs font-medium transition ${
                        compare.has(s.name) ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:border-primary"
                      }`}
                      aria-pressed={compare.has(s.name)}
                    >
                      {t("Compare")}
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                    <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {s.distance}</span>
                    <Rating value={s.rating} reviews={s.reviews} />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {s.subjects.map((sj) => (
                      <span key={sj} className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground">{opt(sj)}</span>
                    ))}
                  </div>
                  <div className="mt-3 flex justify-between text-xs text-muted-foreground">
                    <span>{opt(s.ages)}</span>
                    <span className="font-semibold text-foreground">{opt(s.days)}</span>
                  </div>
                  <Link to="/schools/$slug" params={{ slug: slugOf(cSchools, s.name) }} className="mt-4 block w-full rounded-full bg-primary py-2.5 text-center text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90">
                    {t("View School")}
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FIND BY INTEREST */}
      <section id="interest" className="mx-auto max-w-7xl px-6 py-20">
        <SectionHead kicker={t("Find by interest")} title={t("Know what you want, but not which school?")} sub={t("Start from what your child needs — we'll match the schools that teach it.")} />
        <div className="reveal mt-8 flex flex-wrap gap-3">
          {visibleSubjects.map((row) => (
            <LocaleLink
              key={row.code}
              path={`/schools?subject=${encodeURIComponent(subjectQuery(row))}`}
              className="rounded-full border bg-card px-5 py-2.5 text-sm font-semibold transition-all hover:-translate-y-0.5 hover:border-primary hover:text-primary"
            >
              {catalogLabel(row, lang)}
            </LocaleLink>
          ))}
        </div>
        <LocaleLink path="/schools" className="reveal mt-8 inline-flex items-center gap-2 rounded-full bg-primary px-7 py-3.5 font-semibold text-primary-foreground transition-transform hover:-translate-y-0.5">
          {t("Explore Schools")} <ArrowRight className="h-4 w-4 rtl:rotate-180" />
        </LocaleLink>
      </section>

      {/* ONLINE CLASSES */}
      <section id="online" className="bg-muted py-20">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <SectionHead kicker={t("Online classes")} title={t("Learn online with trusted teachers")} />
            <a href="#online" className="reveal inline-flex items-center gap-2 rounded-full border bg-card px-5 py-2.5 text-sm font-semibold transition-colors hover:border-primary">
              {t("View all online classes")} <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            </a>
          </div>
          <div className="reveal mt-6 flex flex-wrap gap-2">
            {visibleSubjects.map((row) => (
              <LocaleLink
                key={row.code}
                path={`/classes?subject=${encodeURIComponent(subjectQuery(row))}`}
                className="rounded-full border bg-card px-3.5 py-1.5 text-xs font-semibold text-muted-foreground hover:border-primary hover:text-primary"
              >
                {catalogLabel(row, lang)}
              </LocaleLink>
            ))}
          </div>
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {visibleClasses.map((c, k) => (
              <div
                key={c.title}
                className="reveal flex flex-col rounded-3xl border bg-card p-5 transition-all duration-500 hover:-translate-y-1.5 hover:shadow-[var(--shadow-soft)]"
                style={{ transitionDelay: `${k * 80}ms` }}
              >
                <div className="flex items-center gap-3">
                  <Avatar name={c.teacher} />
                  <div>
                    <div className="flex items-center gap-1 font-semibold">
                      {c.teacher} <BadgeCheck className="h-4 w-4 text-primary" />
                    </div>
                    <Rating value={c.subject === "Maths" ? "4.9" : "4.8"} />
                  </div>
                </div>
                <h3 className="mt-4 font-display text-lg font-bold leading-snug">{c.title}</h3>
                <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                  {[c.subject, c.audience, c.level, c.format].map((chip) => (
                    <span key={chip} className="rounded-full bg-secondary px-2.5 py-1 font-medium text-secondary-foreground">{opt(chip)}</span>
                  ))}
                </div>
                <div className="mt-4 space-y-1.5 text-sm text-muted-foreground">
                  <div className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> {opt(c.time)}</div>
                  <div className="inline-flex items-center gap-1.5"><Users className="h-3.5 w-3.5" /> {opt(c.seats)}</div>
                </div>
                <div className="mt-auto flex items-center justify-between pt-5">
                  <b className="font-display text-lg text-primary">{opt(c.price)}</b>
                  <Link to="/classes/$slug" params={{ slug: slugOf(cClasses, c.title) }} className="rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90">{t("Book now")}</Link>
                </div>
                <Link to="/classes/$slug" params={{ slug: slugOf(cClasses, c.title) }} className="mt-2 text-center text-xs font-semibold text-muted-foreground underline-offset-2 hover:text-primary hover:underline">{t("View Class")}</Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* TUTORS */}
      <section id="tutors" className="mx-auto max-w-7xl px-6 py-20">
        <SectionHead kicker={t("Tutors")} title={t("Find a tutor")} sub={t("One-to-one help from verified teachers, in the languages your family speaks.")} />
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {homeTutors.map((tu, k) => (
            <div
              key={tu.slug || tu.name}
              className="reveal flex flex-col rounded-3xl border bg-card p-5 transition-all duration-500 hover:-translate-y-1.5 hover:shadow-[var(--shadow-soft)]"
              style={{ transitionDelay: `${k * 80}ms` }}
            >
              <div className="flex items-center gap-3">
                <Avatar name={tu.name} src={tu.photo_url} className="h-12 w-12" />
                <div>
                  <div className="flex items-center gap-1 font-semibold">
                    {tu.name} {tu.verified ? <BadgeCheck className="h-4 w-4 text-primary" /> : null}
                  </div>
                  {tu.reviews > 0 ? <Rating value={tu.rating} reviews={tu.reviews} /> : null}
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {tu.subjects.map((s) => (
                  <span key={s} className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground">{opt(s)}</span>
                ))}
              </div>
              <div className="mt-4 space-y-1.5 text-sm text-muted-foreground">
                <div className="inline-flex items-center gap-1.5"><Languages className="h-3.5 w-3.5" /> {opt(tu.languages)}</div>
                <div className="inline-flex items-center gap-1.5"><Users className="h-3.5 w-3.5" /> {opt(tu.ages)}</div>
                <div className="inline-flex items-center gap-1.5"><Laptop className="h-3.5 w-3.5" /> {t("Online only")}</div>
              </div>
              <div className="mt-auto flex items-center justify-between pt-5">
                <b className="font-display text-primary">{opt(tu.price)}</b>
                <Link to="/tutors/$slug" params={{ slug: tu.slug }} className="rounded-full border bg-background px-4 py-2 text-sm font-semibold transition-colors hover:border-primary">{t("View Profile")}</Link>
              </div>
            </div>
          ))}
        </div>
        <div className="reveal mt-10 text-center">
          <LocaleLink path="/tutors" className="inline-flex items-center gap-2 rounded-full bg-primary px-7 py-3.5 font-semibold text-primary-foreground transition-transform hover:-translate-y-0.5">
            <Search className="h-4 w-4" /> {t("Find a Tutor")}
          </LocaleLink>
        </div>
      </section>

      {/* ARABIC LEVEL — sits under Tutors when public assessment is on */}
      <SelfStudyHomeSection />

      {/* COMPARE SCHOOLS */}
      <section id="compare" className="bg-muted py-20">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-6 lg:grid-cols-2">
          <div className="reveal">
            <SectionHead kicker={t("Compare schools")} title={t("Compare up to 3 schools side by side.")} sub={t("Tick Compare on any school card to line up what matters to your family.")} />
            <a href="#schools" className="mt-8 inline-flex items-center gap-2 rounded-full bg-primary px-7 py-3.5 font-semibold text-primary-foreground transition-transform hover:-translate-y-0.5">
              {t("Compare Schools")} <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            </a>
          </div>
          <div className="reveal overflow-hidden rounded-3xl border bg-card shadow-[var(--shadow-soft)]" style={{ transitionDelay: "120ms" }}>
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-secondary text-secondary-foreground">
                  <th className="p-3 text-start font-semibold"></th>
                  <th className="p-3 text-start font-semibold">Al-Noor</th>
                  <th className="p-3 text-start font-semibold">Madina</th>
                  <th className="p-3 text-start font-semibold">Fatima</th>
                </tr>
              </thead>
              <tbody>
                {compareRows.map(([row, a, b, c], i) => (
                  <tr key={row} className={i % 2 ? "bg-muted" : ""}>
                    <td className="p-3 font-semibold text-muted-foreground">{opt(row)}</td>
                    <td className="p-3">{opt(a)}</td>
                    <td className="p-3">{opt(b)}</td>
                    <td className="p-3">{opt(c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* MARKETPLACE */}
      <section id="marketplace" className="mx-auto max-w-7xl px-6 py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionHead kicker={t("Madrasti Marketplace")} title={t("Books, games, gifts & school supplies.")} sub={t("Every vendor ships and checks out separately.")} />
          <a href="#marketplace" className="reveal inline-flex items-center gap-2 rounded-full border bg-card px-5 py-2.5 text-sm font-semibold transition-colors hover:border-primary">
            {t("Explore Marketplace")} <ArrowRight className="h-4 w-4 rtl:rotate-180" />
          </a>
        </div>
        <div className="reveal mt-6 flex flex-wrap gap-2">
          {marketplaceCategories.map((c) => (
            <span key={c} className="rounded-full border bg-card px-3.5 py-1.5 text-xs font-semibold text-muted-foreground">{opt(c)}</span>
          ))}
        </div>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {products.map((p, k) => (
            <div
              key={p.name}
              className="reveal group rounded-3xl border bg-card p-4 transition-all duration-500 hover:-translate-y-1.5 hover:shadow-[var(--shadow-soft)]"
              style={{ transitionDelay: `${k * 80}ms` }}
            >
              <div className="relative overflow-hidden rounded-2xl">
                <img src={p.img} alt={p.name} loading="lazy" width={1024} height={1024} className="aspect-square w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                <button
                  aria-label="Favourite"
                  onClick={() => toggle(setFavourites, p.name)}
                  className="absolute end-2 top-2 grid h-9 w-9 place-items-center rounded-full bg-card/90 shadow transition-transform hover:scale-110"
                >
                  {heart(p.name)}
                </button>
              </div>
              <h3 className="mt-4 font-semibold leading-snug">{p.name}</h3>
              <div className="mt-1 text-xs text-muted-foreground">{t("by")} {p.vendor}</div>
              <div className="mt-1.5"><Rating value="4.7" /></div>
              <div className="mt-2 flex items-center justify-between">
                <b className="font-display text-lg text-primary">{p.price}</b>
                <span className="text-[11px] text-muted-foreground">{opt(p.shipping)}</span>
              </div>
              <button className="mt-3 w-full rounded-full border bg-background py-2 text-sm font-semibold transition-colors hover:border-primary">{t("View Product")}</button>
            </div>
          ))}
        </div>
      </section>

      {banners.length ? (
        <section id="sponsored" className="mx-auto max-w-7xl space-y-4 px-6 pb-20">
          {banners.map((banner) => (
            <div key={banner.id} className="reveal relative overflow-hidden rounded-[2rem] border-2 border-accent/60 bg-card p-8 md:p-12">
              <div className="pattern absolute inset-0 opacity-40 [mask-image:radial-gradient(ellipse_at_right,black,transparent_75%)]" />
              <div className="relative max-w-xl">
                <span className="rounded-full bg-accent px-3 py-1 text-[11px] font-bold text-accent-foreground">{t("Sponsored")}</span>
                <h3 className="mt-4 font-display text-2xl font-extrabold md:text-3xl">{banner.name}</h3>
                <p className="mt-3 text-muted-foreground">{banner.message}</p>
                <p className="mt-2 text-sm font-medium">{banner.school_name}</p>
                <LocaleLink
                  path={`/schools/${banner.slug}`}
                  className="mt-6 inline-flex rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground"
                >
                  {t("View School")}
                </LocaleLink>
              </div>
            </div>
          ))}
        </section>
      ) : null}

      {/* REVIEWS */}
      <section id="reviews" className="bg-muted py-20">
        <div className="mx-auto max-w-7xl px-6">
          <SectionHead kicker={t("Reviews & trust")} title={t("What parents say.")} />
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {reviews.map((r, k) => (
              <div key={r.name} className="reveal rounded-3xl border bg-card p-6" style={{ transitionDelay: `${k * 100}ms` }}>
                <div className="flex gap-0.5">
                  {[...Array(5)].map((_, i) => (
                    <Star key={i} className={`h-4 w-4 ${i < r.stars ? "fill-accent text-accent" : "text-muted-foreground/30"}`} />
                  ))}
                </div>
                <p className="mt-4 text-sm leading-relaxed">"{t(r.text)}"</p>
                <div className="mt-5 flex items-center gap-3">
                  <Avatar name={r.name} className="h-10 w-10 text-xs" />
                  <div>
                    <div className="text-sm font-semibold">{r.name}</div>
                    <div className="text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1 font-medium text-primary"><BadgeCheck className="h-3.5 w-3.5" /> {t(r.type)}</span> · {t("about a")} {opt(r.about)}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FOR SCHOOLS */}
      <section id="for-schools" className="bg-deep py-20 text-deep-foreground">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-6 lg:grid-cols-2">
          <div className="reveal">
            <p className="text-sm font-bold uppercase tracking-wider text-accent">{t("For schools")}</p>
            <h2 className="mt-2 text-3xl font-extrabold md:text-4xl">{t("Run your school on Madrasti.")}</h2>
            <p className="mt-4 max-w-lg opacity-80">
              {t("Manage your whole school from one place — and get discovered by parents searching for schools like yours.")}
            </p>
            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              {schoolModules.map((m) => (
                <div key={m} className="flex items-center gap-2.5 rounded-xl border border-deep-foreground/15 px-4 py-3 text-sm transition-colors hover:bg-deep-foreground/5">
                  <ClipboardList className="h-4 w-4 text-accent" /> {opt(m)}
                </div>
              ))}
            </div>
            <p className="mt-4 text-sm opacity-60">{t("Additional modules are available.")}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <LocaleLink path="/register/school" className="rounded-full bg-accent px-7 py-3.5 font-semibold text-accent-foreground transition-transform hover:-translate-y-0.5">{t("Register Your School")}</LocaleLink>
              <a href="#" className="rounded-full border border-deep-foreground/30 px-7 py-3.5 font-semibold transition-colors hover:bg-deep-foreground/10">{t("Learn More")}</a>
            </div>
          </div>
          <div className="reveal grid gap-4 sm:grid-cols-2" style={{ transitionDelay: "150ms" }}>
            {[
              { Icon: Users, t: "Students & families", d: "All in one profile" },
              { Icon: Calendar, t: "Calendar", d: "Classes, terms and events" },
              { Icon: Wallet, t: "Wallet", d: "Fees, invoices and receipts" },
              { Icon: MessageCircle, t: "Messages", d: "Parent communication in every language" },
            ].map(({ Icon, t: cardTitle, d }) => (
              <div key={cardTitle} className="rounded-2xl border border-deep-foreground/15 p-5">
                <Icon className="h-6 w-6 text-accent" />
                <b className="mt-3 block font-display">{t(cardTitle)}</b>
                <p className="mt-1 text-sm opacity-70">{t(d)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FOR TEACHERS */}
      <section id="for-teachers" className="mx-auto max-w-7xl px-6 py-20">
        <div className="reveal max-w-2xl">
          <p className="text-sm font-bold uppercase tracking-wider text-primary">{t("For teachers")}</p>
          <h2 className="mt-2 text-3xl font-extrabold md:text-4xl">{t("Teach online with Madrasti.")}</h2>
          <p className="mt-4 text-muted-foreground">
            {t("Share what you know with families across Europe — Madrasti handles the rest.")}
          </p>
        </div>
        <div className="mt-8 flex flex-wrap gap-3">
          {teacherFeatures.map((f, k) => (
            <div key={f} className="reveal flex items-center gap-2 rounded-full border bg-card px-4 py-2.5 text-sm font-semibold" style={{ transitionDelay: `${k * 60}ms` }}>
              <BadgeCheck className="h-4 w-4 text-primary" /> {opt(f)}
            </div>
          ))}
        </div>
        <LocaleLink path="/register/tutor" className="reveal mt-10 inline-flex items-center gap-2 rounded-full bg-primary px-7 py-3.5 font-semibold text-primary-foreground transition-transform hover:-translate-y-0.5">
          {t("Become a Teacher")} <ArrowRight className="h-4 w-4 rtl:rotate-180" />
        </LocaleLink>
      </section>

      {/* APP DOWNLOAD */}
      <section id="app" className="relative isolate overflow-hidden bg-deep py-24 text-deep-foreground">
        <div className="animate-blob absolute -top-24 -start-24 h-80 w-80 rounded-full bg-glow/20 blur-3xl" aria-hidden />
        <div className="animate-blob absolute -bottom-32 -end-20 h-96 w-96 rounded-full bg-accent/15 blur-3xl" aria-hidden style={{ animationDelay: "-6s" }} />
        <div className="pattern absolute inset-0 opacity-[0.06]" aria-hidden />
        <div className="relative mx-auto max-w-3xl px-6 text-center">
          <img src={logoWhite.url} alt="Madrasti" className="reveal mx-auto h-14 w-auto object-contain sm:h-16" width={200} height={64} />
          <p className="reveal mt-6 text-sm font-bold uppercase tracking-wider text-accent">{t("The Madrasti parent app")}</p>
          <h2 className="reveal mt-3 font-display text-3xl font-extrabold md:text-5xl">{t("Download our parent app.")}</h2>
          <p className="reveal mx-auto mt-4 max-w-xl opacity-80">
            {t("Follow your children's learning week from your pocket — homework, attendance, messages and fees, all in one place. Free for parents.")}
          </p>
          <div className="reveal mt-8 flex flex-wrap justify-center gap-2.5">
            {appFeatures.map((f) => (
              <span key={f} className="rounded-full border border-deep-foreground/20 px-4 py-2 text-sm font-semibold">{opt(f)}</span>
            ))}
          </div>
          <div className="reveal mt-10 flex flex-wrap items-center justify-center gap-4">
            <a href="#" aria-label="Get it on Google Play" className="group flex items-center gap-3 rounded-2xl border border-deep-foreground/25 bg-deep-foreground/5 px-6 py-3 text-start transition-all hover:-translate-y-1 hover:border-accent/60 hover:bg-deep-foreground/10">
              <svg viewBox="0 0 24 24" className="h-8 w-8" aria-hidden>
                <path fill="#34D399" d="M3.6 1.8 13.7 12 3.6 22.2c-.4-.2-.6-.7-.6-1.3V3.1c0-.6.2-1.1.6-1.3Z" />
                <path fill="#FBBF24" d="m17.4 8.3-3.7 3.7L3.6 1.8c.3-.2.8-.3 1.3 0l12.5 6.5Z" />
                <path fill="#F87171" d="m17.4 15.7-12.5 6.5c-.5.3-1 .2-1.3 0l10.1-10.2 3.7 3.7Z" />
                <path fill="#60A5FA" d="M20.9 10.4c.9.5.9 2.7 0 3.2l-3.5 2.1-3.7-3.7 3.7-3.7 3.5 2.1Z" />
              </svg>
              <span>
                <span className="block text-[11px] uppercase tracking-wide opacity-70">{t("Get it on")}</span>
                <span className="block font-display text-lg font-bold leading-tight">Google Play</span>
              </span>
            </a>
            <a href="#" aria-label="Download on the App Store" className="group flex items-center gap-3 rounded-2xl border border-deep-foreground/25 bg-deep-foreground/5 px-6 py-3 text-start transition-all hover:-translate-y-1 hover:border-accent/60 hover:bg-deep-foreground/10">
              <Apple className="h-8 w-8" aria-hidden />
              <span>
                <span className="block text-[11px] uppercase tracking-wide opacity-70">{t("Download on the")}</span>
                <span className="block font-display text-lg font-bold leading-tight">App Store</span>
              </span>
            </a>
          </div>
          <p className="reveal mt-6 flex items-center justify-center gap-2 text-sm opacity-70">
            <Star className="h-4 w-4 fill-accent text-accent" /> {t("Loved by families · Free to download")}
          </p>
        </div>
      </section>

          </div>
    </PageShell>
  );
}
