import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  LayoutDashboard,
  BookOpen,
  Sparkles,
  ListOrdered,
  Library,
  PencilRuler,
  Puzzle,
  Image,
  ShieldCheck,
  Send,
  CircleCheck,
  Archive,
  ClipboardCheck,
  VolumeX,
  School,
  SlidersHorizontal,
  BarChart3,
  Settings,
  Search,
  Bell,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/button";
import { studyApi } from "@/lib/study-api";
import { useStudioCounts } from "@/lib/studio-review";
import "@/styles/study-studio.css";

type NavItem = {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
  countKey?: string;
};

type NavGroup = {
  title: string;
  tone: "teal" | "sky" | "amber" | "violet" | "slate";
  items: NavItem[];
};

const navigation: NavGroup[] = [
  {
    title: "مساحة العمل",
    tone: "teal",
    items: [
      { to: "/study/creation", label: "لوحة التحكم", icon: LayoutDashboard, end: true },
      { to: "/study/creation/curriculum", label: "تخطيط المناهج", icon: BookOpen },
      { to: "/study/creation/generation", label: "استوديو التوليد", icon: Sparkles },
      { to: "/study/creation/queue", label: "طابور التوليد", icon: ListOrdered, countKey: "queue" },
      { to: "/study/creation/lessons", label: "مكتبة الدروس", icon: Library, countKey: "lessons_total" },
      { to: "/study/creation/arabic-library", label: "المكتبة العربية", icon: Library, countKey: "mad_ar" },
    ],
  },
  {
    title: "التحرير والوسائط",
    tone: "sky",
    items: [
      { to: "/study/creation/audio-studio", label: "استوديو التسجيل البشري", icon: Image },
      { to: "/study/creation/image-jobs", label: "طابور صور الدفعة 01", icon: Image },
      { to: "/study/creation/editor", label: "محرر الدروس", icon: PencilRuler },
      { to: "/study/creation/media-completion", label: "اكتمال الوسائط التعليمية", icon: Image },
      { to: "/study/creation/vocabulary", label: "مكتبة المفردات", icon: BookOpen },
      { to: "/study/creation/sounds", label: "مكتبة الأصوات التعليمية", icon: Image },
      { to: "/study/creation/pronunciation-lab", label: "مختبر النطق والأصوات", icon: Image },
      { to: "/study/creation/icons", label: "مكتبة الأيقونات", icon: Image },
      { to: "/study/creation/characters", label: "الشخصيات الثابتة", icon: Image },
      { to: "/study/creation/images", label: "مكتبة الصور", icon: Image },
      { to: "/study/creation/rewards", label: "المكافآت والمؤثرات", icon: Image },
    ],
  },
  {
    title: "الألعاب والشرح",
    tone: "amber",
    items: [
      { to: "/study/creation/games", label: "مكتبة الألعاب", icon: Puzzle },
      { to: "/study/creation/templates", label: "قوالب الألعاب", icon: Puzzle },
      { to: "/study/creation/visual-teaching", label: "قوالب الشرح المرئي", icon: BookOpen },
      { to: "/study/creation/game-lab", label: "مختبر الألعاب", icon: Puzzle },
      { to: "/study/creation/import-game", label: "استيراد لعبة", icon: Puzzle },
    ],
  },
  {
    title: "المراجعة والتوزيع",
    tone: "violet",
    items: [
      { to: "/study/creation/audio-review", label: "مراجعة واعتماد الأصوات", icon: ShieldCheck },
      { to: "/study/creation/quality", label: "الجودة والمراجعة", icon: ShieldCheck, countKey: "quality_open" },
      { to: "/study/creation/experimental", label: "تجريبي و مؤرشف", icon: Archive, countKey: "holding" },
      { to: "/study/creation/review", label: "قيد المراجعة (صوت)", icon: ClipboardCheck, countKey: "audio_review" },
      { to: "/study/creation/review-silent", label: "قيد المراجعة (بدون صوت)", icon: VolumeX, countKey: "silent_review" },
      { to: "/study/creation/publishing", label: "معتمد — جاهز للنشر", icon: Send, countKey: "approved" },
      { to: "/study/creation/published", label: "المنشور", icon: CircleCheck, countKey: "published" },
      { to: "/study/creation/schools", label: "المدارس والتوزيع", icon: School },
    ],
  },
  {
    title: "الإعدادات",
    tone: "slate",
    items: [
      { to: "/study/creation/providers", label: "إعدادات الذكاء الاصطناعي", icon: SlidersHorizontal },
      { to: "/study/creation/costs", label: "الاستخدام والتكاليف", icon: BarChart3 },
      { to: "/study/creation/h5p-admin", label: "إعدادات متقدمة", icon: Settings },
      { to: "/study/creation/settings", label: "إعدادات النظام", icon: Settings },
    ],
  },
];

const flatNav = navigation.flatMap((g) => g.items);

export function StudioShell({ children }: { children?: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [menu, setMenu] = useState(false);
  const [status, setStatus] = useState<Record<string, unknown> | null>(null);
  const counts: Record<string, number> = useStudioCounts().data ?? {};
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    void studyApi
      .status()
      .then(setStatus)
      .catch((e) => setError(e instanceof Error ? e.message : "Access denied"));
  }, []);

  const current = flatNav.find((n) =>
    n.end ? pathname === n.to : pathname === n.to || pathname.startsWith(`${n.to}/`),
  );

  if (error) {
    const isNetwork = /failed to fetch|networkerror|load failed/i.test(error);
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6" dir="rtl">
        <div className="max-w-md rounded-2xl border bg-card p-6 text-center">
          <h1 className="text-xl font-bold">استوديو التعلم</h1>
          <p className="mt-2 text-sm text-muted-foreground">{error}</p>
          <p className="mt-2 text-xs text-muted-foreground">
            {isNetwork
              ? "تعذّر الاتصال بخادم التعلم. جرّب التحديث أو ارجع للوحة الإدارة."
              : "يتطلب تفعيل الوحدة وقائمة حسابات الاختبار، أو صلاحية مسؤول منصة مسموح له."}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <Button asChild>
              <a href="/dashboard/dashboard">العودة للوحة الإدارة</a>
            </Button>
            <Button variant="outline" asChild>
              <a href="/dashboard">لوحة التحكم</a>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="studio-shell" dir="rtl">
      <aside className={`sidebar ${menu ? "open" : ""}`}>
        <div className="brand">
          <BrandLogo className="brand-logo" />
        </div>
        <div className="sidebar-nav">
          {navigation.map((group) => (
            <div key={group.title} className={`nav-section tone-${group.tone}`}>
              <div className="nav-group">{group.title}</div>
              {group.items.map((n) => {
                const active =
                  pathname === n.to || (!n.end && pathname.startsWith(`${n.to}/`));
                const count =
                  n.countKey && counts[n.countKey] != null ? Number(counts[n.countKey]) : null;
                return (
                  <Link
                    key={n.to}
                    to={n.to}
                    className={`nav-item ${active ? "active" : ""}`}
                    onClick={() => setMenu(false)}
                  >
                    {count != null && count > 0 ? (
                      <span className="nav-count" aria-label={`${count}`}>
                        {count}
                      </span>
                    ) : null}
                    <n.icon />
                    <span className="nav-item-label">{n.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
        <div className="sidebar-foot">
          <ShieldCheck size={21} className="text-primary" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium">إدارة منصة مدرستي</div>
            <div className="text-[10px] text-muted-foreground mt-1">
              {status?.paid_generation_enabled ? "التوليد المدفوع مفعّل" : "التوليد المدفوع متوقف"}
            </div>
            <a
              href="/dashboard/dashboard"
              className="mt-2 inline-flex text-[11px] font-bold text-primary hover:underline"
            >
              العودة للوحة الإدارة
            </a>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <Button variant="ghost" size="icon" className="mobile-menu" aria-label="القائمة" onClick={() => setMenu(!menu)}>
            {menu ? <X /> : <Menu />}
          </Button>
          <Button variant="outline" size="sm" className="topbar-back-admin" asChild>
            <a href="/dashboard/dashboard" title="العودة إلى لوحة إدارة المنصة">
              <ChevronRight size={16} />
              <span>العودة للوحة الإدارة</span>
            </a>
          </Button>
          <div className="breadcrumb">
            <span>مساحة العمل</span>
            <ChevronLeft size={13} />
            <span className="text-foreground">{current?.label}</span>
          </div>
          <div className="top-tools">
            <form
              className="top-search"
              onSubmit={(e) => {
                e.preventDefault();
                window.location.href = "/study/creation/lessons";
              }}
            >
              <Search size={16} className="text-muted-foreground" />
              <input
                aria-label="البحث في الاستوديو"
                placeholder="ابحث في الاستوديو..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </form>
            <span className="demo-label">بيئة اختبار</span>
            <Button variant="ghost" size="icon" title="التنبيهات">
              <Bell />
            </Button>
          </div>
        </header>
        <main className="main">
          {children ?? <Outlet />}
          <footer className="footer">
            <span>مدرستي • استوديو التعلم بالذكاء الاصطناعي</span>
            <span dir="ltr">Madrasti Learning Studio · 2026</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
