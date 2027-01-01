import { expect, open, test } from "nsh/test";
import { HARNESS, harnessOptions, reportedErrors, sentActions, surfaceMessages } from "./test_support";

const instant = "2026-11-20T09:15:00Z";
const late = "2026-11-20T21:15:00.984618Z";
const istanbul = { timeZone: "Europe/Istanbul" };

function table(values: string[], timeZone?: string) {
  return open(HARNESS, harnessOptions(surfaceMessages("times", [{
    id: "root", component: "Table", rows: { "@path": "/rows" },
    columns: [{ field: "at", label: "When", format: "datetime" }],
  }], { rows: values.map((at) => ({ at })) }), {}, { timeZone }));
}

test("Berlin skips and repeats an hour at the two UTC boundaries", async () => {
  const app = await table([
    "2026-03-29T00:59:59Z", "2026-03-29T01:00:00Z",
    "2026-10-25T00:59:59Z", "2026-10-25T01:00:00Z",
  ], "Europe/Berlin");
  expect(reportedErrors(app)).toEqual([]);
  expect(app.texts()).toEqual([
    "When", "2026-03-29 01:59", "2026-03-29 03:00", "2026-10-25 02:59", "2026-10-25 02:00",
  ]);
});

test("only complete instants shift, including offsets and fractional seconds", async () => {
  const app = await table([
    instant, late, "2026-11-20T01:30:00+05:30", "2026-11-20T08:00:00-0400",
    "2026-11-20", "09:15", "2026-11-20T09:15:00", "2026-02-30T09:15:00Z", "bad",
  ], istanbul.timeZone);
  expect(app.texts()).toEqual([
    "When", "2026-11-20 12:15", "2026-11-21 00:15", "2026-11-19 23:00", "2026-11-20 15:00",
    "2026-11-20", "09:15", "2026-11-20 09:15", "2026-02-30 09:15", "bad",
  ]);
});

test("an unavailable or omitted zone keeps the written clock", async () => {
  for (const zone of [undefined, "Unknown/City"]) {
    const app = await table([instant, "2026-11-20T01:30:00+05:30"], zone);
    expect(app.texts()).toEqual(["When", "2026-11-20 09:15", "2026-11-20 01:30"]);
    expect(reportedErrors(app)).toEqual([]);
  }
});

test("activities, the line below a cell, Detail and chart labels use the workspace day", async () => {
  const app = await open(HARNESS, harnessOptions(surfaceMessages("record", [
    { id: "root", component: "Card", children: ["activities", "details", "chart"] },
    { id: "activities", component: "Table", rows: { "@path": "/recordActivities" },
      columns: [{ field: "dueOn", label: "Due", format: "date", below: "at" }],
      rowAction: "screen:activities.one" },
    { id: "details", component: "Detail", record: { "@path": "/record" },
      rows: [{ field: "receivedAt", label: "Received", format: "datetime" }] },
    { id: "chart", component: "Chart", kind: "donut", data: { "@path": "/points" }, labelFormat: "month_day" },
  ], {
    recordActivities: [{ id: "a", dueOn: late, at: instant }], record: { receivedAt: late },
    points: [{ label: late, value: 1 }],
  }), {}, istanbul));
  expect(reportedErrors(app)).toEqual([]);
  expect(app.texts()).toEqual(["Due", "2026-11-21", "2026-11-20 12:15", "Received", "2026-11-21 00:15", "11-21", "1"]);
  expect(app.shows("label:Received: 2026-11-21 00:15")).toBe(true);
  await app.press("id:record:activities:row:id:a");
  expect(sentActions(app)[0]?.context).toEqual({ id: "a" });
});

test("the calendar places a start on its local day and leaves wall times alone", async () => {
  const app = await open(HARNESS, harnessOptions(surfaceMessages("cal", [
    { id: "root", component: "Calendar", month: { "@path": "/month" }, screen: "calendar.month" },
  ], { month: {
    month: "2026-11", first: "2026-11-01", last: "2026-11-30",
    items: [
      { id: "a", day: "2026-11-20", time: "21:15", start: late, title: "Visit" },
      { id: "b", day: "2026-11-20", time: "09:00", title: "Call" },
    ],
  } }), {}, istanbul));
  expect(app.shows("label:2026-11-21 00:15 Visit")).toBe(true);
  expect(app.shows("label:2026-11-20 09:00 Call")).toBe(true);
});

test("conversation timestamps and accessible names agree", async () => {
  const app = await open(HARNESS, harnessOptions(surfaceMessages("talk", [
    { id: "root", component: "Conversation", rows: { "@path": "/talk" }, kind: "sample",
      around: { "@path": "/around" }, screen: "lab_samples.sample", called: { "@path": "/name" } },
  ], { talk: [{ id: "m", by: { name: "Ece" }, text: "Hello", at: instant }] }), {}, istanbul));
  expect(app.texts()).toContain("Ece · 2026-11-20 12:15");
  expect(app.shows("label:Ece, 2026-11-20 12:15, Hello")).toBe(true);
});

test("fields and help show local values but an untouched form submits the original instant", async () => {
  const app = await open(HARNESS, harnessOptions(surfaceMessages("form", [
    { id: "root", component: "Form", children: ["at", "day", "help"], submit: "save", submitLabel: "Save" },
    { id: "at", component: "Field", field: "at", input: "datetime", label: "When", default: instant, article: "help.when" },
    { id: "day", component: "Field", field: "day", input: "date", label: "Day", default: late },
    { id: "help", component: "Text", tone: "hint", code: "help", params: { at: late } },
  ]), { help: "Due {at}" }, istanbul));
  expect(reportedErrors(app)).toEqual([]);
  expect(app.value("id:form:at")).toBe("2026-11-20T12:15");
  expect(app.texts()).toContain("2026-11-21");
  expect(app.texts()).toContain("Due 2026-11-21 00:15");
  await app.press("id:form:at:info");
  await app.host.send("a2ui.answer", {
    title: "When", blocks: [{ kind: "paragraph", spans: [{ text: "At " }, { text: instant }] }],
  });
  expect(app.texts()).toContain("At 2026-11-20 12:15");
  await app.press("id:form:root:submit");
  expect(sentActions(app)[1]?.context).toEqual({ at: instant, day: late });
});

test("a draft refusal below a field formats an instant parameter and preserves typed text", async () => {
  const app = await open(HARNESS, harnessOptions(surfaceMessages("draft", [
    { id: "root", component: "Field", field: "note", input: "note", draft: true, label: "Note" },
  ]), { retry: "Try again at {at}" }, {
    ...istanbul, refuseActions: ["agents.draft"], answer: { code: "retry", params: { at: instant } },
  }));
  await app.type("id:draft:root", "Try later");
  await app.press("id:draft:root:draft");
  expect(app.texts()).toContain("Try again at 2026-11-20 12:15");
  expect(app.value("id:draft:root")).toBe("Try later");
});

test("dates on both parts of a cheque and timestamps in labels are display-only", async () => {
  const app = await open(HARNESS, harnessOptions(surfaceMessages("dates", [
    { id: "root", component: "Card", children: ["leaf", "note", "open"] },
    { id: "leaf", component: "ChequeLeaf", rows: { "@path": "/leaves" }, statePrefix: "state." },
    { id: "note", component: "Toast", code: "saved", params: { at: instant } },
    { id: "open", component: "Button", label: "open", labelParams: { at: instant },
      action: "open", context: { at: instant } },
  ], { leaves: [{ number: "1", date: late, stub: { number: "1", date: late } }] }),
  { saved: "Saved {at}", open: "Open {at}" }, { ...istanbul, toastMs: 0 }));
  expect(reportedErrors(app)).toEqual([]);
  expect(app.texts().filter((text) => text === "2026-11-21")).toHaveLength(2);
  expect(app.texts()).toContain("Saved 2026-11-20 12:15");
  expect(app.shows("label:Open 2026-11-20 12:15")).toBe(true);
  await app.press("id:dates:open");
  expect(sentActions(app)[0]?.context).toEqual({ at: instant });
});
