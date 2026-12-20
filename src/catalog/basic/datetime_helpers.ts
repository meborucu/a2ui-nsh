/**
 * Pure ISO 8601 parsing, normalization, clamping, and formatting helpers for
 * A2UI Basic Catalog v1 `DateTimeInput`.
 *
 * Bridges A2UI v1.0 ISO 8601 strings (`""`, `"YYYY-MM-DD"`,
 * `"HH:MM[:SS[.fff]]"`, or a date-time joined by `T`, `t` or a space, each time
 * with an optional `Z` or `±HH:MM` / `±HHMM` / `±HH` offset; see
 * `parseIsoValue`) onto `nsh` `DatePicker` (`DatePickerValue`: an ISO date
 * `"YYYY-MM-DD"`, a date and time `"YYYY-MM-DDTHH:MM"`, a `[start, end]` range,
 * or `null`) and `TimeField` (`string`: `"HH:MM"` | `"HH:MM:SS"`), and writes
 * an edit back in the shape of the value it replaces (`applyDateTimeEdit`).
 * Measured on `nsh 0.10.1` (2026-12-20): both controls still reject empty
 * strings and timezone suffixes; headless, `""`, `"…Z"` and `"…+03:00"` log
 * `warn DatePicker.value: expected an ISO date` / `warn TimeField.value:
 * expected a time of day` and are dropped (no day selected; `00:00` shown),
 * while `DatePicker` also takes `"YYYY-MM-DDTHH:MM"`
 * (`measured/date_values.test.tsx`).
 */

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
// `HH:MM`, `HH:MM:SS`, `HH:MM:SS.fff` (or `,fff`), then an optional `Z` or a
// `±HH:MM` / `±HHMM` / `±HH` offset; `z` is read as `Z`, as RFC 3339 allows.
const ISO_TIME_RE =
  /^(\d{2}):(\d{2})(?::(\d{2})(?:[.,]\d+)?)?([Zz]|[+-](\d{2})(?::?(\d{2}))?)?$/;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) {
    return false;
  }
  return day <= daysInMonth(year, month);
}

function isValidClockTime(hour: number, minute: number, second: number): boolean {
  return (
    hour >= 0 &&
    hour <= 23 &&
    minute >= 0 &&
    minute <= 59 &&
    second >= 0 &&
    second <= 59
  );
}

/**
 * An A2UI ISO 8601 value split into what `nsh`'s controls take and the shape
 * it was written in, so a write-back keeps that shape.
 */
export interface IsoValue {
  /** `"YYYY-MM-DD"` for `DatePicker`, or `null` when the value has no date. */
  readonly date: string | null;
  /** `"HH:MM"` wall-clock time for `TimeField`, or `null` when it has no time. */
  readonly time: string | null;
  /** The time as written, without its zone: `"HH:MM"`, `"HH:MM:SS"` or `"HH:MM:SS.fff"`. */
  readonly timeText: string | null;
  /** Whether the written time carries seconds. */
  readonly hasSeconds: boolean;
  /** `""` (local), `"Z"`, or the offset as written (`"+03:00"`, `"-0500"`, `"+03"`). */
  readonly zone: string;
}

function parseIsoDate(text: string): string | null {
  const match = ISO_DATE_RE.exec(text);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return isValidCalendarDate(year, month, day) ? text : null;
}

function parseIsoTime(
  text: string,
): Pick<IsoValue, "time" | "timeText" | "hasSeconds" | "zone"> | null {
  const match = ISO_TIME_RE.exec(text);
  if (!match) {
    return null;
  }
  const second = match[3] !== undefined ? Number(match[3]) : 0;
  if (!isValidClockTime(Number(match[1]), Number(match[2]), second)) {
    return null;
  }
  const rawZone = match[4] ?? "";
  if (match[5] !== undefined) {
    const offsetMinute = match[6] !== undefined ? Number(match[6]) : 0;
    if (Number(match[5]) > 23 || offsetMinute > 59) {
      return null;
    }
  }
  return {
    time: `${match[1]}:${match[2]}`,
    timeText: text.slice(0, text.length - rawZone.length),
    hasSeconds: match[3] !== undefined,
    zone: rawZone === "z" ? "Z" : rawZone,
  };
}

/**
 * Parses an A2UI ISO 8601 date (`"YYYY-MM-DD"`), time (`"HH:MM[:SS[.fff]]"`
 * with an optional `Z` / offset) or date-time (date, `T`, `t` or space, time),
 * returning `null` unless the whole trimmed string is one of these. The time
 * stays the wall-clock time written in its own zone: nothing is shifted.
 */
export function parseIsoValue(raw: string | undefined): IsoValue | null {
  const trimmed = (raw ?? "").trim();
  if (trimmed.length === 0) {
    return null;
  }
  const date = parseIsoDate(trimmed);
  if (date !== null) {
    return { date, time: null, timeText: null, hasSeconds: false, zone: "" };
  }
  const separator = trimmed.charAt(10);
  if (separator === "T" || separator === "t" || separator === " ") {
    const datePart = parseIsoDate(trimmed.slice(0, 10));
    const timePart = parseIsoTime(trimmed.slice(11));
    return datePart !== null && timePart !== null ? { date: datePart, ...timePart } : null;
  }
  const timePart = parseIsoTime(trimmed);
  return timePart !== null ? { date: null, ...timePart } : null;
}

/** Active display/editing mode derived from `enableDate` and `enableTime`. */
export type DateTimeMode = "date" | "time" | "datetime";

/**
 * Resolves effective `(enableDate, enableTime)` flags following A2UI Basic
 * Catalog semantics: when `enableDate` is omitted it defaults to `!enableTime`,
 * so omitting both enables date-only mode while setting only `enableTime: true`
 * enables time-only mode.
 */
export function resolveDateTimeFlags(
  rawEnableDate: boolean | undefined,
  rawEnableTime: boolean | undefined,
): { readonly enableDate: boolean; readonly enableTime: boolean; readonly mode: DateTimeMode } {
  const enableTime = rawEnableTime ?? false;
  const enableDate = rawEnableDate ?? !enableTime;
  if (enableDate && enableTime) {
    return { enableDate: true, enableTime: true, mode: "datetime" };
  }
  if (enableTime) {
    return { enableDate: false, enableTime: true, mode: "time" };
  }
  return { enableDate: true, enableTime: false, mode: "date" };
}

/**
 * Extracts a validated `"YYYY-MM-DD"` date string from an ISO 8601 value,
 * returning `null` for empty, time-only, or impossible calendar dates.
 */
export function extractIsoDatePart(raw: string | undefined): string | null {
  return parseIsoValue(raw)?.date ?? null;
}

/**
 * Extracts a validated `"HH:MM"` 24-hour wall-clock time from an ISO 8601
 * time or date-time string without shifting timezones, returning `null` when
 * absent or invalid.
 */
export function extractIsoTimePart(raw: string | undefined): string | null {
  return parseIsoValue(raw)?.time ?? null;
}

/** Returns local calendar date `"YYYY-MM-DD"` (injectable clock seam for tests). */
export function getLocalIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function toMinutesOfDay(hhmm: string): number {
  const hour = Number(hhmm.slice(0, 2));
  const minute = Number(hhmm.slice(3, 5));
  return hour * 60 + minute;
}

/**
 * Clamps an `"HH:MM"` time within optional `[minTime, maxTime]` bounds.
 *
 * `BasicDateTimeInput` also hands these bounds to `TimeField`'s native
 * `min`/`max` (`nsh 0.10.0`); this clamp stays on every write so the data model
 * never receives an out-of-range time, whatever the native control does.
 */
export function clampTimeToBounds(
  time: string,
  minTime: string | null,
  maxTime: string | null,
): string {
  const normalized = extractIsoTimePart(time);
  if (!normalized) {
    return time;
  }
  const mins = toMinutesOfDay(normalized);
  if (minTime !== null) {
    const minMins = toMinutesOfDay(minTime);
    if (mins < minMins) {
      return minTime;
    }
  }
  if (maxTime !== null) {
    const maxMins = toMinutesOfDay(maxTime);
    if (mins > maxMins) {
      return maxTime;
    }
  }
  return normalized;
}

/**
 * Computes effective time bounds for `selectedDate` given raw `min`/`max`
 * ISO 8601 strings:
 * - In `"time"` mode, always applies any extracted `min`/`max` time parts.
 * - In `"datetime"` mode, applies `min`'s time bound when `min` has no date or
 *   matches `selectedDate`, and `max`'s time bound when `max` has no date or
 *   matches `selectedDate`.
 */
export function resolveEffectiveTimeBounds(
  mode: DateTimeMode,
  selectedDate: string | null,
  rawMin: string | undefined,
  rawMax: string | undefined,
): { readonly minTime: string | null; readonly maxTime: string | null } {
  const minDate = extractIsoDatePart(rawMin);
  const maxDate = extractIsoDatePart(rawMax);
  const rawMinTime = extractIsoTimePart(rawMin);
  const rawMaxTime = extractIsoTimePart(rawMax);

  if (mode === "time") {
    return { minTime: rawMinTime, maxTime: rawMaxTime };
  }

  const minTime =
    rawMinTime !== null && (minDate === null || selectedDate === minDate)
      ? rawMinTime
      : null;
  const maxTime =
    rawMaxTime !== null && (maxDate === null || selectedDate === maxDate)
      ? rawMaxTime
      : null;
  return { minTime, maxTime };
}

/**
 * Writes `"HH:MM"` with seconds (`":00"`) when the value it replaces carried
 * seconds; with no previous time, `withSecondsByDefault` decides.
 */
function formatEditedTime(
  hhmm: string,
  previous: IsoValue | null,
  withSecondsByDefault: boolean,
): string {
  const withSeconds = previous?.time != null ? previous.hasSeconds : withSecondsByDefault;
  return withSeconds ? `${hhmm}:00` : hhmm;
}

/**
 * Combines a date or time edit with the existing ISO 8601 string according to
 * `mode`, preserving the complementary part in `"datetime"` mode.
 *
 * The result keeps the shape of `currentRaw`: its `Z` or offset (written as
 * `Z` and `T` in uppercase) and whether it carries seconds, so an edit never
 * moves a value to another time zone or precision. A date edit keeps the
 * existing time as written (seconds and fraction too) unless a bound clamps it.
 * With no previous value a date-time is written local as `"YYYY-MM-DDTHH:MM:SS"`
 * and a time as `"HH:MM"`.
 */
export function applyDateTimeEdit(
  mode: DateTimeMode,
  currentRaw: string,
  edit: { readonly kind: "date"; readonly value: string | null } | { readonly kind: "time"; readonly value: string },
  options?: {
    readonly rawMin?: string;
    readonly rawMax?: string;
    readonly todayIso?: () => string;
  },
): string {
  if (mode === "date") {
    if (edit.kind !== "date" || edit.value === null) {
      return "";
    }
    return extractIsoDatePart(edit.value) ?? "";
  }

  const previous = parseIsoValue(currentRaw);
  const zone = previous?.time != null ? previous.zone : "";

  if (mode === "time") {
    if (edit.kind !== "time") {
      return currentRaw;
    }
    const bounds = resolveEffectiveTimeBounds(
      "time",
      null,
      options?.rawMin,
      options?.rawMax,
    );
    const clamped = clampTimeToBounds(edit.value, bounds.minTime, bounds.maxTime);
    if (extractIsoTimePart(clamped) === null) {
      return clamped;
    }
    return `${formatEditedTime(clamped, previous, false)}${zone}`;
  }

  // Combined "datetime" mode.
  if (edit.kind === "date") {
    if (edit.value === null) {
      return "";
    }
    const nextDate = extractIsoDatePart(edit.value);
    if (!nextDate) {
      return "";
    }
    const existingTime = previous?.time ?? "00:00";
    const bounds = resolveEffectiveTimeBounds(
      "datetime",
      nextDate,
      options?.rawMin,
      options?.rawMax,
    );
    const clampedTime = clampTimeToBounds(
      existingTime,
      bounds.minTime,
      bounds.maxTime,
    );
    const timeText =
      previous?.timeText != null && clampedTime === existingTime
        ? previous.timeText
        : formatEditedTime(clampedTime, previous, true);
    return `${nextDate}T${timeText}${zone}`;
  }

  const baseDate =
    previous?.date ?? (options?.todayIso ?? getLocalIsoDate)();
  const bounds = resolveEffectiveTimeBounds(
    "datetime",
    baseDate,
    options?.rawMin,
    options?.rawMax,
  );
  const clampedTime = clampTimeToBounds(
    edit.value,
    bounds.minTime,
    bounds.maxTime,
  );
  if (extractIsoTimePart(clampedTime) === null) {
    return `${baseDate}T${clampedTime}:00`;
  }
  return `${baseDate}T${formatEditedTime(clampedTime, previous, true)}${zone}`;
}
