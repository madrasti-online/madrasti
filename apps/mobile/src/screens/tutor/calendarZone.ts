const formatters = new Map<string, Intl.DateTimeFormat>();

/** Calendar selection uses a civil date (year/month/day), not a 24h UTC bucket.
 * The Date returned carries those *fields* in the device zone for existing date
 * navigation helpers; do not send its ISO instant to the occurrence API. */
export function tutorCivilDate(instantMs: number, zone: string | undefined) {
  if (!zone) return new Date(instantMs);
  let fmt = formatters.get(zone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US-u-nu-latn", { timeZone: zone, calendar: "gregory",
      year: "numeric", month: "2-digit", day: "2-digit" });
    formatters.set(zone, fmt);
  }
  const parts = fmt.formatToParts(instantMs);
  const part = (type: string) => Number(parts.find(p => p.type === type)?.value);
  return new Date(part("year"), part("month") - 1, part("day"));
}
