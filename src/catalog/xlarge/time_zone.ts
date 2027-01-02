import { parseIsoValue } from "../basic/datetime_helpers";

/** A workspace clock for display only. Undefined leaves the caller's original formatting intact. */
export type LocalInstant = (value: unknown) => string | undefined;

/** Build one formatter per registry. Native nsh only knows zones included by the app or device. */
export function workspaceClock(timeZone?: string): LocalInstant | undefined {
  if (!timeZone) return undefined;
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    });
  } catch {
    return undefined;
  }

  return (value) => {
    if (typeof value !== "string" || value.length < 17) return undefined;
    const iso = parseIsoValue(value);
    if (!iso?.date || !iso.timeText || !iso.zone) return undefined;
    // Normalize the accepted ±HH and ±HHMM spellings before parsing an explicit offset.
    const zone = iso.zone.length === 3 ? iso.zone + ":00"
      : iso.zone.length === 5 ? iso.zone.slice(0, 3) + ":" + iso.zone.slice(3)
      : iso.zone;
    const clock = iso.hasSeconds ? iso.timeText.slice(0, 8) : iso.timeText + ":00";
    const ms = Date.parse(`${iso.date}T${clock}${zone}`);
    if (!Number.isFinite(ms)) return undefined;
    const parts = Object.fromEntries(formatter.formatToParts(ms).map(({ type, value }) => [type, value]));
    return `${parts.year.padStart(4, "0")}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
  };
}
