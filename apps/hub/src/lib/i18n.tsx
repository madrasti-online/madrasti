import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "en" | "ar";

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
  // Footer
  "Find schools, teachers, classes and learning resources near you.":
    "اعثر على مدارس ومعلّمين وصفوف وموارد تعليمية قريبة منك.",
  "Discover": "استكشف",
  "Register School": "تسجيل مدرسة",
  "School Login": "دخول المدارس",
  "Features": "المزايا",
  "Pricing": "الأسعار",
  "Teachers": "المعلّمون",
  "Teacher Login": "دخول المعلّمين",
  "Support": "الدعم",
  "Help": "المساعدة",
  "Contact": "تواصل معنا",
  "Safety": "السلامة",
  "Complaints": "الشكاوى",
  "Legal": "قانوني",
  "Privacy": "الخصوصية",
  "Terms": "الشروط",
  "Cookies": "ملفات الارتباط",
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
export const ui = (arabic: string, english: string): string => (uiLang === "ar" ? arabic : english);

/** Same as ui() with English first, for English-authored screens: tx(english, arabic). */
export const tx = (english: string, arabic: string): string => (uiLang === "ar" ? arabic : english);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");
  uiLang = lang;

  // The saved choice is read in an effect so the first render matches SSR.
  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "ar" || saved === "en") setLangState(saved);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);

  const setLang = (l: Lang) => {
    setLangState(l);
    window.localStorage.setItem(STORAGE_KEY, l);
  };

  const t = (key: string) => (lang === "ar" ? ar[key] ?? key : key);
  const opt = (value: string) => (lang === "ar" ? optAr[value] ?? ar[value] ?? value : value);

  return <LanguageContext.Provider value={{ lang, setLang, t, opt }}>{children}</LanguageContext.Provider>;
}

export const useLang = () => useContext(LanguageContext);
