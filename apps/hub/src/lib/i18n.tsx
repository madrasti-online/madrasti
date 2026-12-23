import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { translatePublic, usePublicI18n } from "@/lib/public-i18n";

export type Lang = "en" | "ar";

/** When set (public `/$locale` tree), `t()` / `opt()` use the 24-lang public catalogs. */
let publicLocaleOverride: PublicLocale | null = null;
const publicLocaleListeners = new Set<() => void>();

export function setPublicLocaleOverride(locale: PublicLocale | null) {
  if (publicLocaleOverride === locale) return;
  publicLocaleOverride = locale;
  publicLocaleListeners.forEach((listener) => listener());
}
export function getPublicLocaleOverride(): PublicLocale | null {
  return publicLocaleOverride;
}

/* English string -> Arabic translation. Keys are the exact English copy used in the UI. */
const ar: Record<string, string> = {
  // Header
  "Home": "الرئيسية",
  "Quran": "القرآن",
  "Arabic": "العربية",
  "Self-study learning": "التعلم الذاتي",
  "School learning": "التعلم المدرسي",
  "Open your learning plan or school homework from the menu.": "افتح خطة تعلمك أو واجبات المدرسة من القائمة.",
  "Overview": "نظرة عامة",
  "Learning": "التعلم",
  "School homework": "واجبات المدرسة",
  "Live classes": "الحصص المباشرة",
  "Account": "الحساب",
  "More": "المزيد",
  // Menu labels added for design-ready pass
  "AI Learning Coach": "مدرب التعلم الذكي",
  "API & integrations": "الواجهات والتكاملات",
  "Activity log": "سجل النشاط",
  "Approvals": "الموافقات",
  "Assessment Rules & Results": "قواعد التقييم والنتائج",
  "Currency ledger": "سجل العملات",
  "Customers": "العملاء",
  "Email templates": "قوالب البريد",
  "Family Discounts": "خصومات العائلة",
  "Finance": "المالية",
  "Frappe integration": "تكامل Frappe",
  "Customer Engagement": "خدمة العملاء والمبيعات",
  "Unified Inbox": "صندوق المحادثات",
  "Sales & Leads": "المبيعات والفرص",
  "Support Tickets": "تذاكر الدعم",
  "AI Agent Settings": "إعدادات وكيل الذكاء الاصطناعي",
  "Knowledge Base": "قاعدة المعرفة",
  "Automation Rules": "قواعد الأتمتة",
  "Engagement audit": "سجل خدمة العملاء",
  "Conversations, leads, AI spend.": "المحادثات والفرص وتكلفة الذكاء الاصطناعي.",
  "Chatwoot conversations.": "محادثات Chatwoot.",
  "Lead pipeline.": "مسار المبيعات.",
  "Frappe Helpdesk via Madrasti.": "مكتب مساعدة Frappe عبر مدرستي.",
  "DeepSeek chat agent.": "وكيل محادثة DeepSeek.",
  "Approved articles.": "مقالات معتمدة.",
  "Channel modes and hours.": "أوضاع القنوات وساعات العمل.",
  "Channel and funnel reports.": "تقارير القنوات ومسار المبيعات.",
  "Chatwoot, DeepSeek, Helpdesk.": "Chatwoot وDeepSeek ومكتب المساعدة.",
  "AI and channel actions.": "إجراءات الذكاء الاصطناعي والقنوات.",
  "Free Content": "المحتوى المجاني",
  "Free Quran by country": "القرآن المجاني حسب البلد",
  "Growth": "النمو",
  "HR & Finance management": "إدارة الموارد البشرية والمالية",
  "Learner Questionnaires": "استبيانات المتعلمين",
  "Learners": "المتعلمون",
  "Learning Paths": "المسارات التعليمية",
  "Learning Studio": "استوديو التعلم",
  "Moderation": "الإشراف",
  "Module administration": "إدارة الوحدات",
  "Orders": "الطلبات",
  "Placement Test Bank": "بنك اختبارات تحديد المستوى",
  "Plans & Pricing": "الخطط والأسعار",
  "Platform settings": "إعدادات المنصة",
  "Products": "المنتجات",
  "Quran Memorisation": "حفظ القرآن",
  "Reports & Analytics": "التقارير والتحليلات",
  "Risk & trust": "المخاطر والثقة",
  "SEO & indexing": "تحسين محركات البحث والفهرسة",
  "Blog": "المدونة",
  "Scheduling & Reviews": "الجدولة والمراجعات",
  "School invites": "دعوات المدارس",
  "Skills Map": "خريطة المهارات",
  "Student payments": "مدفوعات الطلاب",
  "Subscriptions": "الاشتراكات",
  "System": "النظام",
  "Teaching catalog": "كتالوج التدريس",
  "Tutor cashouts": "سحوبات المعلمين",
  "Tutor verification": "توثيق المعلمين",
  "Tutor work": "أعمال المعلم الخاص",
  "Users": "المستخدمون",
  "Student home": "الرئيسية",
  "Your learning home.": "بيتك التعليمي.",
  "Refresh": "تحديث",
  "Live data from your Madrasti account.": "بيانات مباشرة من حسابك في مدرستي.",
  "Live from your account": "مباشر من حسابك",
  "Metrics unavailable": "المؤشرات غير متاحة",
  "Open invoices": "الفواتير المفتوحة",
  "Account type": "نوع الحساب",
  "Self-study learner": "متعلّم ذاتي",
  "School student": "طالب مدرسة",
  "Self-study + school": "تعلّم ذاتي + مدرسة",
  "Self-study plan": "خطة التعلّم الذاتي",
  "Not subscribed": "غير مشترك",
  "Arabic + Quran": "العربية + القرآن",
  "Paid through your school": "تُدفع عبر مدرستك",
  "Active": "نشط",
  "Quran self-study": "القرآن (تعلّم ذاتي)",
  "Arabic self-study": "العربية (تعلّم ذاتي)",
  "Included": "مُتاح",
  "Not included": "غير مُتاح",
  "Family dashboard": "لوحة العائلة",
  "No metrics yet — add data from the other pages.": "لا توجد مؤشرات بعد — أضف بيانات من الصفحات الأخرى.",
  "Email": "البريد الإلكتروني",
  "Full name": "الاسم الكامل",
  "Save": "حفظ",
  "No photo": "لا توجد صورة",
  "Change photo": "تغيير الصورة",
  "Uploading…": "جارٍ الرفع…",
  "Account updated": "تم تحديث الحساب",
  "Photo updated": "تم تحديث الصورة",
  "The whole site switches to this language straight away.": "يتحوّل الموقع كله إلى هذه اللغة فورًا.",
  "Your own Quran memorisation plan.": "خطتك الخاصة لحفظ القرآن.",
  "Your own Arabic learning path.": "مسارك الخاص لتعلم العربية.",
  "Homework set by your school.": "الواجبات التي تحددها مدرستك.",
  "Schools": "المدارس",
  "Online Classes": "صفوف أونلاين",
  "Tutors": "المعلّمون",
  "Marketplace": "المتجر",
  "For Schools": "للمدارس",
  "For Teachers": "للمعلّمين",
  "Sign In": "تسجيل الدخول",
  "Register": "التسجيل",
  "Menu": "القائمة",
  // Hero
  "Big dreams start here": "أحلام كبيرة تبدأ من هنا",
  "Little learners.": "متعلّمون صغار.",
  "Limitless futures.": "مستقبلٌ بلا حدود.",
  "Find their perfect school, an inspiring tutor, or a new passion. A world of learning, close to home.":
    "اعثر على المدرسة المثالية، أو معلّم ملهم، أو شغف جديد. عالم من التعلم قريب منك.",
  "Find your next adventure": "ابدأ رحلتك القادمة",
  "Parent app": "تطبيق أولياء الأمور",
  "Discover Your Child's Level — Free Assessment": "اكتشف مستوى طفلك — اختبار مجاني",
  "Self Study": "الدراسة الذاتية",
  "Arabic learning, Quran memorisation and personalised plans — at your pace.":
    "تعلّم العربية وحفظ القرآن وخطط شخصية — وفق وتيرتكم.",
  "Quran & Arabic": "قرآن وعربية",
  "Schools, tutors & more": "مدارس ومعلّمون والمزيد",
  "Learning. Belonging. Growing.": "تعلّم. انتماء. نموّ.",
  "Their next chapter starts with you.": "فصلهم القادم يبدأ معك.",
  "Explore learning options": "استكشف خيارات التعلم",
  // Search box
  "School": "مدرسة",
  "Tutor": "معلّم",
  "Online Class": "صف أونلاين",
  "Book": "كتاب",
  "Book now": "احجز",
  "Gift / Product": "هدية / منتج",
  "Search Schools": "ابحث في المدارس",
  "Find Tutors": "اعثر على معلّمين",
  "Find Classes": "اعثر على صفوف",
  "Search Marketplace": "ابحث في المتجر",
  "Location / postcode": "الموقع / الرمز البريدي",
  "City or postcode": "مدينة أو رمز بريدي",
  "Distance": "المسافة",
  "Subject / interest": "المادة / الاهتمام",
  "Age": "العمر",
  "Language": "اللغة",
  "Student age": "عمر الطالب",
  "Level": "المستوى",
  "Availability": "التوفر",
  "Format": "الصيغة",
  "Day / availability": "اليوم / التوفر",
  "Search keyword": "كلمة البحث",
  "Book title or keyword": "عنوان كتاب أو كلمة بحث",
  "Category": "التصنيف",
  "Product or gift idea": "منتج أو فكرة هدية",
  // Sections
  "Browse by category": "تصفّح حسب التصنيف",
  "What would you like to learn?": "ماذا تريد أن تتعلّم؟",
  "Schools near you": "مدارس قريبة منك",
  "Loading…": "جاري التحميل…",

  "Weekend schools in your area": "مدارس نهاية الأسبوع في منطقتك",
  "Distances shown are from the centre of your postcode.": "المسافات تُحسب من مركز رمزك البريدي.",
  "View all schools": "كل المدارس",
  "Sponsored": "مموّل",
  "Registration Open": "التسجيل مفتوح",
  "Registration Closed": "التسجيل مغلق",
  "Compare": "مقارنة",
  "View School": "عرض المدرسة",
  "Find by interest": "ابحث حسب الاهتمام",
  "Know what you want, but not which school?": "تعرف ما تريد لكن لا تعرف أي مدرسة؟",
  "Start from what your child needs — we'll match the schools that teach it.":
    "ابدأ من احتياج طفلك وسنرشّح لك المدارس التي تدرّسه.",
  "Explore Schools": "استكشف المدارس",
  "Online classes": "صفوف أونلاين",
  "Learn online with trusted teachers": "تعلّم أونلاين مع معلّمين موثوقين",
  "View all online classes": "كل الصفوف",
  "View Class": "عرض الصف",
  "Find a tutor": "اعثر على معلّم",
  "One-to-one help from verified teachers, in the languages your family speaks.":
    "مساعدة فردية من معلّمين موثوقين، باللغات التي تتحدثها عائلتك.",
  "Online only": "أونلاين فقط",
  "View Profile": "عرض الملف",
  "Find a Tutor": "اعثر على معلّم",
  "Compare schools": "قارن المدارس",
  "Compare up to 3 schools side by side.": "قارن حتى ٣ مدارس جنباً إلى جنب.",
  "Tick Compare on any school card to line up what matters to your family.":
    "اختر «مقارنة» على أي بطاقة مدرسة لتضع ما يهم عائلتك على خط واحد.",
  "Compare Schools": "قارن المدارس",
  "Madrasti Marketplace": "متجر مدرستي",
  "Books, games, gifts & school supplies.": "كتب وألعاب وهدايا ولوازم مدرسية.",
  "Every vendor ships and checks out separately.": "كل بائع يشحن ويحصّل الدفع بشكل منفصل.",
  "Explore Marketplace": "استكشف المتجر",
  "by": "بواسطة",
  "View Product": "عرض المنتج",
  "Hifz programme for ages 6–18": "برنامج الحفظ لأعمار ٦–١٨",
  "Madina Quran Academy runs weekend Hifz and Tajweed tracks with small groups and weekly parent updates.":
    "تدير أكاديمية مدينة للقرآن مسارات حفظ وتجويد في نهاية الأسبوع بمجموعات صغيرة وتحديثات أسبوعية لأولياء الأمور.",
  "Reviews & trust": "التقييمات والثقة",
  "What parents say.": "ماذا يقول أولياء الأمور.",
  "My daughter loves her Saturday Arabic class, and the teachers keep us updated every week.":
    "ابنتي تعشق درس العربية يوم السبت، والمعلمون يوافوننا بآخر المستجدات كل أسبوع.",
  "Excellent Tajweed tutor. Very patient with young children and always on time.":
    "معلّم تجويد ممتاز. صبور جداً مع الأطفال الصغار ودائماً في الموعد.",
  "Well-organised online classes with clear progress reports after every lesson.":
    "صفوف أونلاين منظمة جيداً مع تقارير تقدّم واضحة بعد كل درس.",
  "Verified Parent": "ولي أمر موثّق",
  "Verified Student": "طالب موثّق",
  "about a": "عن",
  "For schools": "للمدارس",
  "Run your school on Madrasti.": "أدر مدرستك على مدرستي.",
  "Manage your whole school from one place — and get discovered by parents searching for schools like yours.":
    "أدر مدرستك بالكامل من مكان واحد — واجعل أولياء الأمور الذين يبحثون عن مدارس مثل مدرستك يكتشفونك.",
  "Additional modules are available.": "وحدات إضافية متوفرة.",
  "Register Your School": "سجّل مدرستك",
  "Learn More": "اعرف المزيد",
  "Students & families": "الطلاب والعائلات",
  "All in one profile": "كل شيء في ملف واحد",
  "Calendar": "التقويم",
  "Classes, terms and events": "الصفوف والفصول والفعاليات",
  "Wallet": "المحفظة",
  "Fees, invoices and receipts": "الرسوم والفواتير والإيصالات",
  "Messages": "الرسائل",
  "Parent communication in every language": "التواصل مع الأولياء بكل لغة",
  "For teachers": "للمعلّمين",
  "Teach online with Madrasti.": "درّس أونلاين مع مدرستي.",
  "Share what you know with families across Europe — Madrasti handles the rest.":
    "شارك معرفتك مع العائلات في أوروبا — ومدرستي تتكفل بالباقي.",
  "Become a Teacher": "كن معلّماً",
  "The Madrasti parent app": "تطبيق مدرستي لأولياء الأمور",
  "Download our parent app.": "نزّل تطبيق أولياء الأمور.",
  "Follow your children's learning week from your pocket — homework, attendance, messages and fees, all in one place. Free for parents.":
    "تابع أسبوع تعلّم أطفالك من جيبك — واجبات وحضور ورسائل ورسوم، كل ذلك في مكان واحد. مجاني لأولياء الأمور.",
  "Get it on": "متوفر على",
  "Download on the": "نزّل من",
  "Loved by families · Free to download": "تعشقه العائلات · مجاني للتنزيل",
  // Footer & legal
  "Find schools, teachers, classes and learning resources near you.":
    "اعثر على مدارس ومعلّمين وصفوف وموارد تعليمية قريبة منك.",
  "Learning. Belonging. Growing.": "تعلّم. انتماء. نمو.",
  "Discover": "استكشف",
  "Explore": "استكشف",
  "Find a School": "اعثر على مدرسة",
  "Find a Tutor": "اعثر على معلّم",
  "Register School": "تسجيل مدرسة",
  "Register a School": "تسجيل مدرسة",
  "School Login": "دخول المدارس",
  "Features": "المزايا",
  "Pricing": "الأسعار",
  "Teachers": "المعلّمون",
  "Teacher Login": "دخول المعلّمين",
  "For schools & tutors": "للمدارس والمعلّمين",
  "Become a Tutor": "كن معلّماً",
  "Support": "الدعم",
  "Help": "المساعدة",
  "Help & Trust": "المساعدة والثقة",
  "Contact": "تواصل معنا",
  "Contact Us": "تواصل معنا",
  "Safety": "السلامة",
  "Complaints": "الشكاوى",
  "Legal": "قانوني",
  "Legal & Trust": "القانون والثقة",
  "Trust & Safety": "الثقة والسلامة",
  "Privacy": "الخصوصية",
  "Terms": "الشروط",
  "Cookies": "ملفات الارتباط",
  "Terms & Conditions": "الشروط والأحكام",
  "Terms and Conditions": "الشروط والأحكام",
  "Privacy Policy": "سياسة الخصوصية",
  "Cookie Policy": "سياسة ملفات الارتباط",
  "Cancellations & Refunds": "الإلغاء والاسترداد",
  "Safeguarding": "حماية الطفل",
  "Safeguarding Policy": "سياسة حماية الطفل",
  "Tutor Verification": "التحقق من المعلّمين",
  "Complaints Policy": "سياسة الشكاوى",
  "Report a Concern": "الإبلاغ عن مخاوف",
  "Learning with confidence.": "تعلّم بثقة.",
  "Read our policies, manage your privacy preferences or get in touch with our team.":
    "اقرأ سياساتنا، أو أدِر تفضيلات الخصوصية، أو تواصل مع فريقنا.",
  "On this page": "في هذه الصفحة",
  "Related": "ذات صلة",
  "All legal links": "كل الروابط القانونية",
  "Legal document": "مستند قانوني",
  "Company No.": "رقم الشركة",
  "Effective": "ساري من",
  "Last updated": "آخر تحديث",
  "is operated by": "تشغّله",
  "is a trading name of": "اسم تجاري لـ",
  "Registered in England and Wales": "مسجّلة في إنجلترا وويلز",
  "registered in England and Wales": "مسجّلة في إنجلترا وويلز",
  "company no.": "رقم الشركة",
  "Registered office": "المكتب المسجّل",
  "Company": "الشركة",
  "General support": "الدعم العام",
  "Whether you are a parent, learner, school, teacher or independent tutor, we welcome your questions about Madrasti.online.":
    "سواء كنت ولي أمر أو متعلّماً أو مدرسة أو معلّماً أو معلّماً مستقلاً، نرحّب بأسئلتك حول مدرستي.",
  "For child safety concerns, use": "لمخاوف سلامة الطفل استخدم",
  "See also our": "انظر أيضاً",
  "and": "و",
  "If you are worried about a child's safety, inappropriate behaviour, harmful content or another serious concern involving Madrasti, you can email our safeguarding team. You do not need to be signed in.":
    "إذا كنت قلقاً بشأن سلامة طفل أو سلوك غير لائق أو محتوى ضار أو أي مخاوف جدية تتعلق بمدرستي، يمكنك مراسلة فريق حماية الطفل. لا تحتاج إلى تسجيل الدخول.",
  "Email our safeguarding contact with a short description of what happened. Do not include passwords or payment card details.":
    "راسل جهة حماية الطفل مع وصف موجز لما حدث. لا تُدرج كلمات المرور أو بيانات بطاقة الدفع.",
  "Email safeguarding team": "مراسلة فريق حماية الطفل",
  "Report a safety concern": "الإبلاغ عن مخاوف تتعلق بالسلامة",
  "Tell us if you feel unsafe": "أخبرنا إذا شعرت بعدم الأمان",
  "Submit report": "إرسال البلاغ",
  "Report received": "تم استلام البلاغ",
  "Case reference": "مرجع الحالة",
  "Immediate danger": "خطر فوري",
  "Someone is in immediate danger": "هناك شخص في خطر فوري",
  "Send this directly to Madrasti (not the school)": "أرسل هذا مباشرة إلى مدرستي (وليس المدرسة)",
  "Please describe what happened": "يرجى وصف ما حدث",
  "Thank you. Your report was received.": "شكراً لك. تم استلام بلاغك.",
  "Read our": "اقرأ",
  // Dashboard menus & shell
  "Dashboard": "لوحة التحكم",
  "My children": "أطفالي",
  "Courses & classes": "المقررات والحصص",
  "Progress": "التقدم",
  "Feedback": "الملاحظات",
  "My schools": "مدارسي",
  "School updates": "أخبار المدرسة",
  "Communication": "التواصل",
  "Money": "المالية",
  "Payments": "المدفوعات",
  "Invoices & payments": "الفواتير والمدفوعات",
  "Activities": "الأنشطة",
  "Clubs & activities": "الأندية والأنشطة",
  "Welcome back,": "مرحبًا بعودتك،",
  "School page": "صفحة المدرسة",
  "Public profile": "الملف العام",
  "Notifications": "الإشعارات",
  "Mark all read": "تحديد الكل كمقروء",
  "No notifications yet.": "لا توجد إشعارات بعد.",
  "Parent": "ولي أمر",
  "Student": "طالب",
  "Private tutor": "معلم خاص",
  "School admin": "مدير مدرسة",
  "School teacher": "معلم مدرسة",
  "Teaching assistant": "مساعد معلم",
  "Super admin": "مدير النظام",
  "My classes": "حصصي",
  "Bookings": "الحجوزات",
  "Students": "الطلاب",
  "Arabic level": "مستوى العربية",
  "Profit": "الأرباح",
  "Live classroom": "الفصل المباشر",
  "Registration details": "بيانات التسجيل",
  "Teaching": "التدريس",
  "Content": "المحتوى",
  "Profile": "الملف الشخصي",
  "Sign out": "تسجيل الخروج",
  "Publish": "نشر",
  "Publishing…": "جارٍ النشر…",
  "Unpublish": "إلغاء النشر",
  "Unpublishing…": "جارٍ إلغاء النشر…",
  "Guide": "الدليل",
  // School admin menus
  "Student profiles": "ملفات الطلاب",
  "Roles & access": "الأدوار والصلاحيات",
  "Classes": "الصفوف",
  "Timetable": "الجدول الدراسي",
  "Grades & reports": "الدرجات والشهادات",
  "Fees & invoices": "الرسوم والفواتير",
  "HR overview": "نظرة عامة على الموارد البشرية",
  "Expenses": "المصاريف",
  "Teacher payments": "رواتب المعلمين",
  "Leave": "الإجازات",
  "Accounting": "المحاسبة",
  "Reports": "التقارير",
  "HR & Finance settings": "إعدادات الموارد البشرية والمالية",
  "HR & Finance": "الموارد البشرية والمالية",
  "Student fees": "رسوم الطلاب",
  "Academic": "الأكاديمي",
  "People": "الأشخاص",
  "Parents": "أولياء الأمور",
  "Staff": "الطاقم",
  "Join QR": "رمز الانضمام QR",
  "Enquiries": "طلبات التسجيل",
  "Campaigns": "الحملات",
  "Announcements": "الإعلانات",
  "Modules": "الوحدات",
  "Settings": "الإعدادات",
  "Theme": "المظهر",
  "My account": "حسابي",
  "Interactive Learning": "التعلم التفاعلي",
  "Learning library": "مكتبة التعلم",
  "Homework builder": "منشئ الواجبات",
  "School curriculum": "منهج المدرسة",
  "Homework monitor": "متابعة الواجبات",
  "Student reports": "تقارير الطلاب",
  "Subscription": "الاشتراك",
  "Assign ayah": "تعيين الآيات",
  "Homework": "الواجبات",
  "Review": "المراجعة",
  "Attendance": "الحضور",
  "Grades & report cards": "الدرجات والشهادات",
  "Close menu": "إغلاق القائمة",
  "Open menu": "فتح القائمة",
  "Switch role": "تبديل الدور",
  "School manager": "مدير المدرسة",
  "Accountant": "المحاسب",
  "Waiting for approval": "بانتظار الموافقة",
  "Complete your school profile": "أكمل ملف مدرستك",
  "Your school profile is with the admin. Classes and lessons open after approval. Publishing stays with you after that.":
    "ملف مدرستك لدى المشرف. تُفتح الصفوف والدروس بعد الموافقة. يبقى النشر بيدك بعد ذلك.",
  "Update the school images, description, and details, then submit the profile for approval.":
    "حدّث صور المدرسة والوصف والتفاصيل، ثم أرسل الملف للموافقة.",
  "Open school profile": "فتح ملف المدرسة",
  "Loading modules…": "جارٍ تحميل الوحدات…",
  "Open Modules": "فتح الوحدات",
  "is closed": "مغلق",
  "/ month": "/ شهر",
  "HR & Finance is locked": "الموارد البشرية والمالية مقفلة",
  "Subscribe to the annual HR & Finance module to open staff, fees, expenses, teacher pay, and reports for this school.":
    "اشترك في وحدة الموارد البشرية والمالية السنوية لفتح الطاقم والرسوم والمصاريف ورواتب المعلمين والتقارير لهذه المدرسة.",
  "Appoint a Designated Safeguarding Lead under Safeguarding. Reporting stays available.":
    "عيّن مسؤولاً لحماية الطفل ضمن حماية الطفل. يبقى الإبلاغ متاحاً.",
  "HR & Finance expired — export-only until you renew.":
    "انتهت وحدة الموارد البشرية والمالية — التصدير فقط حتى التجديد.",
};

/* Value-level translations (select options, chips and sample-data snippets). */
const optAr: Record<string, string> = {
  "Any distance": "أي مسافة",
  "Within 5 km": "حتى ٥ كم",
  "Within 10 km": "حتى ١٠ كم",
  "Within 25 km": "حتى ٢٥ كم",
  "Arabic": "العربية",
  "Quran": "القرآن",
  "Turkish": "التركية",
  "Islamic Studies": "الدراسات الإسلامية",
  "English": "الإنجليزية",
  "Maths": "الرياضيات",
  "Science": "العلوم",
  "School Support": "الدعم المدرسي",
  "Hifz": "الحفظ",
  "Tajweed": "التجويد",
  "French": "الفرنسية",
  "Urdu": "الأردية",
  "German": "الألمانية",
  "Ages 4–6": "أعمار ٤–٦",
  "Ages 7–11": "أعمار ٧–١١",
  "Ages 12–16": "أعمار ١٢–١٦",
  "Ages 17+": "أعمار ١٧+",
  "Ages 5–16": "أعمار ٥–١٦",
  "Ages 6–18": "أعمار ٦–١٨",
  "Ages 4–14": "أعمار ٤–١٤",
  "Ages 6–16": "أعمار ٦–١٦",
  "Ages 8+": "أعمار ٨+",
  "Ages 10+": "أعمار ١٠+",
  "Ages 5–18": "أعمار ٥–١٨",
  "Ages 7–16": "أعمار ٧–١٦",
  "Kids": "أطفال",
  "Teens": "مراهقون",
  "Adults": "بالغون",
  "Beginner": "مبتدئ",
  "Intermediate": "متوسط",
  "Advanced": "متقدم",
  "GCSE": "GCSE",
  "Individual": "فردي",
  "Group": "جماعي",
  "Weekends": "عطلة نهاية الأسبوع",
  "Weekday evenings": "أمسيات أيام الأسبوع",
  "Weekday mornings": "صباحات أيام الأسبوع",
  "Saturday": "السبت",
  "Sunday": "الأحد",
  "Weekday": "يوم من أيام الأسبوع",
  "Saturdays": "السبت",
  "Sundays": "الأحد",
  "Sat & Sun": "السبت والأحد",
  "Private Lessons": "دروس خاصة",
  "Group Classes": "صفوف جماعية",
  "Books": "كتب",
  "Arabic Books": "كتب عربية",
  "Quran Books": "كتب قرآن",
  "Educational Games": "ألعاب تعليمية",
  "Gifts": "هدايا",
  "School Supplies": "لوازم مدرسية",
  "Digital Content": "محتوى رقمي",
  "Quran classes": "دروس قرآن",
  "Arabic for children": "العربية للأطفال",
  "Turkish lessons": "دروس تركية",
  "Weekend schools": "مدارس نهاية الأسبوع",
  "GCSE Arabic": "عربية GCSE",
  "Students": "الطلاب",
  "Attendance": "الحضور",
  "Homework": "الواجبات",
  "Parent communication": "التواصل مع الأولياء",
  "Fees": "الرسوم",
  "Admissions": "القبول",
  "Verified teacher profile": "ملف معلّم موثّق",
  "Create online courses": "أنشئ دورات أونلاين",
  "Individual or group lessons": "دروس فردية أو جماعية",
  "Schedule": "الجدول",
  "Payments": "المدفوعات",
  "Reviews": "التقييمات",
  "Children": "الأطفال",
  "Classes": "الصفوف",
  "Notifications": "الإشعارات",
  "Arabic, English": "العربية، الإنجليزية",
  "Turkish, English, German": "التركية، الإنجليزية، الألمانية",
  "School": "مدرسة",
  "Teacher": "معلّم",
  "Class": "صف",
  "Open": "مفتوح",
  "12 of 15 seats left": "بقيت ١٢ من ١٥ مقعداً",
  "2 seats left": "بقي مقعدان",
  "9 of 12 seats left": "بقيت ٩ من ١٢ مقعداً",
  "6 of 10 seats left": "بقيت ٦ من ١٠ مقاعد",
  "£8 / lesson": "£8 / حصة",
  "£20 / lesson": "£20 / حصة",
  "£12 / lesson": "£12 / حصة",
  "£10 / lesson": "£10 / حصة",
  "from £15 / hr": "من £15 / ساعة",
  "from £22 / hr": "من £22 / ساعة",
  "from £18 / hr": "من £18 / ساعة",
  "from £25 / hr": "من £25 / ساعة",
  "In stock · ships in 2 days": "متوفر · يُشحن خلال يومين",
  "Ships across Europe": "يُشحن في كل أوروبا",
  "Handmade · ships in 5 days": "صناعة يدوية · يُشحن خلال ٥ أيام",
  "Personalised · ships in 3 days": "مخصص · يُشحن خلال ٣ أيام",
  "Educational Gifts": "هدايا تعليمية",
  "1.2 km": "1.2 كم",
  "2.5 km": "2.5 كم",
  "3.1 km": "3.1 كم",
  "£850 / year": "£850 / سنة",
  "£620 / year": "£620 / سنة",
  "£740 / year": "£740 / سنة",
  "5–16": "٥–١٦",
  "6–18": "٦–١٨",
  "4–14": "٤–١٤",
  "Arabic, Quran, Islamic Studies": "العربية، القرآن، الدراسات الإسلامية",
  "Quran, Hifz, Tajweed": "القرآن، الحفظ، التجويد",
  "Arabic, Turkish, English": "العربية، التركية، الإنجليزية",
  "Arabic, Turkish": "العربية، التركية",
  "Sat 10:00": "السبت ١٠:٠٠",
  "Sun 11:00": "الأحد ١١:٠٠",
  "Wed 17:30": "الأربعاء ١٧:٣٠",
  "Sun 09:30": "الأحد ٠٩:٣٠",
};

interface LangState {
  lang: Lang;
  setLang: (l: Lang) => void;
  /** Translate a UI string. English keys fall back to themselves. */
  t: (key: string) => string;
  /** Translate a data value (select option, chip, sample snippet); falls back to the original. */
  opt: (value: string) => string;
}

const LanguageContext = createContext<LangState>({
  lang: "en",
  setLang: () => {},
  t: (k) => k,
  opt: (v) => v,
});

export const STORAGE_KEY = "madrasti-lang";

/** Current UI language for non-hook code (lesson player + games). Kept in sync by LanguageProvider. */
let uiLang: Lang = "en";

/** Inline bilingual copy: ui(arabic, english). Components that use it should read useLang() so they re-render. */
/** Lesson player forces Arabic regardless of the site language (set on mount, cleared on unmount). */
let uiLangOverride: Lang | null = null;
export const setUiLangOverride = (l: Lang | null) => {
  uiLangOverride = l;
};

export const ui = (arabic: string, english: string): string => ((uiLangOverride ?? uiLang) === "ar" ? arabic : english);

/** Same as ui() with English first, for English-authored screens: tx(english, arabic). */
export const tx = (english: string, arabic: string): string => ((uiLangOverride ?? uiLang) === "ar" ? arabic : english);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");
  const [, setPublicTick] = useState(0);
  uiLang = lang;

  // The saved choice is read in an effect so the first render matches SSR.
  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "ar" || saved === "en") setLangState(saved);
  }, []);

  useEffect(() => {
    const bump = () => setPublicTick((n) => n + 1);
    publicLocaleListeners.add(bump);
    return () => {
      publicLocaleListeners.delete(bump);
    };
  }, []);

  useEffect(() => {
    // Public locale layout owns html lang/dir when active.
    if (publicLocaleOverride) return;
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);

  const setLang = (l: Lang) => {
    setLangState(l);
    window.localStorage.setItem(STORAGE_KEY, l);
  };

  const t = (key: string) => {
    if (publicLocaleOverride) return translatePublic(publicLocaleOverride, key);
    return lang === "ar" ? ar[key] ?? key : key;
  };
  const opt = (value: string) => {
    if (publicLocaleOverride) return translatePublic(publicLocaleOverride, value);
    return lang === "ar" ? optAr[value] ?? ar[value] ?? value : value;
  };

  return <LanguageContext.Provider value={{ lang, setLang, t, opt }}>{children}</LanguageContext.Provider>;
}

export const useLang = () => {
  const portal = useContext(LanguageContext);
  const pub = usePublicI18n();
  // Public `/$locale` tree: prefer the 24-lang catalog so copy tracks the URL locale.
  if (pub.catalog) {
    return {
      lang: (pub.locale === "ar" ? "ar" : "en") as Lang,
      setLang: portal.setLang,
      t: pub.t,
      opt: (value: string) => pub.t(value),
    };
  }
  return portal;
};
