export interface CalendarStop {
  name: string;
  country: string;
  lat: number;
  lng: number;
  day: number;
  note: string;
}

const escape = (text: string) => text.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
const compact = (date: Date) => date.toISOString().replace(/[-:]|\.\d+/g, "");

/** Lines longer than 75 bytes continue on the next line after a space (RFC 5545). */
function fold(line: string): string {
  const encoder = new TextEncoder();
  let out = "";
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) {
      out += "\r\n ";
      size = 1;
    }
    out += char;
    size += bytes;
  }
  return out;
}

/** "2027-04-02" plus a number of days, as a UTC date */
export const dayDate = (start: string, day: number) => new Date(Date.parse(`${start}T00:00:00Z`) + (day - 1) * 864e5);

/** "2 – 4 April 2027" */
export const planDates = (format: { dateTimeRange(start: Date, end: Date, options: object): string }, start: string, days: number) =>
  format.dateTimeRange(dayDate(start, 1), dayDate(start, days), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** A plan as a calendar file: one all-day event for each stop. */
export function toCalendar(plan: { id: string; name: string; start: string; version: string }, stops: CalendarStop[]): string {
  const stamp = compact(new Date(plan.version));
  const date = (day: number) => compact(dayDate(plan.start, day)).slice(0, 8);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//WorldLens//Travel plan//EN",
    `X-WR-CALNAME:${escape(plan.name)}`,
    ...stops.flatMap((s, i) => [
      "BEGIN:VEVENT",
      `UID:${plan.id}-${i + 1}@worldlens`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${date(s.day)}`,
      `DTEND;VALUE=DATE:${date(s.day + 1)}`,
      `SUMMARY:${escape(s.name)}`,
      `LOCATION:${escape(`${s.name}, ${s.country}`)}`,
      `GEO:${s.lat};${s.lng}`,
      ...(s.note ? [`DESCRIPTION:${escape(s.note)}`] : []),
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
    "",
  ]
    .map(fold)
    .join("\r\n");
}
