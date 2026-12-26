import { expect, open, test } from "nsh/test";
import { HARNESS, harnessOptions, sentActions, surfaceMessages } from "./test_support";

const form = surfaceMessages("s", [
  { id: "root", component: "Form", submit: "save", once: true, after: "list", children: ["title"] },
  { id: "title", component: "Field", field: "title", input: "text", label: "Title" },
]);

test("a missing handler leaves a waiting step available", async () => {
  const app = await open(HARNESS, harnessOptions(
    surfaceMessages("s", [{ id: "root", component: "Steps", answer: "steps" }]),
    {}, { noHandler: true, answer: { steps: [{ action: "save", input: {}, outcome: "waiting" }] } },
  ));
  await app.press("id:s:root:step:0:take");
  await app.press("id:s:root:step:0:ask:yes");
  expect(app.shows("id:s:root:step:0:take")).toBe(true);
  expect(sentActions(app)).toEqual([]);
});

test("pending and refused saves keep the draft and retry key until acceptance", async () => {
  const app = await open(HARNESS, harnessOptions(form, {}, { defer: "save", idempotencyKeys: ["k1", "k2"] }));
  await app.type("id:s:title", "note");
  await app.press("id:s:root:submit");
  expect(app.value("id:s:title")).toBe("note");
  expect(sentActions(app).map((a) => a.name)).toEqual(["save"]);
  await app.host.send("a2ui.settle", false);
  expect(app.value("id:s:title")).toBe("note");
  await app.press("id:s:root:submit");
  expect(sentActions(app).map((a) => a.context["idempotencyKey"])).toEqual(["k1", "k1"]);
  await app.host.send("a2ui.settle", true);
  expect(app.value("id:s:title")).toBe("");
  expect(sentActions(app).map((a) => a.name)).toEqual(["save", "save", "screen:list"]);
});

test("accepting an earlier save preserves a newer draft", async () => {
  const app = await open(HARNESS, harnessOptions(form, {}, { defer: "save" }));
  await app.type("id:s:title", "x");
  await app.press("id:s:root:submit");
  await app.type("id:s:title", "y");
  await app.host.send("a2ui.settle", true);
  expect(app.value("id:s:title")).toBe("xy");
  expect(sentActions(app).map((a) => a.name)).toEqual(["save"]);
});

test("a replacement step at the same index needs its own confirmation", async () => {
  const step = (action: string) => ({ steps: [{ action, input: {}, outcome: "waiting" }] });
  const app = await open(HARNESS, harnessOptions(
    surfaceMessages("s", [{ id: "root", component: "Steps", answer: "steps" }]),
    {}, { answer: step("first") },
  ));
  await app.press("id:s:root:step:0:take");
  await app.host.send("a2ui.answer", step("second"));
  expect(app.shows("id:s:root:step:0:ask:yes")).toBe(false);
  expect(sentActions(app)).toEqual([]);
});

test("a write waits for acceptance before refreshing and keeps newer words", async () => {
  const app = await open(HARNESS, harnessOptions(surfaceMessages("s", [
    { id: "root", component: "Conversation", kind: "item", screen: "item",
      around: { "@path": "/around" }, rows: { "@path": "/rows" } },
  ], { around: { talk: "r_item_1", people: [], unread: false }, rows: [] }),
  {}, { defer: "talk.write" }));
  await app.type("id:s:root:text", "x");
  await app.press("id:s:root:send");
  expect(app.value("id:s:root:text")).toBe("x");
  expect(sentActions(app).map((a) => a.name)).toEqual(["talk.write"]);
  await app.type("id:s:root:text", "y");
  await app.host.send("a2ui.settle", true);
  expect(app.value("id:s:root:text")).toBe("xy");
  expect(sentActions(app).map((a) => a.name)).toEqual(["talk.write", "screen:item"]);
});

test("a rejected delivery leaves the form editable without navigating", async () => {
  const app = await open(HARNESS, harnessOptions(form, {}, { reject: "save" }));
  await app.type("id:s:title", "note");
  await app.press("id:s:root:submit");
  expect(app.value("id:s:title")).toBe("note");
  expect(sentActions(app).map((a) => a.name)).toEqual(["save"]);
});
