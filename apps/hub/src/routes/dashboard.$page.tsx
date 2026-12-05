import { createFileRoute, Link } from "@tanstack/react-router";
import { dashboards } from "@/data/dashboards";
import { SchoolTheme } from "@/components/dash/SchoolTheme";
import { RegistrationDetails } from "@/components/dash/RegistrationDetails";
import { AdminInvites } from "@/components/dash/AdminInvites";
import { AdminApprovals } from "@/components/dash/AdminApprovals";
import { SchoolOps } from "@/components/dash/SchoolOps";
import { SchoolModules } from "@/components/dash/SchoolModules";
import { SchoolInteractiveLearning } from "@/components/dash/SchoolInteractiveLearning";
import { SchoolParents } from "@/components/dash/SchoolParents";
import { SchoolJoinQr } from "@/components/dash/SchoolJoinQr";
import { ParentLive } from "@/components/dash/ParentLive";
import { SchoolFees } from "@/components/dash/SchoolFees";
import { ParentFees } from "@/components/dash/ParentFees";
import { AdminProducts } from "@/components/dash/AdminProducts";
import { SchoolLive } from "@/components/dash/SchoolLive";
import { ParentLiveClasses } from "@/components/dash/ParentLiveClasses";
import { TutorLive } from "@/components/dash/TutorLive";
import { SchoolAnnouncements } from "@/components/dash/SchoolAnnouncements";
import { SchoolEnquiries } from "@/components/dash/SchoolEnquiries";
import { ParentUpdates } from "@/components/dash/ParentUpdates";
import { AdminPlatformSettings } from "@/components/dash/AdminPlatformSettings";
import { AdminSeo } from "@/components/dash/AdminSeo";
import { AdminOps } from "@/components/dash/AdminOps";
import { TutorOps } from "@/components/dash/TutorOps";
import { TutorHome } from "@/components/dash/TutorHome";
import { SchoolHome } from "@/components/dash/SchoolHome";
import { ParentExtras } from "@/components/dash/ParentExtras";
import { SchoolStaff } from "@/components/dash/SchoolStaff";
import { RoleOverview } from "@/components/dash/RoleOverview";
import { SafeguardingCases } from "@/components/dash/SafeguardingCases";
import { MarketingCampaigns } from "@/components/dash/MarketingCampaigns";
import { AdminPlatformPages } from "@/components/dash/AdminPlatformPages";
import { AdminTeachingCatalog } from "@/components/dash/AdminTeachingCatalog";
import { AdminEmailTemplates } from "@/components/dash/AdminEmailTemplates";
import { ParentMeetingsPanel } from "@/components/dash/ParentMeetingsPanel";
import { SchoolHr } from "@/components/dash/SchoolHr";
import { SchoolReports } from "@/components/dash/SchoolReports";
import { SchoolExpenses } from "@/components/dash/SchoolExpenses";
import { SchoolTeacherPay } from "@/components/dash/SchoolTeacherPay";
import { SchoolLeave } from "@/components/dash/SchoolLeave";
import { SchoolAccounting } from "@/components/dash/SchoolAccounting";
import { SchoolHrSettings } from "@/components/dash/SchoolHrSettings";
import { AdminFrappe } from "@/components/dash/AdminFrappe";
import { AdminHrFinance } from "@/components/dash/AdminHrFinance";
import { AdminMonitor } from "@/components/dash/AdminMonitor";
import { AdminCashouts } from "@/components/dash/AdminCashouts";
import { AdminBookingPayments } from "@/components/dash/AdminBookingPayments";
import { AdminCurrencyLedger } from "@/components/dash/AdminCurrencyLedger";
import { QuranPlatform } from "@/components/dash/QuranPlatform";
import { SelfStudyAdmin } from "@/components/dash/SelfStudyAdmin";
import { ParentSelfStudy } from "@/components/dash/ParentSelfStudy";

export const Route = createFileRoute("/dashboard/$page")({
  validateSearch: (search: Record<string, unknown>): { drawer?: "settings" } =>
    search["drawer"] === "settings" ? { drawer: "settings" } : {},
  head: ({ params }) => ({
    meta: [
      { title: `${params.page} — Madrasti dashboard` },
      { name: "description", content: "Manage your Madrasti account and school or tutor settings." },
      { property: "og:title", content: `${params.page} — Madrasti dashboard` },
      { property: "og:description", content: "Manage your Madrasti account and settings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PageView,
});

function PageView() {
  const { page } = Route.useParams();
  const { user } = Route.useRouteContext();

  if (user.role === "admin") {
    if (page === "dashboard") return <AdminMonitor />;
    if (page === "studyStudio") {
      if (typeof window !== "undefined") window.location.assign("/study/creation");
      return <div className="p-8 text-sm text-muted-foreground">Opening Learning Studio…</div>;
    }
    if (
      page === "quranOverview" ||
      page === "quranLibrary" ||
      page === "quranReciters" ||
      page === "quranMemorisation" ||
      page === "quranSettings" ||
      page === "quranMonitor"
    ) {
      return <QuranPlatform page={page} />;
    }
    if (page.startsWith("ss")) {
      return <SelfStudyAdmin page={page} />;
    }
    if (page === "cashouts") return <AdminCashouts />;
    if (page === "bookingPayments") return <AdminBookingPayments />;
    if (page === "currencyLedger") return <AdminCurrencyLedger />;
    if (page === "invites") return <AdminInvites />;
    if (page === "approvals") return <AdminApprovals />;
    if (page === "products") return <AdminProducts />;
    if (page === "settings") return <AdminPlatformSettings />;
    if (page === "frappe") return <AdminFrappe />;
    if (page === "hrFinanceAdmin") return <AdminHrFinance />;
    if (page === "teachingCatalog") return <AdminTeachingCatalog />;
    if (page === "emailTemplates") return <AdminEmailTemplates />;
    if (page === "seo") return <AdminSeo />;
    if (page === "schools" || page === "tutors" || page === "users" || page === "orders") {
      return <AdminOps page={page} />;
    }
    if (page === "safeguarding") return <SafeguardingCases scope="admin" />;
    if (page === "campaigns") return <MarketingCampaigns scope="admin" />;
    if (
      page === "subscriptions" ||
      page === "tutorVerification" ||
      page === "onlineOps" ||
      page === "risk" ||
      page === "apiOps"
    ) {
      return <AdminPlatformPages page={page} />;
    }
  }

  if (user.role === "school") {
    if (page === "dashboard") return <SchoolHome />;
    if (page === "theme") return <SchoolTheme />;
    if (page === "registration") return <RegistrationDetails role="school" />;
    if (page === "classes" || page === "students" || page === "attendance") return <SchoolOps page={page} />;
    if (page === "modules") return <SchoolModules />;
    if (page === "parents" || page === "families") return <SchoolParents />;
    if (page === "qr") return <SchoolJoinQr />;
    if (page === "finance") return <SchoolFees />;
    if (page === "expenses") return <SchoolExpenses />;
    if (page === "reports") return <SchoolReports />;
    if (page === "hr") return <SchoolHr />;
    if (page === "teacherPay") return <SchoolTeacherPay />;
    if (page === "leave") return <SchoolLeave />;
    if (page === "accounting") return <SchoolAccounting />;
    if (page === "hrSettings") return <SchoolHrSettings />;
    if (page === "live") return <SchoolLive />;
    if (page === "announcements") return <SchoolAnnouncements />;
    if (page === "enquiries") return <SchoolEnquiries />;
    if (page === "staff" || page === "settings" || page === "messages") return <SchoolStaff page={page} />;
    if (page === "account") return <ParentExtras page="account" />;
    if (page === "safeguarding") return <SafeguardingCases scope="school" />;
    if (page === "campaigns") return <MarketingCampaigns scope="school" />;
    if (page === "ilOverview") return <SchoolInteractiveLearning page="overview" fullNav />;
    if (page === "ilLibrary") return <SchoolInteractiveLearning page="library" fullNav />;
    if (page === "ilBuilder") return <SchoolInteractiveLearning page="builder" fullNav />;
    if (page === "ilHomework") return <SchoolInteractiveLearning page="homework" fullNav />;
    if (page === "ilCurriculum") return <SchoolInteractiveLearning page="curriculum" fullNav />;
    if (page === "ilMonitor") return <SchoolInteractiveLearning page="monitor" fullNav />;
    if (page === "ilReports") return <SchoolInteractiveLearning page="reports" fullNav />;
    if (page === "ilSubscription") return <SchoolInteractiveLearning page="subscription" fullNav />;
  }

  if (user.role === "school_teacher") {
    if (page === "home") return <RoleOverview title="Teacher home" />;
    if (page === "classes" || page === "students" || page === "attendance") return <SchoolOps page={page} />;
    if (page === "live") return <SchoolLive />;
    if (page === "announcements") return <SchoolAnnouncements />;
    if (page === "messages") return <SchoolStaff page="messages" />;
    if (page === "availability") return <ParentMeetingsPanel mode="school" />;
    if (page === "account") return <ParentExtras page="account" />;
    if (page === "ilLibrary") return <SchoolInteractiveLearning page="library" />;
    if (page === "ilBuilder") return <SchoolInteractiveLearning page="builder" />;
    if (page === "ilHomework") return <SchoolInteractiveLearning page="homework" />;
    if (page === "ilMonitor") return <SchoolInteractiveLearning page="monitor" />;
  }

  if (user.role === "school_assistant") {
    if (page === "home") return <RoleOverview title="Assistant home" subtitle="Tasks from your linked teacher will appear here." />;
    if (page === "students" || page === "attendance") return <SchoolOps page={page} />;
    if (page === "messages") return <SchoolStaff page="messages" />;
    if (page === "account") return <ParentExtras page="account" />;
  }

  if (user.role === "tutor") {
    if (page === "home") return <TutorHome />;
    if (page === "live") return <TutorLive />;
    if (page === "registration") return <RegistrationDetails role="tutor" />;
    if (page === "availability") return <ParentMeetingsPanel mode="tutor" />;
    if (page === "classes" || page === "bookings" || page === "students" || page === "profile" || page === "profit") {
      return <TutorOps page={page} />;
    }
    if (page === "messages") return <ParentExtras page="messages" />;
    if (page === "account") return <ParentExtras page="account" />;
  }

  if (user.role === "parent") {
    if (page === "dashboard") return <RoleOverview title="Family dashboard" />;
    if (page === "payments") return <ParentFees />;
    if (page === "live") return <ParentLiveClasses />;
    if (page === "updates") return <ParentUpdates />;
    if (page === "selfStudy") return <ParentSelfStudy />;
    if (page === "children" || page === "attendance") return <ParentLive page={page} />;
    if (page === "myschools" || page === "courses" || page === "messages" || page === "account") {
      return <ParentExtras page={page} />;
    }
  }

  const spec = dashboards[user.role].find((p) => p.id === page);
  if (!spec) {
    return (
      <div className="py-20 text-center">
        <p className="text-lg font-semibold">Page not found</p>
        <Link to="/dashboard" className="text-primary">
          Back to dashboard
        </Link>
      </div>
    );
  }
  return (
    <div className="py-16 text-center">
      <p className="text-lg font-semibold">{spec.label}</p>
      <p className="mt-2 text-sm text-muted-foreground">This page is not available yet.</p>
    </div>
  );
}
