import type { Locale } from "../../i18n";

const en = {
  todayOnline: "Today’s online classes", sessions: "Sessions", loading: "Loading classes…",
  noOnlineToday: "No online classes today.", noSessions: "No classes on this date.",
  loadFailed: "Could not load classes.", retry: "Try again", online: "Online", inPerson: "In person",
  scheduled: "Scheduled", live: "Live now", ended: "Ended", past: "Past", cancelled: "Cancelled",
  unknown: "Unknown", join: "Join", rejoin: "Rejoin", joining: "Joining…",
  opens: "Join opens 15 minutes before class.", startsIn: "Starts in", elapsed: "Elapsed",
  joinFailed: "Could not join this class.", cancel: "Cancel class", reason: "Cancellation reason",
  reasonHint: "Write a message for your students", submit: "Submit", dismiss: "Dismiss",
  invalidReason: "Enter a reason of 1–500 characters.", confirmTitle: "Cancel this class?",
  confirmMessage: "Only this occurrence will be cancelled. Booked students will be notified.",
  confirm: "Confirm cancellation", cancelling: "Cancelling…", back: "Go back",
  cancelFailed: "Could not cancel this class.", ineligible: "This occurrence is no longer available for that action.",
  cancelDone: "Class cancelled.", history: "History", historyLoading: "Loading attendance…",
  historyFailed: "Could not load attendance.", historyCancelled: "Class cancelled. Attendance does not apply.",
  noAttendance: "Attendance was not recorded.", partialAttendance: "Some attendance could not be verified.",
  noAttendees: "No students on record for this occurrence.", present: "Attended", absent: "Absent",
  requested: "Join requested", notRequested: "No join request", unknownEvidence: "Attendance is unverified.",
  attemptBasis: "Join requests are recorded; a connection is not confirmed.", roomUnavailable: "The classroom service is unavailable.",
  signIn: "Sign in again to join.", joinForbidden: "This account cannot host this class.", network: "Check your connection and try again.",
  duration: "Actual duration", plannedDuration: "Scheduled duration", estimatedDuration: "Estimated duration",
  durationUnknown: "Actual duration not recorded.", attendanceBasis: "Based on verified classroom connections.", minutes: "min",
  previousWeek: "Previous week", nextWeek: "Next week", today: "Today", close: "Close",
  tasksSub: "View and assign class tasks", eyebrow: "Freelance tutor", welcome: "Welcome,",
  newClass: "+ Class", expectedThisWeek: "Available balance", classes: "Classes",
  studentsBooked: "Students booked", viewProfit: "View profit", myClasses: "My classes",
  active: "active", listed: "listed", market: "Market", calendar: "Calendar",
};
const ar: typeof en = {
  todayOnline: "حصص اليوم عبر الإنترنت", sessions: "الحصص", loading: "جارٍ تحميل الحصص…",
  noOnlineToday: "لا توجد حصص عبر الإنترنت اليوم.", noSessions: "لا توجد حصص في هذا اليوم.",
  loadFailed: "تعذّر تحميل الحصص.", retry: "إعادة المحاولة", online: "عبر الإنترنت", inPerson: "حضوري",
  scheduled: "مجدولة", live: "مباشرة الآن", ended: "انتهت", past: "سابقة", cancelled: "ملغاة",
  unknown: "غير معروف", join: "انضمام", rejoin: "الانضمام مجددًا", joining: "جارٍ الانضمام…",
  opens: "يُتاح الانضمام قبل الحصة بـ١٥ دقيقة.", startsIn: "تبدأ بعد", elapsed: "الوقت المنقضي",
  joinFailed: "تعذّر الانضمام إلى الحصة.", cancel: "إلغاء الحصة", reason: "سبب الإلغاء",
  reasonHint: "اكتب رسالة لطلابك", submit: "إرسال", dismiss: "إغلاق",
  invalidReason: "اكتب سببًا يتراوح طوله بين حرف واحد و٥٠٠ حرف.", confirmTitle: "هل تريد إلغاء هذه الحصة؟",
  confirmMessage: "سيُلغى هذا الموعد فقط، وسيُبلَّغ الطلاب الذين حجزوا الحصة.",
  confirm: "تأكيد الإلغاء", cancelling: "جارٍ الإلغاء…", back: "رجوع",
  cancelFailed: "تعذّر إلغاء الحصة.", ineligible: "لم يعد هذا الإجراء متاحًا لهذا الموعد.",
  cancelDone: "أُلغيت الحصة.", history: "السجل", historyLoading: "جارٍ تحميل سجل الحضور…",
  historyFailed: "تعذّر تحميل سجل الحضور.", historyCancelled: "أُلغيت الحصة، لذا لا ينطبق عليها سجل الحضور.",
  noAttendance: "لم يُسجَّل الحضور.", partialAttendance: "تعذّر التحقق من بعض بيانات الحضور.",
  noAttendees: "لا يوجد طلاب مسجّلون لهذا الموعد.", present: "حاضر", absent: "غائب",
  requested: "طلب الانضمام", notRequested: "لا يوجد طلب انضمام", unknownEvidence: "لم يتم التحقق من الحضور.",
  attemptBasis: "تظهر طلبات الانضمام المسجّلة، ولا تؤكد الاتصال بالفصل.", roomUnavailable: "خدمة الفصل المباشر غير متاحة.",
  signIn: "سجّل الدخول مجددًا للانضمام.", joinForbidden: "لا يمكن لهذا الحساب استضافة الحصة.", network: "تحقّق من الاتصال ثم أعد المحاولة.",
  duration: "المدة الفعلية", plannedDuration: "المدة المجدولة", estimatedDuration: "المدة التقديرية",
  durationUnknown: "لم تُسجّل المدة الفعلية.", attendanceBasis: "بحسب الاتصالات المؤكدة بالفصل.", minutes: "دقيقة",
  previousWeek: "الأسبوع السابق", nextWeek: "الأسبوع التالي", today: "اليوم", close: "إغلاق",
  tasksSub: "عرض مهام الحصص وإسنادها", eyebrow: "مدرّس مستقل", welcome: "مرحبًا،",
  newClass: "+ حصة", expectedThisWeek: "الرصيد المتاح", classes: "الحصص",
  studentsBooked: "الطلاب الحاجزون", viewProfit: "عرض الأرباح", myClasses: "حصصي",
  active: "نشطة", listed: "معروضة", market: "السوق", calendar: "التقويم",
};

export function attendanceBasisKey(basis?: string) {
  if (basis === "participant_connected" || basis === "room_connections") return "attendanceBasis";
  return basis === "room_join_requests" ? "attemptBasis" : "unknownEvidence";
}

export function attendanceLabelKey(basis: string | undefined, status: "present" | "absent" | "unknown") {
  if (attendanceBasisKey(basis) === "attendanceBasis") return status;
  if (basis === "room_join_requests") return status === "present" ? "requested" : status === "absent" ? "notRequested" : "unknown";
  return "unknown";
}

export function hostJoinErrorKey(status?: number) {
  return status === 401 ? "signIn" : status === 403 ? "joinForbidden" : status === 404 || status === 409 ? "ineligible" :
    status === 503 ? "roomUnavailable" : status === 0 ? "network" : "joinFailed";
}

function formats(locale: string, timeZone?: string) {
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone });
  const fullDate = new Intl.DateTimeFormat(locale, { dateStyle: "full", calendar: "gregory", timeZone });
  const shortDay = new Intl.DateTimeFormat(locale, { weekday: "narrow" });
  const dayNumber = new Intl.DateTimeFormat(locale, { day: "numeric", calendar: "gregory" });
  const number = new Intl.NumberFormat(locale, { useGrouping: false });
  const twoDigits = new Intl.NumberFormat(locale, { minimumIntegerDigits: 2, useGrouping: false });
  return {
    time, fullDate, shortDay, dayNumber, number,
    timer: (seconds: number) => `\u2066${number.format(Math.floor(seconds / 60))}:${twoDigits.format(seconds % 60)}\u2069`,
  };
}
const presentations = new Map<string, typeof en & ReturnType<typeof formats>>();
export function tutorLocale(locale: Locale, zone?: string) {
  const key = `${locale}:${zone ?? ""}`;
  let result = presentations.get(key);
  if (!result) {
    result = { ...(locale === "ar" ? ar : en), ...formats(locale === "ar" ? "ar-u-nu-arab" : "en-GB", zone) };
    presentations.set(key, result);
  }
  return result;
}
