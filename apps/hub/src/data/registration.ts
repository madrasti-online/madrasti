import type { Step } from "@/components/wizard/Wizard";

const schoolLangs = ["English", "Arabic", "Turkish", "French", "Urdu", "German"];
const dayList = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const schoolSubjects = ["Quran", "Arabic", "Islamic Studies", "Maths", "English", "Science", "Turkish", "Other"];
const t = (key: string, label: string) => ({ key, label, type: "toggle" as const });

const schoolOriginalSteps: Step[] = [
  { title: "Main administrator", fields: [
    { key: "firstName", label: "First name", required: true }, { key: "lastName", label: "Last name", required: true },
    { key: "workEmail", label: "Work email", type: "email", required: true }, { key: "mobile", label: "Mobile number", type: "tel", required: true },
    { key: "jobTitle", label: "Job title" },
    { key: "password", label: "Password", type: "password", required: true }, { key: "confirmPassword", label: "Confirm password", type: "password", required: true },
    { key: "authority", label: "I have authority to register this school", type: "check", required: true },
    { key: "terms", label: "I accept the Terms & Conditions", type: "check", required: true }, { key: "privacy", label: "I accept the Privacy Policy", type: "check", required: true },
  ]},
  { title: "School identity", fields: [
    { key: "publicName", label: "Public school name", required: true }, { key: "legalName", label: "Legal organisation name" },
    { key: "schoolType", label: "School type", type: "select", required: true, options: ["Weekend School", "Quran School", "Islamic School", "Community School", "Arabic School", "Language School", "Supplementary School", "Tutoring Centre", "Other"] },
    { key: "regNo", label: "Registration number" }, { key: "charityNo", label: "Charity number" }, { key: "companyNo", label: "Company number" },
    { key: "vat", label: "VAT / Tax number" }, { key: "established", label: "Year established", type: "number" },
    { key: "website", label: "Website" }, { key: "publicEmail", label: "Public email", type: "email" },
    { key: "phone", label: "Main phone", type: "tel" }, { key: "whatsapp", label: "WhatsApp", type: "tel" },
    { key: "defaultLang", label: "Default language", type: "select", options: schoolLangs }, { key: "currency", label: "Default currency", type: "select", options: ["USD", "CAD", "EUR", "GBP", "SEK", "NOK"], required: true },
    { key: "extraLangs", label: "Additional languages", type: "multi", options: schoolLangs },
    { key: "timezone", label: "Timezone", type: "select", options: ["Europe/London", "Europe/Paris", "Europe/Berlin", "Europe/Istanbul"] },
    { key: "logo", label: "School logo", type: "file", docKind: "logo", full: true },
    { key: "cover", label: "Cover image", type: "file", docKind: "cover", full: true },
    { key: "regDoc", label: "Registration document", type: "file", docKind: "reg", full: true },
    { key: "charityDoc", label: "Charity / company document", type: "file", docKind: "charity", full: true },
  ]},
  { title: "Main address", fields: [
    { key: "addr1", label: "Address line 1", required: true }, { key: "addr2", label: "Address line 2" },
    { key: "city", label: "City", required: true }, { key: "county", label: "County / State" },
    { key: "postcode", label: "Postcode", required: true }, { key: "country", label: "Country", required: true },
    { key: "map", label: "Map location (pin or coordinates)" }, { key: "publicPhone", label: "Public phone", type: "tel" },
    { key: "branchEmail", label: "Branch email", type: "email" }, { key: "capacity", label: "Student capacity", type: "number" },
    { key: "openDays", label: "Opening days", type: "multi", options: dayList },
    { key: "openTime", label: "Opening time", type: "time" }, { key: "closeTime", label: "Closing time", type: "time" },
    t("regOpen", "Registration open"),
  ]},
  { title: "Branches", sub: "Add any extra locations (optional).", fields: [
    { key: "branches", label: "Branches", type: "repeat", fields: [
      { key: "name", label: "Branch name" }, { key: "manager", label: "Branch manager" }, { key: "address", label: "Address" },
      { key: "city", label: "City" }, { key: "postcode", label: "Postcode" }, { key: "country", label: "Country" },
      { key: "phone", label: "Phone", type: "tel" }, { key: "email", label: "Email", type: "email" },
      { key: "capacity", label: "Student capacity", type: "number" }, { key: "days", label: "Opening days" }, { key: "hours", label: "Opening hours" },
      t("head", "Head office"), t("public", "Public listing"), t("open", "Registration open"),
    ]},
  ]},
  { title: "Academic setup", fields: [
    { key: "yearStart", label: "Academic year start", type: "date" }, { key: "yearEnd", label: "Academic year end", type: "date" },
    { key: "terms_", label: "Terms / semesters", type: "select", options: ["2 semesters", "3 terms", "4 quarters"] }, { key: "holidays", label: "Holidays" },
    { key: "subjects", label: "Subjects", type: "multi", options: schoolSubjects, required: true },
    { key: "structure", label: "Academic structure", type: "repeat", fields: [
      { key: "year", label: "Year / Grade" }, { key: "class", label: "Class" }, { key: "subject", label: "Subject" }, { key: "level", label: "Level" }, { key: "group", label: "Group" },
    ]},
    { key: "curriculum", label: "Optional curriculum (unit, lesson, learning objective)", type: "textarea" },
  ]},
  { title: "School size", fields: [
    { key: "size", label: "School size", type: "cards", required: true, cards: [{ name: "Small", lines: ["Up to 100 students"] }, { name: "Medium", lines: ["101–500 students"] }, { name: "Large", lines: ["501+ students"] }] },
    { key: "current", label: "Current students", type: "number" }, { key: "expected", label: "Expected students", type: "number" },
    { key: "teachers", label: "Number of teachers", type: "number" }, { key: "admins", label: "Number of admin staff", type: "number" },
    { key: "branchCount", label: "Number of branches", type: "number" },
    { key: "import", label: "Student import method", type: "select", options: ["Manual", "CSV / Excel", "Later"] },
  ]},
  { title: "Package", fields: [
    { key: "package", label: "Choose your package", type: "cards", required: true, cards: [
      { name: "Free listing", lines: ["£0", "Website listing", "Website announcements"] },
      { name: "Core", lines: ["From £99 / year", "Price follows active students", "Mobile app, families, and school tools"] },
      { name: "Interactive learning", lines: ["£150 / year", "Add-on"] },
      { name: "Live classroom", lines: ["£4 / hour", "Invoice at month end"] },
    ]},
  ]},
  { title: "Modules & add-ons", sub: "Core modules are always included.", fields: [
    { key: "core", label: "Core modules (included)", type: "multi", options: ["Students", "Parents", "Teachers", "Attendance", "Homework", "Parent Communication", "Basic Reports"] },
    { key: "addons", label: "Optional add-ons", type: "multi", options: ["Finance", "Admissions", "Online Classes / BigBlueButton", "School Shop", "Inventory", "Library", "Payroll", "Multi-Branch", "SMS", "WhatsApp", "Premium Email", "Extra Storage"] },
  ]},
  { title: "Finance & payments", fields: [
    { key: "payModel", label: "Payment model", type: "select", options: ["Madrasti processes payments", "School processes payments", "Both"], required: true },
    { key: "financeEmail", label: "Finance email", type: "email" }, { key: "invoiceName", label: "Invoice legal name" },
    { key: "invoiceAddr", label: "Invoice address" }, { key: "taxNo", label: "VAT / Tax number" },
    { key: "holder", label: "Legal account holder" }, { key: "bank", label: "Bank name" }, { key: "account", label: "Account number" },
    { key: "sort", label: "Sort code" }, { key: "iban", label: "IBAN" }, { key: "swift", label: "SWIFT / BIC" },
    { key: "bankCurrency", label: "Currency", type: "select", options: ["USD", "CAD", "EUR", "GBP", "SEK", "NOK"] },
    t("stripe", "Connect Stripe"), t("dd", "Direct Debit enabled"), t("card", "Card payments enabled"), t("instal", "Instalments enabled"),
  ]},
  { title: "Communication", fields: [
    { key: "channels", label: "Channels", type: "multi", options: ["In-app", "Push", "Email", "SMS", "WhatsApp"] },
    { key: "sender", label: "Sender name" }, { key: "replyTo", label: "Reply-to email", type: "email" },
    { key: "admissionsEmail", label: "Admissions email", type: "email" }, { key: "finEmail", label: "Finance email", type: "email" },
    { key: "supportEmail", label: "Support email", type: "email" }, { key: "waNumber", label: "WhatsApp number", type: "tel" },
    { key: "smsSender", label: "SMS sender name" },
  ]},
  { title: "Admissions", fields: [
    t("admissions", "Admissions enabled"), t("regOpen2", "Registration open"), t("appForm", "Application form enabled"),
    t("assessment", "Assessment required"), t("assessBooking", "Assessment booking enabled"), t("onlineAssess", "Online assessment enabled"),
    t("waitlist", "Waiting list enabled"),
    { key: "docs", label: "Required documents", type: "multi", options: ["Birth certificate", "Proof of address", "Previous report", "Photo", "Medical form"] },
    { key: "ageRules", label: "Age rules", type: "textarea" }, { key: "priority", label: "Priority rules", type: "textarea" },
  ]},
  { title: "Student profile features", fields: ["Medical information", "Allergies", "Medication", "Emergency contacts", "Authorized pickup", "Meals", "Documents", "Certificates", "Behaviour", "Participation", "Attendance", "Homework", "Progress reports"].map((l) => t(`sp_${l}`, l)) },
  { title: "School services", fields: ["Parent-teacher meetings", "Events", "Trips", "Consent forms", "Surveys", "School shop", "Library", "Online classes", "Certificates", "Public reviews", "Public school profile", "Sponsored promotion"].map((l) => t(`sv_${l}`, l)) },
  { title: "Review & start trial", sub: "Check your setup, then start your free trial.", fields: [] },
];


const tutorLangs = ["English", "Arabic", "Turkish", "French", "Urdu", "German", "Others"];
const tutorSubjects = ["Quran", "Tajweed", "Qaida", "Arabic", "Islamic Studies", "Maths", "English", "Science", "Turkish", "French", "Urdu", "Other", "Others"];
const tutorCountries = [
  "United Kingdom", "United States", "Canada", "Ireland", "Australia", "New Zealand",
  "Germany", "France", "Netherlands", "Belgium", "Sweden", "Norway", "Denmark",
  "Turkey", "Saudi Arabia", "United Arab Emirates", "Qatar", "Kuwait", "Bahrain", "Oman",
  "Egypt", "Jordan", "Morocco", "Pakistan", "India", "Malaysia", "Indonesia", "Other",
];

/** Contact block used on Registration details (logged-in tutor). Avatar is rendered in the drawer UI. */
export const tutorContactDetailsStep: Step = {
  title: "Your contact details",
  fields: [
    { key: "firstName", label: "First name", required: true },
    { key: "lastName", label: "Last name", required: true },
    { key: "dob", label: "Date of birth", type: "date", required: true, full: true },
    { key: "city", label: "City" },
    { key: "country", label: "Country", type: "select", options: tutorCountries, required: true },
    { key: "email", label: "Email", type: "email", required: true },
    { key: "mobile", label: "Contact number", type: "tel", required: true },
  ],
};

/** School admin contact — 3 rows: name / address+country / email+contact */
export const schoolContactDetailsStep: Step = {
  title: "Your contact details",
  fields: [
    { key: "firstName", label: "First name", required: true },
    { key: "lastName", label: "Last name", required: true },
    { key: "address", label: "Address", required: true },
    { key: "country", label: "Country", type: "select", options: tutorCountries, required: true },
    { key: "email", label: "Email", type: "email", required: true },
    { key: "mobile", label: "Contact", type: "tel", required: true },
  ],
};

const tutorOriginalSteps: Step[] = [
  { title: "Personal details", sub: "Tell families who you are.", fields: [
    { key: "firstName", label: "First name", required: true }, { key: "lastName", label: "Last name", required: true },
    { key: "displayName", label: "Display name" }, { key: "email", label: "Email", type: "email", required: true },
    { key: "mobile", label: "Mobile number", type: "tel", required: true }, { key: "dob", label: "Date of birth", type: "date", required: true },
    { key: "country", label: "Country", type: "select", options: tutorCountries, required: true }, { key: "city", label: "City" }, { key: "postcode", label: "Postcode" },
    { key: "prefLang", label: "Preferred language", type: "select", options: tutorLangs },
    { key: "otherLangs", label: "Other languages spoken", type: "multi", options: tutorLangs },
    { key: "photo", label: "Profile photo", type: "file" },
    { key: "password", label: "Password", type: "password", required: true }, { key: "confirmPassword", label: "Confirm password", type: "password", required: true },
    { key: "terms", label: "I accept the Terms & Conditions", type: "check", required: true }, { key: "privacy", label: "I accept the Privacy Policy", type: "check", required: true },
  ]},
  { title: "Teaching profile", fields: [
    { key: "headline", label: "Professional headline", required: true, full: true }, { key: "shortBio", label: "Short bio", full: true },
    { key: "bio", label: "Full biography", type: "textarea" }, { key: "years", label: "Years of teaching experience", type: "number" },
    { key: "teachLangs", label: "Teaching languages", type: "multi", options: tutorLangs },
    { key: "otherLangs", label: "Other languages spoken", type: "multi", options: tutorLangs },
    { key: "ageGroups", label: "Age groups taught", type: "multi", options: ["4–6", "7–11", "12–16", "17+", "Adults"] },
    { key: "levels", label: "Student levels taught", type: "multi", options: ["Beginner", "Intermediate", "Advanced", "GCSE", "A-Level"] },
    { key: "subjects", label: "Subjects taught", type: "multi", options: tutorSubjects, required: true },
    { key: "customSubject", label: "Custom subject / Others" },
    { key: "teachType", label: "Teaching type", type: "multi", options: ["1-to-1", "Small group", "Large group", "Semester course"] },
  ]},
  { title: "Identity verification", sub: "Kept private — only our safety team sees this.", fields: [
    { key: "idType", label: "ID type", type: "select", options: ["Passport", "Driving licence", "National ID", "Residence permit"], required: true },
    { key: "idNumber", label: "ID number", required: true }, { key: "idCountry", label: "Issue country" },
    { key: "idIssue", label: "Issue date", type: "date" }, { key: "idExpiry", label: "Expiry date", type: "date" },
    { key: "idFront", label: "ID front", type: "file" }, { key: "idBack", label: "ID back", type: "file" }, { key: "addressProof", label: "Address proof", type: "file" },
  ]},
  { title: "Qualifications", fields: [
    { key: "quals", label: "Qualifications", type: "repeat", fields: [
      { key: "type", label: "Qualification type", type: "select", options: ["Degree", "Teaching certificate", "Quran Ijazah", "Tajweed certificate", "Language certificate", "Other"] },
      { key: "name", label: "Qualification name" }, { key: "issuer", label: "Issuer" }, { key: "number", label: "Certificate number" },
      { key: "issue", label: "Issue date", type: "date" }, { key: "expiry", label: "Expiry date", type: "date" }, { key: "doc", label: "Document", type: "file" },
    ]},
    { key: "dbsStatus", label: "DBS / background check status", type: "select", options: ["Valid", "In progress", "Expired", "Not applicable"] },
    { key: "dbsCountry", label: "Country" }, { key: "dbsNumber", label: "Certificate number" },
    { key: "dbsIssue", label: "Issue date", type: "date" }, { key: "dbsExpiry", label: "Expiry date", type: "date" },
    { key: "dbsDoc", label: "Document", type: "file" }, { key: "noDbs", label: "I do not currently have this document", type: "check" },
  ]},
  { title: "Availability", fields: [
    { key: "week", label: "Weekly availability", type: "week" },
    { key: "timezone", label: "Timezone", type: "select", options: ["Europe/London", "Europe/Paris", "Europe/Berlin", "Europe/Istanbul"] },
    { key: "notice", label: "Minimum booking notice", type: "select", options: ["2 hours", "12 hours", "24 hours", "48 hours"] },
    { key: "advance", label: "Maximum advance booking", type: "select", options: ["2 weeks", "1 month", "3 months"] },
    { key: "break", label: "Break between lessons", type: "select", options: ["None", "5 min", "10 min", "15 min"] },
    { key: "recurring", label: "Recurring bookings allowed", type: "toggle" },
    { key: "holidays", label: "Unavailable dates / holidays", type: "textarea" },
  ]},
  { title: "First course / lesson", fields: [
    { key: "courseName", label: "Course name", required: true }, { key: "courseSubject", label: "Subject", type: "select", options: tutorSubjects },
    { key: "courseLevel", label: "Level", type: "select", options: ["Beginner", "Intermediate", "Advanced"] }, { key: "courseAge", label: "Age range" },
    { key: "courseLang", label: "Teaching language", type: "select", options: tutorLangs }, { key: "courseFormat", label: "1-to-1 / Group", type: "select", options: ["1-to-1", "Group"] },
    { key: "maxStudents", label: "Maximum students", type: "number" }, { key: "duration", label: "Lesson duration (min)", type: "number" },
    { key: "numLessons", label: "Number of lessons", type: "number" }, { key: "day", label: "Day", type: "select", options: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] },
    { key: "startTime", label: "Start time", type: "time" }, { key: "startDate", label: "Start date", type: "date" }, { key: "endDate", label: "End date", type: "date" },
    { key: "price", label: "Price", type: "number", required: true }, { key: "currency", label: "Currency", type: "select", options: ["USD", "CAD", "EUR", "GBP", "SEK", "NOK"] },
    { key: "semester", label: "Full-semester payment", type: "toggle" }, { key: "instalments", label: "Instalments allowed", type: "toggle" },
    { key: "trial", label: "Trial lesson", type: "toggle" }, { key: "homework", label: "Homework enabled", type: "toggle" },
    { key: "chat", label: "Student chat enabled", type: "toggle" }, { key: "recording", label: "Recording enabled", type: "toggle" },
    { key: "certificate", label: "Certificate enabled", type: "toggle" }, { key: "courseDesc", label: "Course description", type: "textarea" },
  ]},
  { title: "Payout details", fields: [
    { key: "legalName", label: "Legal name", required: true }, { key: "holder", label: "Account holder name", required: true },
    { key: "payCountry", label: "Country" }, { key: "payCurrency", label: "Currency", type: "select", options: ["USD", "CAD", "EUR", "GBP", "SEK", "NOK"] },
    { key: "bank", label: "Bank name" }, { key: "account", label: "Account number" }, { key: "sort", label: "Sort code" },
    { key: "iban", label: "IBAN" }, { key: "swift", label: "SWIFT / BIC" }, { key: "paypal", label: "PayPal email (optional)", type: "email" },
    { key: "billing", label: "Billing address", type: "textarea" },
    { key: "ownAccount", label: "I confirm this payout account is mine", type: "toggle", required: true, full: true },
  ]},
  { title: "Review & submit", sub: "Check everything before sending.", fields: [] },
];


export type RegistrationRole = "school" | "tutor";
export const schoolSignupStepNumbers = [1, 3, 4, 7, 8, 14];
function contactStep(step: Step): Step {
  return { ...step, title: "Your contact details", fields: step.fields.filter(f => ["firstName", "workEmail", "email", "mobile", "terms"].includes(f.key)).map(f => ({ ...f, label: f.key === "firstName" ? "Full name" : f.label, required: true })) };
}
function optionalStep(step: Step): Step {
  return { ...step, sub: "Optional · You can complete this later.", fields: step.fields.map(f => ({ ...f, required: false })) };
}
export const schoolSignupSteps: Step[] = schoolSignupStepNumbers.flatMap(n => {
  const s = schoolOriginalSteps[n - 1];
  return s ? [n === 1 ? contactStep(s) : n === 14 ? { ...s, title: "Review & finish", sub: "Optional details can be completed later." } : optionalStep(s)] : [];
});
const tutorDocsStep: Step = {
  title: "Documents",
  sub: "Upload ID, DBS and certificates for admin review before approval.",
  fields: [
    {
      key: "idFront",
      label: "Photo ID (passport / driving licence)",
      type: "file",
      docKind: "id",
      required: true,
      full: true,
    },
    {
      key: "dbsDoc",
      label: "DBS / background check",
      type: "file",
      docKind: "dbs",
      full: true,
    },
    {
      key: "certDoc",
      label: "Teaching / subject certificate",
      type: "file",
      docKind: "cert",
      full: true,
    },
    {
      key: "otherDoc",
      label: "Other supporting document",
      type: "file",
      docKind: "other",
      full: true,
    },
  ],
};

export const tutorSignupSteps: Step[] = [
  ...tutorOriginalSteps.slice(0, 1).map(contactStep),
  ...tutorOriginalSteps.slice(1, 2).map(optionalStep),
  tutorDocsStep,
  { title: "Review & finish", sub: "Check your form and documents, then submit for admin approval.", fields: [] },
];

export type TeachingLabels = {
  language?: string[];
  age_group?: string[];
  level?: string[];
  subject?: string[];
  teaching_type?: string[];
};

function withOthers(opts?: string[]): string[] | undefined {
  if (!opts?.length) return opts;
  const has = opts.some((o) => o.toLowerCase() === "others" || o.toLowerCase() === "other");
  return has ? opts : [...opts, "Others"];
}

/** Patch school signup / profile steps with admin Teaching catalog labels. */
export function applySchoolCatalog(steps: Step[], labels: TeachingLabels): Step[] {
  const langs = labels.language;
  const subjects = withOthers(labels.subject);
  const map: Record<string, string[] | undefined> = {
    defaultLang: langs,
    extraLangs: langs,
    subjects,
  };
  return steps.map((step) => ({
    ...step,
    fields: step.fields.map((f) => {
      const opts = map[f.key];
      if (!opts?.length) return f;
      return { ...f, options: opts };
    }),
  }));
}

/** Patch tutor signup / profile steps with admin Teaching catalog labels. */
export function applyTeachingCatalog(steps: Step[], labels: TeachingLabels): Step[] {
  const langs = withOthers(labels.language);
  const subjects = withOthers(labels.subject);
  const map: Record<string, string[] | undefined> = {
    teachLangs: langs,
    otherLangs: langs,
    prefLang: langs,
    ageGroups: labels.age_group,
    levels: labels.level,
    subjects,
    courseSubject: subjects,
    teachType: labels.teaching_type,
    courseLang: langs,
    courseFormat: labels.teaching_type,
  };
  return steps.map((step) => ({
    ...step,
    fields: step.fields.map((f) => {
      const opts = map[f.key];
      if (!opts?.length) return f;
      return { ...f, options: opts };
    }),
  }));
}
export const registrationDetails: Record<RegistrationRole, Step[]> = {
  school: [schoolContactDetailsStep, ...schoolOriginalSteps.slice(1, -1).map(optionalStep)],
  tutor: [tutorContactDetailsStep, ...tutorOriginalSteps.slice(1, -1).map(optionalStep)],
};
export function validateRegistrationStep(step: Step, data: Record<string, unknown>): string[] {
  return step.fields.flatMap(f => {
    const v = data[f.key];
    const emptyFile =
      f.type === "file" &&
      !(typeof v === "string" && v.trim()) &&
      !(v && typeof v === "object" && "url" in (v as object));
    if (
      f.required &&
      (v === undefined ||
        v === false ||
        (typeof v === "string" && !v.trim()) ||
        (Array.isArray(v) && !v.length) ||
        emptyFile)
    ) {
      return [f.label];
    }
    if (typeof v === "string" && v.trim() && f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return ["Enter a valid email address"];
    return [];
  });
}
