import { Link, Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import "@/styles/quran-studio.css";
import { tx, useLang } from "@/lib/i18n";

/**
 * List/overview + session routes redirect into the main dashboard (keeps side menu).
 * Homework detail can stay here with a thin top bar only.
 */
export const Route = createFileRoute("/study/quran")({
  beforeLoad: ({ location }) => {
    const path = location.pathname.replace(/\/$/, "") || "/study/quran";
    const sessionMatch = path.match(/\/session\/(\d+)$/);
    if (sessionMatch) {
      throw redirect({
        to: "/dashboard/$page",
        params: { page: "quran" },
        search: { sid: Number(sessionMatch[1]) },
      });
    }
    if (/\/homework\/[^/]+$/.test(path)) return;

    if (path.endsWith("/revision")) {
      throw redirect({ to: "/dashboard/$page", params: { page: "quran" }, search: { qtab: "today" } });
    }
    if (path.endsWith("/plan")) {
      throw redirect({ to: "/dashboard/$page", params: { page: "quran" }, search: { qtab: "plan" } });
    }
    if (path.endsWith("/progress")) {
      throw redirect({ to: "/dashboard/$page", params: { page: "quran" }, search: { qtab: "progress" } });
    }
    if (path.endsWith("/homework")) {
      throw redirect({ to: "/dashboard/$page", params: { page: "homework" }, search: {} });
    }
    throw redirect({ to: "/dashboard/$page", params: { page: "quran" }, search: {} });
  },
  component: QuranFocusShell,
});

function QuranFocusShell() {
  const { lang } = useLang();
  return (
    <div className="quran-studio quran-embed min-h-screen" dir={lang === "ar" ? "rtl" : "ltr"}>
      <div className="border-b border-[var(--q-line)] bg-white/90 px-4 py-3 md:px-8">
        <Link
          to="/dashboard/$page"
          params={{ page: "quran" }}
          search={{}}
          className="btn soft"
          style={{ textDecoration: "none" }}
        >
          {tx("← Back to Quran", "→ العودة إلى القرآن")}
        </Link>
        <span className="ms-3 text-sm text-[var(--q-muted)]">{tx("Homework session", "جلسة الواجب")}</span>
      </div>
      <div className="px-4 py-5 md:px-8">
        <Outlet />
      </div>
    </div>
  );
}
