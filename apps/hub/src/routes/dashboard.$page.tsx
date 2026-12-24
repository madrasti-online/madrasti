import { createFileRoute, Link, Navigate, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { dashboards } from "@/data/dashboards";
import { SchoolTheme } from "@/components/dash/SchoolTheme";
import { RegistrationDetails } from "@/components/dash/RegistrationDetails";
import { AdminInvites } from "@/components/dash/AdminInvites";
import { AdminApprovals } from "@/components/dash/AdminApprovals";
import { SchoolOps } from "@/components/dash/SchoolOps";
import { SchoolModules } from "@/components/dash/SchoolModules";
import { AdminSchoolModules } from "@/components/dash/AdminSchoolModules";
import { SchoolInteractiveLearning } from "@/components/dash/SchoolInteractiveLearning";
import { SchoolParents } from "@/components/dash/SchoolParents";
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
import { AdminFreeQuran } from "@/components/dash/AdminFreeQuran";
import { AdminFreeAppDemo } from "@/components/dash/AdminFreeAppDemo";
import { AdminCreateWorksheets } from "@/components/dash/AdminCreateWorksheets";
import { StudentWorksheets } from "@/components/dash/StudentWorksheets";
import { AdminSeo } from "@/components/dash/AdminSeo";
import { AdminBlog } from "@/components/dash/AdminBlog";
import { AdminOps } from "@/components/dash/AdminOps";
import { TutorOps } from "@/components/dash/TutorOps";
import { TutorHome } from "@/components/dash/TutorHome";
import { TutorArabicLevel } from "@/components/dash/TutorArabicLevel";
import { TutorMessages, MessagesInbox } from "@/components/dash/TutorMessages";
import { ParentSchools } from "@/components/dash/ParentSchools";
import { ParentActivities } from "@/components/dash/ParentActivities";
import { SchoolActivities } from "@/components/dash/SchoolActivities";
import { SchoolHome } from "@/components/dash/SchoolHome";
import { TeacherSchoolHome } from "@/components/dash/TeacherSchoolHome";
import { TeacherProgressNotes } from "@/components/dash/TeacherProgressNotes";
import { AssistantSchoolHome } from "@/components/dash/AssistantSchoolHome";
import { SchoolLinking } from "@/components/dash/school/SchoolLinking";
import { SchoolFeesPro } from "@/components/dash/school/SchoolFeesPro";
import { SchoolInbox } from "@/components/dash/school/SchoolInbox";
import { SchoolTimetable } from "@/components/dash/school/SchoolTimetable";
import { SchoolGradebook } from "@/components/dash/school/SchoolGradebook";
import { SchoolRoles } from "@/components/dash/school/SchoolRoles";
import { ParentReportCards, ParentTimetable } from "@/components/dash/school/ParentSchoolViews";
import { ParentExtras } from "@/components/dash/ParentExtras";
import { SchoolStaff } from "@/components/dash/SchoolStaff";
import { RoleOverview } from "@/components/dash/RoleOverview";
import { SafeguardingCases } from "@/components/dash/SafeguardingCases";
import { ReportSafetyConcern } from "@/components/dash/ReportSafetyConcern";
import { MarketingCampaigns } from "@/components/dash/MarketingCampaigns";
import { AdminPlatformPages } from "@/components/dash/AdminPlatformPages";
import { AdminTeachingCatalog } from "@/components/dash/AdminTeachingCatalog";
import { AdminEmailTemplates } from "@/components/dash/AdminEmailTemplates";
import { AdminAudit } from "@/components/dash/AdminAudit";
import { FamilyTutorWork } from "@/components/dash/FamilyTutorWork";
import { AdminLegalPolicies } from "@/components/dash/AdminLegalPolicies";
import { AdminPublicI18n } from "@/components/dash/AdminPublicI18n";
import { ParentMeetingsPanel } from "@/components/dash/ParentMeetingsPanel";
import { SchoolHr } from "@/components/dash/SchoolHr";
import { SchoolReports } from "@/components/dash/SchoolReports";
import { SchoolExpenses } from "@/components/dash/SchoolExpenses";
import { SchoolTeacherPay } from "@/components/dash/SchoolTeacherPay";
import { SchoolLeave } from "@/components/dash/SchoolLeave";
import { SchoolAccounting } from "@/components/dash/SchoolAccounting";
import { SchoolHrSettings } from "@/components/dash/SchoolHrSettings";
import { AdminFrappe } from "@/components/dash/AdminFrappe";
import { AdminEngagement } from "@/components/dash/AdminEngagement";
import { AdminHrFinance } from "@/components/dash/AdminHrFinance";
import { AdminMonitor } from "@/components/dash/AdminMonitor";
import { AdminCashouts } from "@/components/dash/AdminCashouts";
import { AdminMuhaffiz } from "@/components/dash/AdminMuhaffiz";
import { ParentTutorPacks, TutorCreditPacks } from "@/components/dash/TutorCreditPacks";
import { MuhaffizInbox } from "@/components/quran/QuranRecitationPanel";
import { AdminBookingPayments } from "@/components/dash/AdminBookingPayments";
import { AdminCurrencyLedger } from "@/components/dash/AdminCurrencyLedger";
import { QuranPlatform } from "@/components/dash/QuranPlatform";
import { SchoolQuran } from "@/components/dash/SchoolQuran";
import { ParentQuran } from "@/components/dash/ParentQuran";
import { StudentQuran, type QuranTab } from "@/components/dash/StudentQuran";

const QURAN_TABS = new Set(["overview", "today", "plan", "progress", "homework"]);
import { SelfStudyAdmin } from "@/components/dash/SelfStudyAdmin";
import { ParentSelfStudy } from "@/components/dash/ParentSelfStudy";
import { ParentFamilyHome } from "@/components/dash/ParentFamilyHome";
import { ParentFindSchool, ParentFindTutor } from "@/components/dash/ParentFind";
import { StudentArabic } from "@/components/self-study/StudentArabic";
import { StudentMenuLocked } from "@/components/dash/StudentMenuLocked";
import { SCHOOL_PAGE_IDS, SELF_STUDY_PAGE_IDS, filterStudentPages, useStudentMenuAccess } from "@/lib/student-menu";

export const Route = createFileRoute("/dashboard/$page")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { drawer?: "settings"; qtab?: QuranTab; sid?: number } => {
    const out: { drawer?: "settings"; qtab?: QuranTab; sid?: number } = {};
    if (search["drawer"] === "settings") out.drawer = "settings";
    const qtab = String(search["qtab"] || "");
    if (QURAN_TABS.has(qtab)) out.qtab = qtab as QuranTab;
    const sidRaw = search["sid"];
    const sid = typeof sidRaw === "number" ? sidRaw : Number(sidRaw);
    if (Number.isFinite(sid) && sid > 0) out.sid = sid;
    return out;
  },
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
  const search = Route.useSearch();
  const navigate = useNavigate();
  const menuAccessQ = useStudentMenuAccess(user.role === "student", user.id);

  // Soft-nav into Studio so the JWT session stays in the same SPA context.
  useEffect(() => {
    if (page === "studyStudio") {
      void navigate({ to: "/study/creation" });
    }
  }, [page, navigate]);

  if (page === "studyStudio") {
    return <div className="p-8 text-sm text-muted-foreground">Opening Learning Studio…</div>;
  }

  if (user.role === "admin") {
    if (page === "dashboard") return <AdminMonitor />;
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
    if (page === "muhaffizService") return <AdminMuhaffiz />;
    if (page === "bookingPayments") return <AdminBookingPayments />;
    if (page === "currencyLedger") return <AdminCurrencyLedger />;
    if (page === "invites") return <AdminInvites />;
    if (page === "approvals") return <AdminApprovals />;
    if (page === "products") return <AdminProducts />;
    if (page === "settings") return <AdminPlatformSettings />;
    if (page === "freeQuran") return <AdminFreeQuran />;
    if (page === "freeAppDemo") return <AdminFreeAppDemo />;
    if (page === "createWorksheets") return <AdminCreateWorksheets />;
    if (page === "frappe") return <AdminFrappe />;
    if (page.startsWith("ce")) return <AdminEngagement page={page} />;
    if (page === "hrFinanceAdmin") return <AdminHrFinance />;
    if (page === "teachingCatalog") return <AdminTeachingCatalog />;
    if (page === "schoolModules") return <AdminSchoolModules />;
    if (page === "emailTemplates") return <AdminEmailTemplates />;
    if (page === "legalPolicies") return <AdminLegalPolicies />;
    if (page === "publicI18n") return <AdminPublicI18n />;
    if (page === "audit") return <AdminAudit />;
    if (page === "seo") return <AdminSeo />;
    if (page === "blog") return <AdminBlog />;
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

  if (user.role === "school" || user.role === "school_manager" || user.role === "school_accountant") {
    if (page === "dashboard") return user.role === "school_accountant" ? <SchoolFeesPro /> : <SchoolHome />;
    if (page === "theme") return <SchoolTheme />;
    if (page === "registration") return <RegistrationDetails role="school" />;
    if (page === "classes" || page === "students" || page === "attendance") return <SchoolOps page={page} canEdit={user.role === "school" || user.role === "school_manager"} />;
    if (page === "modules") return <SchoolModules />;
    if (page === "parents" || page === "families") return <SchoolParents />;
    if (page === "qr") return <SchoolParents />;
    if (page === "finance") return <SchoolFeesPro />;
    if (page === "feesLegacy") return <SchoolFees />;
    if (page === "linking") return <SchoolLinking />;
    if (page === "timetable") return <SchoolTimetable />;
    if (page === "grades") return <SchoolGradebook />;
    if (page === "roles") return <SchoolRoles />;
    if (page === "messages") return <SchoolInbox />;
    if (page === "expenses") return <SchoolExpenses />;
    if (page === "reports") return <SchoolReports />;
    if (page === "hr") return <SchoolHr />;
    if (page === "teacherPay") return <SchoolTeacherPay />;
    if (page === "leave") return <SchoolLeave mode="admin" />;
    if (page === "accounting") return <SchoolAccounting />;
    if (page === "hrSettings") return <SchoolHrSettings />;
    if (page === "live") return <SchoolLive />;
    if (page === "announcements") return <SchoolAnnouncements />;
    if (page === "enquiries") return <SchoolEnquiries />;
    if (page === "activities") return <SchoolActivities />;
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
    if (page === "quranSchool" || page === "quranAssign" || page === "quranHomework" || page === "quranReview") {
      return <SchoolQuran page={page} fullNav />;
    }
  }

  if (user.role === "school_teacher") {
    if (page === "home") return <TeacherSchoolHome />;
    if (page === "classes" || page === "students" || page === "attendance") return <SchoolOps page={page} />;
    if (page === "live") return <SchoolLive />;
    if (page === "announcements") return <SchoolAnnouncements />;
    if (page === "timetable") return <SchoolTimetable />;
    if (page === "grades") return <SchoolGradebook />;
    if (page === "progressNotes") return <TeacherProgressNotes />;
    if (page === "messages") return <SchoolInbox />;
    if (page === "availability") return <ParentMeetingsPanel mode="school" />;
    if (page === "leave") return <SchoolLeave mode="self" />;
    if (page === "account") return <ParentExtras page="account" />;
    if (page === "reportSafety") return <ReportSafetyConcern />;
    if (page === "ilLibrary") return <SchoolInteractiveLearning page="library" />;
    if (page === "ilBuilder") return <SchoolInteractiveLearning page="builder" />;
    if (page === "ilHomework") return <SchoolInteractiveLearning page="homework" />;
    if (page === "ilMonitor") return <SchoolInteractiveLearning page="monitor" />;
    if (page === "quranAssign" || page === "quranHomework" || page === "quranReview") {
      return <SchoolQuran page={page} />;
    }
  }

  if (user.role === "school_assistant") {
    if (page === "home") return <AssistantSchoolHome />;
    if (page === "students" || page === "attendance") return <SchoolOps page={page} />;
    if (page === "messages") return <SchoolInbox />;
    if (page === "account") return <ParentExtras page="account" />;
    if (page === "reportSafety") return <ReportSafetyConcern />;
    if (page === "ilMonitor") return <SchoolInteractiveLearning page="monitor" />;
  }

  if (user.role === "tutor") {
    if (page === "home") return <TutorHome />;
    if (page === "live") return <TutorLive />;
    if (page === "arabicLevel") return <TutorArabicLevel />;
    if (page === "registration") return <RegistrationDetails role="tutor" />;
    if (page === "availability") return <ParentMeetingsPanel mode="tutor" />;
    if (page === "classes" || page === "bookings" || page === "students" || page === "profile" || page === "profit") {
      return <TutorOps page={page} />;
    }
    if (page === "recitations") return <MuhaffizInbox />;
    if (page === "creditPacks") return <TutorCreditPacks />;
    if (page === "messages") return <TutorMessages />;
    if (page === "account") return <ParentExtras page="account" />;
    if (page === "reportSafety") return <ReportSafetyConcern />;
  }

  if (user.role === "student") {
    if (page === "home") {
      return (
        <RoleOverview
          title="Student home"
          subtitle="Open your learning plan or school homework from the menu."
        />
      );
    }
    // Direct links must respect the same visibility rules as the sidebar.
    if (
      (SELF_STUDY_PAGE_IDS.has(page) || SCHOOL_PAGE_IDS.has(page)) &&
      !menuAccessQ.isError &&
      menuAccessQ.data &&
      filterStudentPages([{ id: page }], menuAccessQ.data, false).length === 0
    ) {
      return <StudentMenuLocked page={page} />;
    }
    if (page === "tutorWork") return <FamilyTutorWork />;
    if (page === "worksheets") return <StudentWorksheets />;
    if (page === "arabic") return <StudentArabic />;
    if (page === "quran") {
      return (
        <StudentQuran
          initialTab={search.qtab || "overview"}
          initialSessionId={search.sid ?? null}
        />
      );
    }
    if (page === "homework") {
      // Interactive school homework — not Quran (Quran stays on the Quran tab).
      return <Navigate to="/study/homework" />;
    }
    if (page === "live") return <ParentLiveClasses />;
    if (page === "account") return <ParentExtras page="account" />;
    if (page === "reportSafety") return <ReportSafetyConcern simplified />;
  }

  if (user.role === "parent") {
    if (page === "dashboard") return <ParentFamilyHome />;
    if (page === "payments") return <ParentFees />;
    if (page === "tutorPacks") return <ParentTutorPacks />;
    if (page === "live") return <ParentLiveClasses />;
    if (page === "updates") return <ParentUpdates />;
    if (page === "tutorWork") return <FamilyTutorWork />;
    if (page === "selfStudy") return <ParentSelfStudy />;
    if (page === "findSchool") return <ParentFindSchool />;
    if (page === "findTutor") return <ParentFindTutor />;
    if (page === "children" || page === "attendance") return <ParentLive page={page} />;
    if (
      page === "quranParent" ||
      page === "quranParentHomework" ||
      page === "quranParentProgress" ||
      page === "quranParentFeedback"
    ) {
      return <ParentQuran page={page} />;
    }
    if (page === "myschools") return <ParentSchools />;
    if (page === "activities") return <ParentActivities />;
    if (page === "timetable") return <ParentTimetable />;
    if (page === "grades") return <ParentReportCards />;
    if (page === "messages") return <MessagesInbox audience="parent" />;
    if (page === "reportSafety") return <ReportSafetyConcern />;
    if (page === "courses" || page === "account") {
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
