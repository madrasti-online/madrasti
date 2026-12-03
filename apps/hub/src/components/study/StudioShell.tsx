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
  School,
  SlidersHorizontal,
  BarChart3,
  Settings,
  Search,
  Bell,
  ChevronLeft,
  Menu,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { studyApi } from "@/lib/study-api";
import "@/styles/study-studio.css";

const navigation = [
  { to: "/study/creation", label: "لوحة التحكم", icon: LayoutDashboard, end: true },
  { to: "/study/creation/curriculum", label: "تخطيط المناهج", icon: BookOpen },
  { to: "/study/creation/generation", label: "استوديو التوليد", icon: Sparkles },
  { to: "/study/creation/queue", label: "طابور التوليد", icon: ListOrdered },
  { to: "/study/creation/lessons", label: "مكتبة الدروس", icon: Library },
  { to: "/study/creation/editor", label: "محرر الدروس", icon: PencilRuler },
  { to: "/study/creation/games", label: "مكتبة الألعاب", icon: Puzzle },
  { to: "/study/creation/templates", label: "قوالب الألعاب", icon: Puzzle },
  { to: "/study/creation/visual-teaching", label: "قوالب الشرح المرئي", icon: BookOpen },
  { to: "/study/creation/game-lab", label: "مختبر الألعاب", icon: Puzzle },
  { to: "/study/creation/import-game", label: "استيراد لعبة", icon: Puzzle },
  { to: "/study/creation/icons", label: "مكتبة الأيقونات", icon: Image },
  { to: "/study/creation/characters", label: "الشخصيات الثابتة", icon: Image },
  { to: "/study/creation/images", label: "مكتبة الصور", icon: Image },
  { to: "/study/creation/media-completion", label: "اكتمال الوسائط التعليمية", icon: Image },
  { to: "/study/creation/vocabulary", label: "مكتبة المفردات", icon: BookOpen },
  { to: "/study/creation/sounds", label: "مكتبة الأصوات التعليمية", icon: Image },
  { to: "/study/creation/pronunciation-lab", label: "مختبر النطق والأصوات", icon: Image },
  { to: "/study/creation/audio-review", label: "مراجعة واعتماد الأصوات", icon: ShieldCheck },
  { to: "/study/creation/rewards", label: "المكافآت والمؤثرات", icon: Image },
  { to: "/study/creation/quality", label: "الجودة والمراجعة", icon: ShieldCheck },
  { to: "/study/creation/publishing", label: "النشر والإصدارات", icon: Send },
  { to: "/study/creation/schools", label: "المدارس والتوزيع", icon: School },
  { to: "/study/creation/providers", label: "إعدادات الذكاء الاصطناعي", icon: SlidersHorizontal },
  { to: "/study/creation/costs", label: "الاستخدام والتكاليف", icon: BarChart3 },
  { to: "/study/creation/h5p-admin", label: "إعدادات متقدمة", icon: Settings },
  { to: "/study/creation/settings", label: "إعدادات النظام", icon: Settings },
] as const;

export function StudioShell({ children }: { children?: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [menu, setMenu] = useState(false);
  const [status, setStatus] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    void studyApi
      .status()
      .then(setStatus)
      .catch((e) => setError(e instanceof Error ? e.message : "Access denied"));
  }, []);

  const current = navigation.find((n) =>
    n.end ? pathname === n.to : pathname === n.to || pathname.startsWith(`${n.to}/`),
  );

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6" dir="rtl">
        <div className="max-w-md rounded-2xl border bg-card p-6 text-center">
          <h1 className="text-xl font-bold">استوديو التعلم</h1>
          <p className="mt-2 text-sm text-muted-foreground">{error}</p>
          <p className="mt-2 text-xs text-muted-foreground">
            يتطلب تفعيل الوحدة وقائمة حسابات الاختبار.
          </p>
          <Button asChild className="mt-4">
            <Link to="/dashboard">العودة للوحة التحكم</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="studio-shell" dir="rtl">
      <aside className={`sidebar ${menu ? "open" : ""}`}>
        <div className="brand">
          <div className="brand-symbol">
            <BookOpen size={25} />
          </div>
          <div>
            <div className="brand-name">
              مدرستي<span className="text-primary">.</span>
            </div>
            <div className="brand-caption" dir="ltr">
              AI LEARNING STUDIO
            </div>
          </div>
        </div>
        <div className="sidebar-nav">
          {navigation.map((n, i) => (
            <div key={n.to}>
              {i === 0 && <div className="nav-group">مساحة العمل</div>}
              {i === 6 && <div className="nav-group">الألعاب والشرح</div>}
              {i === 11 && <div className="nav-group">الشخصيات والوسائط</div>}
              {i === 20 && <div className="nav-group">المراجعة والتوزيع</div>}
              {i === 23 && <div className="nav-group">إعدادات الذكاء الاصطناعي</div>}
              <Link
                to={n.to}
                className={`nav-item ${pathname === n.to || (!n.end && pathname.startsWith(n.to + "/")) ? "active" : ""}`}
                onClick={() => setMenu(false)}
              >
                <n.icon />
                <span>{n.label}</span>
              </Link>
            </div>
          ))}
        </div>
        <div className="sidebar-foot">
          <ShieldCheck size={21} className="text-primary" />
          <div>
            <div className="text-xs font-medium">إدارة منصة مدرستي</div>
            <div className="text-[10px] text-muted-foreground mt-1">
              {status?.paid_generation_enabled ? "التوليد المدفوع مفعّل" : "التوليد المدفوع متوقف"}
            </div>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <Button variant="ghost" size="icon" className="mobile-menu" aria-label="القائمة" onClick={() => setMenu(!menu)}>
            {menu ? <X /> : <Menu />}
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
