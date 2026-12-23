// Soft-launch dashboards — only pages wired to the MariaDB API.
import type { Role } from "@/lib/demo-accounts";

export type PageSpec = {
  id: string;
  label: string;
  icon: string;
  group: string;
  desc?: string;
  kpis?: string;
  chart?: string;
  cols?: string;
  rows?: string;
  feed?: string;
  actions?: string;
};

const P = (
  group: string,
  id: string,
  label: string,
  icon: string,
  s: Omit<PageSpec, "id" | "label" | "icon" | "group"> = {},
): PageSpec => ({ id, label, icon, group, ...s });

const parent: PageSpec[] = [
  P("Overview", "dashboard", "Dashboard", "LayoutDashboard", { desc: "Your family at a glance." }),
  P("Learning", "children", "My children", "Users"),
  P("Learning", "selfStudy", "Self Study", "Sparkles", { desc: "Independent learning for your children." }),
  P("Learning", "courses", "Courses & classes", "BookOpen"),
  P("Learning", "attendance", "Attendance", "CheckCircle2"),
  P("Learning", "timetable", "Timetable", "CalendarDays"),
  P("Learning", "grades", "Grades & report cards", "Trophy"),
  P("Learning", "live", "Live classes", "Radio"),
  P("Learning", "tutorWork", "Tutor work", "ClipboardList", { desc: "Homework and tests from your private tutors." }),
  P("Quran", "quranParent", "Overview", "BookMarked", { desc: "Children Quran overview." }),
  P("Quran", "quranParentHomework", "Homework", "ClipboardList", { desc: "Quran homework (read-only)." }),
  P("Quran", "quranParentProgress", "Progress", "ChartBar", { desc: "Memorisation progress." }),
  P("Quran", "quranParentFeedback", "Feedback", "ClipboardCheck", { desc: "Teacher assessments." }),
  P("School", "myschools", "My schools", "School"),
  P("School", "updates", "School updates", "Megaphone"),
  P("School", "activities", "Activities", "Trophy", { desc: "Register your child for school clubs and activities." }),
  P("Communication", "messages", "Messages", "MessageSquare"),
  P("Safety", "reportSafety", "Report a safety concern", "ShieldAlert"),
  P("Money", "payments", "Invoices & payments", "CreditCard"),
  P("Learning", "tutorPacks", "Tutor packs", "Package", { desc: "Buy live hours and recitation reviews." }),
  P("More", "account", "Account", "UserCircle"),
];

const student: PageSpec[] = [
  P("Overview", "home", "Home", "LayoutDashboard", { desc: "Your learning home." }),
  // Self-study learning is shown to self-study subscribers; School homework to school-linked students.
  // Visibility is decided at runtime from /modules/self_study/menu-access (see lib/student-menu.ts).
  P("Self-study learning", "quran", "Quran", "img:quran", { desc: "Your own Quran memorisation plan." }),
  P("Self-study learning", "arabic", "Arabic", "img:arabic", { desc: "Your own Arabic learning path." }),
  P("Self-study learning", "worksheets", "Worksheets", "FileText", { desc: "Download branded practice worksheets." }),
  P("School learning", "homework", "School homework", "ClipboardList", { desc: "Interactive homework from your school." }),
  P("Overview", "live", "Live classes", "Radio"),
  P("Safety", "reportSafety", "Tell us if you feel unsafe", "ShieldAlert"),
  P("Learning", "tutorWork", "Tutor work", "ClipboardList", { desc: "Homework and tests from your private tutors." }),
  P("More", "account", "Account", "UserCircle"),
];

const tutor: PageSpec[] = [
  P("Overview", "home", "Home", "LayoutDashboard", { desc: "Your teaching workspace." }),
  P("Teaching", "classes", "My classes", "BookOpen"),
  P("Teaching", "bookings", "Bookings", "CalendarCheck"),
  P("Teaching", "students", "Students", "Users"),
  P("Teaching", "arabicLevel", "Arabic level", "ClipboardList", {
    desc: "Discover Your Child’s Arabic Level — share the placement assessment.",
  }),
  P("Teaching", "profit", "Profit", "PoundSterling"),
  P("Teaching", "recitations", "Recitations", "ClipboardCheck", { desc: "Review student recitations." }),
  P("Teaching", "creditPacks", "Hour and review packs", "Package", { desc: "Sell live hours and recitation reviews." }),
  P("Content", "live", "Live classroom", "Radio"),
  P("Communication", "messages", "Messages", "MessageSquare"),
  P("Safety", "reportSafety", "Report a safety concern", "ShieldAlert"),
  P("Profile", "profile", "Public profile", "UserCircle"),
  P("Profile", "availability", "Availability", "Clock"),
  P("Profile", "registration", "Registration details", "ClipboardCheck"),
];

const school: PageSpec[] = [
  P("Overview", "dashboard", "Dashboard", "LayoutDashboard", { desc: "School operations." }),
  P("Students & families", "linking", "Students & families", "Link2", { desc: "Link students to classes and parents." }),
  P("Students & families", "students", "Student profiles", "Users"),
  P("Students & families", "parents", "Parents", "Users"),
  P("Students & families", "qr", "Join QR", "QrCode"),
  P("Students & families", "staff", "Staff", "UserCog"),
  P("Students & families", "roles", "Roles & access", "ShieldCheck"),
  P("Classes", "classes", "Classes", "BookOpen"),
  P("Classes", "timetable", "Timetable", "CalendarDays"),
  P("Classes", "attendance", "Attendance", "CheckCircle2"),
  P("Classes", "grades", "Grades & reports", "Trophy"),
  P("Classes", "activities", "Activities", "PartyPopper", { desc: "Clubs and activities parents can register for." }),
  P("Classes", "live", "Live classes", "Radio"),
  P("Classes", "safeguarding", "Safeguarding", "ShieldAlert"),
  P("Money", "finance", "Fees & invoices", "Wallet"),
  P("Money", "expenses", "Expenses", "Receipt"),
  P("Money", "teacherPay", "Teacher payments", "HandCoins"),
  P("Money", "accounting", "Accounting", "Landmark"),
  P("Money", "reports", "Reports", "ChartBar"),
  P("Communication", "messages", "Messages", "MessageSquare"),
  P("Communication", "announcements", "Announcements", "Megaphone"),
  P("Communication", "enquiries", "Enquiries", "Inbox"),
  P("Communication", "campaigns", "Campaigns", "Megaphone"),
  P("Interactive Learning", "ilOverview", "Overview", "Sparkles", { desc: "Interactive Learning overview." }),
  P("Interactive Learning", "ilLibrary", "Learning library", "Library"),
  P("Interactive Learning", "ilBuilder", "Homework builder", "ListPlus"),
  P("Interactive Learning", "ilHomework", "School homework", "ClipboardList"),
  P("Interactive Learning", "ilCurriculum", "School curriculum", "BookMarked"),
  P("Interactive Learning", "ilMonitor", "Homework monitor", "ChartBar"),
  P("Interactive Learning", "ilReports", "Student reports", "ClipboardCheck"),
  P("Interactive Learning", "ilSubscription", "Subscription", "CreditCard"),
  P("Quran", "quranSchool", "Overview", "BookMarked", { desc: "Quran homework overview." }),
  P("Quran", "quranAssign", "Assign ayah", "ListPlus", { desc: "Assign Surah/ayah ranges." }),
  P("Quran", "quranHomework", "Homework", "ClipboardList", { desc: "School Quran homework list." }),
  P("Quran", "quranReview", "Review", "ClipboardCheck", { desc: "Assess memorisation recordings." }),
  P("HR & Finance", "hr", "HR overview", "Briefcase"),
  P("HR & Finance", "leave", "Leave", "CalendarDays"),
  P("HR & Finance", "hrSettings", "HR & Finance settings", "SlidersHorizontal"),
  P("Settings", "modules", "Modules", "Blocks"),
  P("Settings", "settings", "Settings", "Settings"),
  P("Settings", "theme", "Theme", "Palette"),
  P("Settings", "registration", "Registration details", "ClipboardCheck"),
  P("Settings", "account", "My account", "UserCircle"),
];

/** Invited school teacher — assigned classes/students only (+ meetings later). */
const school_teacher: PageSpec[] = [
  P("Overview", "home", "Home", "LayoutDashboard", { desc: "Your assigned classes." }),
  P("Teaching", "classes", "My classes", "BookOpen"),
  P("Teaching", "students", "Students", "Users"),
  P("Teaching", "timetable", "Timetable", "CalendarDays"),
  P("Teaching", "attendance", "Attendance", "CheckCircle2"),
  P("Teaching", "grades", "Grades & reports", "Trophy"),
  P("Teaching", "progressNotes", "Progress notes", "ClipboardCheck", { desc: "Publish short updates for parents." }),
  P("Teaching", "live", "Live classes", "Radio"),
  P("Interactive Learning", "ilLibrary", "Learning library", "Library"),
  P("Interactive Learning", "ilBuilder", "Homework builder", "ListPlus"),
  P("Interactive Learning", "ilHomework", "School homework", "ClipboardList"),
  P("Interactive Learning", "ilMonitor", "Homework monitor", "ChartBar"),
  P("Quran", "quranAssign", "Assign ayah", "ListPlus", { desc: "Assign Surah/ayah ranges." }),
  P("Quran", "quranHomework", "Homework", "ClipboardList", { desc: "Quran homework list." }),
  P("Quran", "quranReview", "Review", "ClipboardCheck", { desc: "Assess memorisation recordings." }),
  P("Communication", "announcements", "Announcements", "Megaphone"),
  P("Communication", "messages", "Messages", "MessageSquare"),
  P("Safety", "reportSafety", "Report a safety concern", "ShieldAlert"),
  P("Schedule", "availability", "Availability", "Clock"),
  P("Schedule", "leave", "Leave", "CalendarDays", { desc: "Request time off." }),
  P("More", "account", "My account", "UserCircle"),
];

/** Teaching assistant — tasks delegated by a linked teacher (attendance, homework check, …). */
const school_assistant: PageSpec[] = [
  P("Overview", "home", "Home", "LayoutDashboard", { desc: "Tasks from your linked teacher." }),
  P("Teaching", "attendance", "Attendance", "CheckCircle2"),
  P("Teaching", "students", "Students", "Users"),
  P("Communication", "messages", "Messages", "MessageSquare"),
  P("Safety", "reportSafety", "Report a safety concern", "ShieldAlert"),
  P("More", "account", "My account", "UserCircle"),
];

/** Day-to-day school manager — ops without platform modules / HR settings. */
const school_manager: PageSpec[] = school.filter(
  (p) =>
    ![
      "theme",
      "hrSettings",
      "roles",
      "ilSubscription",
      "campaigns",
    ].includes(p.id),
);

/** Accountant — fees and money only. */
const school_accountant: PageSpec[] = [
  P("Overview", "dashboard", "Dashboard", "LayoutDashboard", { desc: "Fees and payments overview." }),
  P("Money", "finance", "Fees & invoices", "Wallet"),
  P("Money", "expenses", "Expenses", "Receipt"),
  P("Money", "teacherPay", "Teacher payments", "HandCoins"),
  P("Money", "accounting", "Accounting", "Landmark"),
  P("Money", "reports", "Reports", "ChartBar"),
  P("Communication", "messages", "Messages", "MessageSquare"),
  P("Settings", "account", "My account", "UserCircle"),
];

const admin: PageSpec[] = [
  P("Overview", "dashboard", "Dashboard", "LayoutDashboard", { desc: "Platform health." }),
  P("Learning", "studyStudio", "Learning Studio", "BookOpen", { desc: "Interactive Learning Studio." }),
  P("Learning", "createWorksheets", "Create worksheets", "FileUp", { desc: "Batch rebrand and split printable worksheets." }),
  P("Learning", "quranOverview", "Quran", "BookMarked", { desc: "Quran Foundation integration and memorisation." }),
  P("Learning", "muhaffizService", "Muhaffiz reviews", "ClipboardCheck", { desc: "Async recitation service oversight." }),
  P("Self Study", "ssOverview", "Overview", "LayoutDashboard", { desc: "Self Study module overview." }),
  P("Self Study", "ssSkillsMap", "Skills Map", "BookOpen", { desc: "Approved lesson–skill mappings." }),
  P("Self Study", "ssLearningPaths", "Learning Paths", "GraduationCap", { desc: "Personal curricula." }),
  P("Self Study", "ssAiCoach", "AI Learning Coach", "Sparkles", { desc: "DeepSeek planner + fallback." }),
  P("Self Study", "ssSettings", "Settings", "Settings", { desc: "Self Study feature flags." }),
  P("Finance", "cashouts", "Tutor cashouts", "Wallet", { desc: "Wire and mark paid." }),
  P("Finance", "bookingPayments", "Student payments", "CreditCard", { desc: "Who paid / unpaid." }),
  P("Finance", "currencyLedger", "Currency ledger", "Coins", { desc: "Totals by currency." }),
  P("Customers", "schools", "Schools", "School"),
  P("Customers", "tutors", "Tutors", "GraduationCap"),
  P("Customers", "users", "Users", "Users"),
  P("Customers", "invites", "School invites", "MailPlus"),
  P("Customers", "approvals", "Approvals", "ShieldCheck"),
  P("Customers", "subscriptions", "Subscriptions", "Gem"),
  P("Customers", "tutorVerification", "Tutor verification", "BadgeCheck"),
  P("Customers", "onlineOps", "Online classes", "Radio"),
  P("Customers", "risk", "Risk & trust", "ShieldAlert"),
  P("Customers", "apiOps", "API & integrations", "Plug"),
  P("Customer Engagement", "ceOverview", "Overview", "LayoutDashboard", { desc: "Conversations, leads, AI spend." }),
  P("Customer Engagement", "ceInbox", "Unified Inbox", "Inbox", { desc: "Chatwoot conversations." }),
  P("Customer Engagement", "ceLeads", "Sales & Leads", "Gem", { desc: "Lead pipeline." }),
  P("Customer Engagement", "ceTickets", "Support Tickets", "ClipboardList", { desc: "Frappe Helpdesk via Madrasti." }),
  P("Customer Engagement", "ceAi", "AI Instructions", "Sparkles", { desc: "Personality, behaviour, DeepSeek limits." }),
  P("Customer Engagement", "ceKnowledge", "Knowledge Base", "Library", { desc: "Create, publish and archive articles." }),
  P("Customer Engagement", "ceUnanswered", "Unanswered Questions", "HelpCircle", { desc: "Questions the AI could not answer." }),
  P("Customer Engagement", "cePlayground", "AI Playground", "Bot", { desc: "Test replies before publishing." }),
  P("Customer Engagement", "ceAutomation", "Automation Rules", "SlidersHorizontal", { desc: "Channel modes and hours." }),
  P("Customer Engagement", "ceReports", "AI Analytics", "ChartBar", { desc: "Channel and funnel reports." }),
  P("Customer Engagement", "ceIntegrations", "Integrations", "Plug", { desc: "Chatwoot, DeepSeek, Helpdesk." }),
  P("Customer Engagement", "ceAudit", "Engagement audit", "History", { desc: "AI and channel actions." }),
  P("Module administration", "frappe", "Frappe integration", "Plug"),
  P("Module administration", "hrFinanceAdmin", "HR & Finance management", "Briefcase"),
  P("Marketplace", "products", "Products", "Package"),
  P("Marketplace", "orders", "Orders", "ShoppingCart"),
  P("Moderation", "safeguarding", "Safeguarding", "Shield"),
  P("Growth", "campaigns", "Campaigns", "Megaphone"),
  P("Growth", "blog", "Blog", "Newspaper"),
  P("Growth", "seo", "SEO & indexing", "Search"),
  P("System", "teachingCatalog", "Teaching catalog", "BookOpen"),
  P("System", "schoolModules", "School modules", "Blocks"),
  P("System", "emailTemplates", "Email templates", "Mails"),
  P("System", "legalPolicies", "Legal & Trust", "Scale"),
  P("System", "publicI18n", "Public translations", "Languages"),
  P("System", "audit", "Activity log", "History", { desc: "Every change made by a Madrasti admin." }),
  P("System", "freeQuran", "Free Quran by country", "Globe", { desc: "Countries where students get Quran free." }),
  P("System", "freeAppDemo", "Free app demo", "Smartphone", { desc: "Lessons and Quran a guest can open." }),
  P("System", "settings", "Platform settings", "Settings"),
];

export const dashboards: Record<Role, PageSpec[]> = {
  parent,
  student,
  tutor,
  school,
  school_manager,
  school_accountant,
  school_teacher,
  school_assistant,
  admin,
};
