import { describe, expect, open, test } from "nsh/test";
import { BASIC_CATALOG_V1_ID } from "../../core/catalog";
import {
  applyDateTimeEdit,
  clampTimeToBounds,
  extractIsoDatePart,
  extractIsoTimePart,
  resolveDateTimeFlags,
} from "./datetime_helpers";

const HARNESS = "../../renderer/test_harness.tsx";

describe("Basic Catalog DateTimeInput", () => {
  test("pure ISO 8601 helpers normalize, validate, preserve parts, and clamp time bounds", () => {
    expect(resolveDateTimeFlags(undefined, undefined)).toEqual({
      enableDate: true,
      enableTime: false,
      mode: "date",
    });
    expect(resolveDateTimeFlags(undefined, true)).toEqual({
      enableDate: false,
      enableTime: true,
      mode: "time",
    });
    expect(resolveDateTimeFlags(true, true)).toEqual({
      enableDate: true,
      enableTime: true,
      mode: "datetime",
    });

    expect(extractIsoDatePart("2026-10-28T09:30:00Z")).toBe("2026-10-28");
    expect(extractIsoDatePart("2026-02-30")).toBeNull();
    expect(extractIsoDatePart("")).toBeNull();

    expect(extractIsoTimePart("2026-10-28T14:45:30+03:00")).toBe("14:45");
    expect(extractIsoTimePart("09:15")).toBe("09:15");
    expect(extractIsoTimePart("25:00")).toBeNull();

    expect(clampTimeToBounds("07:30", "09:00", "17:00")).toBe("09:00");
    expect(clampTimeToBounds("19:00", "09:00", "17:00")).toBe("17:00");
    expect(clampTimeToBounds("12:15", "09:00", "17:00")).toBe("12:15");

    expect(
      applyDateTimeEdit("datetime", "2026-10-15T10:30:00", {
        kind: "date",
        value: "2026-10-20",
      }),
    ).toBe("2026-10-20T10:30:00");

    expect(
      applyDateTimeEdit(
        "datetime",
        "",
        { kind: "time", value: "11:15" },
        { todayIso: () => "2026-10-28" },
      ),
    ).toBe("2026-10-28T11:15:00");
  });

  test("renders date-only mode with min/max bounds and writes ISO 8601 date two-way to @path", async () => {
    const app = await open(HARNESS, {
      platform: "macos",
      clock: { time: new Date("2026-10-28T12:00:00Z") },
      host: {
        params: {
          messages: [
            {
              version: "1.0",
              createSurface: {
                surfaceId: "s_dt_date",
                catalogId: BASIC_CATALOG_V1_ID,
                dataModel: { contractStart: "2026-10-15" },
                components: [
                  {
                    id: "root",
                    component: "Column",
                    children: ["start_date", "preview"],
                  },
                  {
                    id: "start_date",
                    component: "DateTimeInput",
                    label: "Contract Start",
                    enableDate: true,
                    enableTime: false,
                    min: "2026-10-10",
                    max: "2026-10-20",
                    value: { "@path": "/contractStart" },
                  },
                  {
                    id: "preview",
                    component: "Text",
                    text: {
                      "@call": "formatString",
                      args: { value: "ISO: ${/contractStart}" },
                    },
                  },
                ],
              },
            },
          ],
        },
        handlers: { "a2ui.data": null },
      },
    });

    expect(app.shows("text:Contract Start")).toBe(true);
    expect(app.shows("text:ISO: 2026-10-15")).toBe(true);
    expect(app.shows("id:s_dt_date:start_date:time")).toBe(false);

    // Open calendar popup via trigger.
    await app.press("id:s_dt_date:start_date:date-trigger");
    await app.waitFor("label:2026-10-18");

    // Dates outside [min, max] are disabled by disabledMatcher.
    expect(app.enabled("label:2026-10-05")).toBe(false);
    expect(app.enabled("label:2026-10-25")).toBe(false);
    expect(app.enabled("label:2026-10-18")).toBe(true);

    // Pick 2026-10-18 and verify two-way @path update.
    await app.press("label:2026-10-18");
    expect(app.shows("text:ISO: 2026-10-18")).toBe(true);

    await app.host.send("a2ui.readData", {
      surfaceId: "s_dt_date",
      path: "/contractStart",
    });
    expect(
      (app.host.posts().filter((p) => p.name === "a2ui.data").pop()?.data as { value?: unknown })
        ?.value,
    ).toBe("2026-10-18");
  });

  test("renders time-only mode when enableTime=true and writes HH:MM with min/max clamping", async () => {
    const app = await open(HARNESS, {
      platform: "macos",
      host: {
        params: {
          messages: [
            {
              version: "1.0",
              createSurface: {
                surfaceId: "s_dt_time",
                catalogId: BASIC_CATALOG_V1_ID,
                dataModel: { meetingTime: "09:30" },
                components: [
                  {
                    id: "root",
                    component: "Column",
                    children: ["time_only", "preview"],
                  },
                  {
                    id: "time_only",
                    component: "DateTimeInput",
                    label: "Meeting Time",
                    enableTime: true,
                    min: "08:00:00Z",
                    max: "17:00:00Z",
                    value: { "@path": "/meetingTime" },
                  },
                  {
                    id: "preview",
                    component: "Text",
                    text: {
                      "@call": "formatString",
                      args: { value: "Time: ${/meetingTime}" },
                    },
                  },
                ],
              },
            },
          ],
        },
        handlers: { "a2ui.data": null },
      },
    });

    expect(app.shows("text:Meeting Time")).toBe(true);
    expect(app.shows("id:s_dt_time:time_only:date-trigger")).toBe(false);
    expect(app.shows("text:Time: 09:30")).toBe(true);

    // Select the hour segment ("09") and step up to "10".
    await app.press("id:s_dt_time:time_only:time:hour");
    await app.keyboard.press("up");
    expect(app.shows("text:Time: 10:30")).toBe(true);

    // Stepping down past min ("08:00") clamps to "08:00".
    await app.keyboard.press("down");
    await app.keyboard.press("down");
    await app.keyboard.press("down");
    expect(app.shows("text:Time: 08:00")).toBe(true);

    // TimeField receives min "08:00" natively: a minute step down from 08:00
    // stays on 08:00. Without the native bound it wraps to the in-range 08:59
    // (measured on nsh 0.10.0, 2026-12-17), which the write clamp alone would let through.
    await app.press("id:s_dt_time:time_only:time:minute");
    await app.keyboard.press("down");
    expect(app.shows("text:Time: 08:59")).toBe(false);
    expect(app.shows("text:Time: 08:00")).toBe(true);

    // Stepping the hour up past max ("17:00") lands on "17:00".
    await app.press("id:s_dt_time:time_only:time:hour");
    for (let i = 0; i < 12; i++) {
      await app.keyboard.press("up");
    }
    expect(app.shows("text:Time: 17:00")).toBe(true);

    await app.host.send("a2ui.readData", {
      surfaceId: "s_dt_time",
      path: "/meetingTime",
    });
    expect(
      (app.host.posts().filter((p) => p.name === "a2ui.data").pop()?.data as { value?: unknown })
        ?.value,
    ).toBe("17:00");
  });

  test("preserves complementary date and time parts in combined mode and handles @checks and @accessibility", async () => {
    const app = await open(HARNESS, {
      platform: "macos",
      clock: { time: new Date("2026-10-28T12:00:00Z") },
      host: {
        params: {
          messages: [
            {
              version: "1.0",
              createSurface: {
                surfaceId: "s_dt_both",
                catalogId: BASIC_CATALOG_V1_ID,
                dataModel: {
                  appointment: "2026-10-15T10:30:00Z",
                  requiredVal: "",
                  warnCheck: {
                    valid: false,
                    message: "Outside standard business hours",
                    severity: "warning",
                  },
                },
                components: [
                  {
                    id: "root",
                    component: "Column",
                    children: ["appt_input", "required_dt", "preview"],
                  },
                  {
                    id: "appt_input",
                    component: "DateTimeInput",
                    label: "Appointment",
                    enableDate: true,
                    enableTime: true,
                    value: { "@path": "/appointment" },
                    "@accessibility": {
                      label: "Schedule Appointment",
                      description: "Choose date and start time",
                    },
                    "@checks": [{ condition: { "@path": "/warnCheck" } }],
                  },
                  {
                    id: "required_dt",
                    component: "DateTimeInput",
                    label: "Deadline",
                    enableDate: true,
                    value: { "@path": "/requiredVal" },
                    "@checks": [
                      {
                        condition: {
                          "@call": "required",
                          args: { value: { "@path": "/requiredVal" } },
                        },
                        message: "Deadline is required.",
                      },
                    ],
                  },
                  {
                    id: "preview",
                    component: "Text",
                    text: {
                      "@call": "formatString",
                      args: { value: "Appt: ${/appointment}" },
                    },
                  },
                ],
              },
            },
          ],
        },
        handlers: { "a2ui.a11y": null, "a2ui.data": null },
      },
    });

    // Timezone-suffixed initial value normalized cleanly without error.
    expect(app.shows("text:Outside standard business hours")).toBe(true);
    expect(app.shows("text:Deadline is required.")).toBe(true);

    // Edit time in combined mode -> preserves 2026-10-15 date and the Z.
    await app.press("id:s_dt_both:appt_input:time:hour");
    await app.keyboard.press("up");
    expect(app.shows("text:Appt: 2026-10-15T11:30:00Z")).toBe(true);

    // Edit date in combined mode -> preserves 11:30 time.
    await app.press("id:s_dt_both:appt_input:date-trigger");
    await app.waitFor("label:2026-10-20");
    await app.press("label:2026-10-20");
    expect(app.shows("text:Appt: 2026-10-20T11:30:00Z")).toBe(true);

    // Pick a date on the empty required field -> clears validation error.
    await app.press("id:s_dt_both:required_dt:date-trigger");
    await app.waitFor("label:2026-10-28");
    await app.press("label:2026-10-28");
    expect(app.shows("text:Deadline is required.")).toBe(false);

    // Verify @accessibility snapshot on combined group.
    const snap = app.host
      .posts()
      .find(
        (p) =>
          p.name === "a2ui.a11y" &&
          (p.data as { componentId?: string }).componentId === "appt_input",
      );
    expect((snap?.data as { snapshot?: Record<string, unknown> })?.snapshot).toEqual({
      label: "Schedule Appointment",
      description: "Choose date and start time",
      hidden: false,
      role: "group",
    });
  });
});

interface IsoFormCase {
  readonly form: string;
  readonly value: string;
  readonly enableDate?: boolean;
  readonly enableTime?: boolean;
  /** What the field shows: the date trigger text, then the hour and minute. */
  readonly shown: readonly string[];
  /** The day the opened `DatePicker` has selected, when a date is shown. */
  readonly selectedDay?: string;
  readonly edit: "hour-up" | { readonly pick: string };
  readonly written: string;
}

const ISO_FORM_CASES: readonly IsoFormCase[] = [
  {
    form: "a date-time with Z",
    value: "2026-10-15T10:30:00Z",
    enableDate: true,
    enableTime: true,
    shown: ["2026-10-15", "10", "30"],
    edit: "hour-up",
    written: "2026-10-15T11:30:00Z",
  },
  {
    form: "a date-time with seconds, a fraction and a ±HH:MM offset",
    value: "2026-10-15T10:30:45.250+03:00",
    enableDate: true,
    enableTime: true,
    shown: ["2026-10-15", "10", "30"],
    selectedDay: "2026-10-15",
    edit: { pick: "2026-10-20" },
    written: "2026-10-20T10:30:45.250+03:00",
  },
  {
    form: "a date-time with a ±HHMM offset",
    value: "2026-10-15T10:30:00-0500",
    enableDate: true,
    enableTime: true,
    shown: ["2026-10-15", "10", "30"],
    edit: "hour-up",
    written: "2026-10-15T11:30:00-0500",
  },
  {
    form: "a local date-time without seconds",
    value: "2026-10-15T10:30",
    enableDate: true,
    enableTime: true,
    shown: ["2026-10-15", "10", "30"],
    edit: "hour-up",
    written: "2026-10-15T11:30",
  },
  {
    form: "a date-time with a lowercase t and z",
    value: "2026-10-15t10:30:00z",
    enableDate: true,
    enableTime: true,
    shown: ["2026-10-15", "10", "30"],
    edit: "hour-up",
    written: "2026-10-15T11:30:00Z",
  },
  {
    form: "a date-only value in a date-time field",
    value: "2026-10-15",
    enableDate: true,
    enableTime: true,
    shown: ["2026-10-15", "00", "00"],
    edit: "hour-up",
    written: "2026-10-15T01:00:00",
  },
  {
    form: "a date-time value in a date-only field",
    value: "2026-10-15T10:30:00+03:00",
    enableDate: true,
    shown: ["2026-10-15"],
    selectedDay: "2026-10-15",
    edit: { pick: "2026-10-20" },
    written: "2026-10-20",
  },
  {
    form: "a time with seconds",
    value: "10:30:15",
    enableTime: true,
    shown: ["10", "30"],
    edit: "hour-up",
    written: "11:30:00",
  },
  {
    form: "a time with a ±HH:MM offset",
    value: "09:30+03:00",
    enableTime: true,
    shown: ["09", "30"],
    edit: "hour-up",
    written: "10:30+03:00",
  },
];

async function openIsoField(c: IsoFormCase) {
  return open(HARNESS, {
    platform: "macos",
    clock: { time: new Date("2026-10-28T12:00:00Z") },
    host: {
      params: {
        messages: [
          {
            version: "1.0",
            createSurface: {
              surfaceId: "s_iso",
              catalogId: BASIC_CATALOG_V1_ID,
              dataModel: { value: c.value },
              components: [
                { id: "root", component: "Column", children: ["field", "preview"] },
                {
                  id: "field",
                  component: "DateTimeInput",
                  ...(c.enableDate !== undefined ? { enableDate: c.enableDate } : {}),
                  ...(c.enableTime !== undefined ? { enableTime: c.enableTime } : {}),
                  value: { "@path": "/value" },
                },
                {
                  id: "preview",
                  component: "Text",
                  text: { "@call": "formatString", args: { value: "Value: ${/value}" } },
                },
              ],
            },
          },
        ],
      },
      handlers: { "a2ui.data": null },
    },
  });
}

describe("Basic Catalog DateTimeInput: A2UI ISO 8601 forms", () => {
  for (const c of ISO_FORM_CASES) {
    test(`reads ${c.form} into DatePicker / TimeField and writes back ${c.written}`, async () => {
      const app = await openIsoField(c);
      const texts = app.texts().filter((t) => t !== "Clear" && t !== ":" && !t.startsWith("Value:"));
      expect(texts).toEqual([...c.shown]);

      if (c.edit === "hour-up") {
        await app.press("id:s_iso:field:time:hour");
        await app.keyboard.press("up");
      } else {
        await app.press("id:s_iso:field:date-trigger");
        await app.waitFor(`label:${c.edit.pick}`);
        if (c.selectedDay !== undefined) {
          expect(app.accessibility(`label:${c.selectedDay}`)?.selected).toBe(true);
        }
        await app.press(`label:${c.edit.pick}`);
      }
      expect(app.shows(`text:Value: ${c.written}`)).toBe(true);
    });
  }

  test("shows no date and 00:00 for a value that is not one whole ISO form", async () => {
    const app = await openIsoField({
      form: "junk",
      value: "2026-10-15T10:30abc",
      enableDate: true,
      enableTime: true,
      shown: [],
      edit: "hour-up",
      written: "",
    });
    const texts = app.texts().filter((t) => t !== ":" && !t.startsWith("Value:"));
    expect(texts).toEqual(["Select date", "00", "00"]);
  });
});

describe("Basic Catalog DateTimeInput: min and max from the data model", () => {
  function limitedField(
    props: Record<string, unknown>,
    dataModel: Record<string, unknown>,
  ) {
    return open(HARNESS, {
      platform: "macos",
      clock: { time: new Date("2026-10-28T12:00:00Z") },
      host: {
        params: {
          messages: [
            {
              version: "1.0",
              createSurface: {
                surfaceId: "s_limit",
                catalogId: BASIC_CATALOG_V1_ID,
                dataModel,
                components: [
                  { id: "root", component: "Column", children: ["field", "preview"] },
                  {
                    id: "field",
                    component: "DateTimeInput",
                    value: { "@path": "/value" },
                    ...props,
                  },
                  {
                    id: "preview",
                    component: "Text",
                    text: { "@call": "formatString", args: { value: "Value: ${/value}" } },
                  },
                ],
              },
            },
          ],
        },
      },
    });
  }

  test("days outside a bound min and a computed max cannot be picked, also after an update", async () => {
    const app = await limitedField(
      {
        enableDate: true,
        min: { "@path": "/from" },
        max: { "@call": "formatString", args: { value: "2026-10-${/lastDay}" } },
      },
      { value: "2026-10-15", from: "2026-10-10", lastDay: "20" },
    );
    await app.press("id:s_limit:field:date-trigger");
    await app.waitFor("label:2026-10-18");
    expect(app.enabled("label:2026-10-05")).toBe(false);
    expect(app.enabled("label:2026-10-18")).toBe(true);
    expect(app.enabled("label:2026-10-25")).toBe(false);

    await app.host.send("a2ui.message", {
      version: "1.0",
      updateDataModel: { surfaceId: "s_limit", path: "/from", value: "2026-10-01" },
    });
    expect(app.enabled("label:2026-10-05")).toBe(true);
  });

  test("a time stops at a bound min", async () => {
    const app = await limitedField(
      { enableTime: true, min: { "@path": "/opens" } },
      { value: "09:30", opens: "09:00" },
    );
    await app.press("id:s_limit:field:time:hour");
    await app.keyboard.press("down");
    expect(app.shows("text:Value: 09:00")).toBe(true);
  });
});
