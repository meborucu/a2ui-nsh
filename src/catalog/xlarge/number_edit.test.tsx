import { describe, expect, open, test } from "nsh/test";
import { HARNESS, announced, harnessOptions, sentActions, surfaceMessages } from "./test_support";

const prompt = "1,50 or 1500?";
const numberEdit = {
  "1.500": { error: prompt },
  "1,50": { value: "1.50" },
  "": { value: null },
};
const amount = { id: "amount", component: "Field", field: "amount", label: "Amount", input: "money" };
const box = "id:s:amount";
const root = "id:s:root";
const submit = root + ":submit";

function form(field = {}, options: Record<string, unknown> = { numberEdit }, props = {}) {
  return open(HARNESS, harnessOptions(surfaceMessages("s", [
    { id: "root", component: "Form", submit: "save", submitLabel: "Save", children: ["amount"], ...props },
    { ...amount, ...field },
  ]), {}, options));
}

function edits(app: Awaited<ReturnType<typeof form>>) {
  return app.host.posts().filter((post) => post.name === "a2ui.numberEdit").map((post) => post.data);
}

function typing(text: string) {
  return Array.from(text, (_, i) => ({ change: text.slice(0, i + 1) }));
}

function detail(stored = "1.500") {
  return open(HARNESS, harnessOptions(surfaceMessages("s", [
    {
      id: "root", component: "Detail", update: "save", record: { "@path": "/item" },
      rows: [{ field: "amount", label: "Amount", edit: { input: "decimal" } }],
    },
  ], { item: { id: "a", amount: stored } }), {}, { numberEdit }));
}

describe("xlarge numberEdit", () => {
  test("a form announces the error once and only changes the outgoing value", async () => {
    const app = await form({}, { numberEdit }, { answer: "receipt" });
    await app.type(box, "1.500");
    await app.press(submit);
    await app.press(submit);
    expect(sentActions(app)).toEqual([]);
    expect(app.shows(box + ":error")).toBe(true);
    expect(app.texts()).toContain(prompt);
    expect(announced(app)).toEqual([prompt]);
    await app.clear(box);
    expect(app.shows(box + ":error")).toBe(false);
    await app.type(box, "1,50");
    await app.press(submit);
    expect(sentActions(app)[0]?.context).toEqual({ amount: "1.50" });
    expect(app.value(box)).toBe("1,50");
  });

  test("an untouched money default goes straight through", async () => {
    const app = await form({ default: "1.500" });
    await app.press(submit);
    expect(sentActions(app)[0]?.context).toEqual({ amount: "1.500" });
    expect(edits(app)).toEqual([]);
  });

  test("clearing and retyping the default feeds the same edit", async () => {
    const app = await form({ default: "1.500" });
    await app.clear(box);
    expect(app.value(box)).toBe("");
    await app.type(box, "1.500");
    await app.press(submit);
    expect(sentActions(app)).toEqual([]);
    expect(edits(app)).toEqual([
      { input: "money" }, { change: "" }, ...typing("1.500"), { read: "1.500" },
    ]);
    expect(app.texts()).toContain(prompt);
  });

  test("a cleared amount stays empty until the form resets", async () => {
    const app = await form({ default: "1.500" });
    await app.clear(box);
    await app.press(submit);
    expect(sentActions(app)[0]?.context).toEqual({});
    expect(app.value(box)).toBe("1.500");
    await app.press(submit);
    expect(sentActions(app)[1]?.context).toEqual({ amount: "1.500" });
  });

  test("clearing a required amount cannot restore the default on submit", async () => {
    const app = await form({ default: "1.500", checks: ["required"] });
    await app.clear(box);
    await app.press(submit);
    expect(sentActions(app)).toEqual([]);
    expect(app.texts()).toContain("Required");
    expect(app.value(box)).toBe("");
  });

  test("a wizard checks before moving and reads the same edit again on send", async () => {
    const app = await open(HARNESS, harnessOptions(surfaceMessages("s", [
      { id: "root", component: "Wizard", submit: "save", children: ["amount", "note"] },
      { ...amount, input: "number" },
      { id: "note", component: "Field", field: "note", input: "text", label: "Note" },
    ]), {}, { numberEdit }));
    const next = root + ":next";
    await app.type(box, "1.500");
    await app.press(next);
    expect(app.shows(box + ":error")).toBe(true);
    expect(announced(app)).toEqual([prompt]);
    await app.clear(box);
    await app.type(box, "1,50");
    await app.press(next);
    await app.press(root + ":back");
    expect(app.value(box)).toBe("1,50");
    await app.press(next);
    await app.type("id:s:note", "1.500");
    await app.press(next);
    expect(sentActions(app)[0]?.context).toEqual({ amount: "1.50", note: "1.500" });
    expect(edits(app)).toEqual([
      { input: "number" }, ...typing("1.500"), { read: "1.500" }, { change: "" },
      ...typing("1,50"), { read: "1,50" }, { read: "1,50" }, { read: "1,50" },
    ]);
  });

  test("a wizard drops an edit replaced on a previous page", async () => {
    const app = await open(HARNESS, harnessOptions(surfaceMessages("s", [
      { id: "root", component: "Wizard", submit: "save", children: ["amount", "note"] },
      { ...amount, default: { "@path": "/starting" } },
      { id: "note", component: "Field", field: "note", input: "text", label: "Note" },
    ]), {}, { numberEdit }));
    await app.type(box, "1,50");
    await app.press(root + ":next");
    await app.host.send("a2ui.message", {
      version: "1.0", updateDataModel: { surfaceId: "s", path: "/starting", value: "1.500" },
    });
    await app.press(root + ":next");
    expect(sentActions(app)[0]?.context).toEqual({ amount: "1.500" });
  });

  const edit = root + ":edit:amount";
  const save = root + ":save:amount";
  const value = root + ":value:amount";

  test("Detail checks retyped stored text before comparing and sends the correction", async () => {
    const app = await detail();
    await app.press(value);
    await app.press(save);
    expect(edits(app)).toEqual([]);
    await app.press(value);
    await app.clear(edit);
    await app.type(edit, "1.500");
    await app.press(save);
    expect(app.shows(edit + ":error")).toBe(true);
    expect(announced(app)).toEqual([prompt]);
    expect(sentActions(app)).toEqual([]);
    await app.clear(edit);
    await app.type(edit, "1,50");
    await app.press(save);
    expect(sentActions(app)[0]?.context).toEqual({ id: "a", amount: "1.50" });
    expect(edits(app)[0]).toEqual({ input: "decimal" });
  });

  test("Detail compares the checked value with the record", async () => {
    const app = await detail("1.50");
    await app.press(value);
    await app.clear(edit);
    await app.type(edit, "1,50");
    await app.press(save);
    expect(sentActions(app)).toEqual([]);
    expect(app.shows(edit)).toBe(false);
  });

  test("switching records discards the open number edit", async () => {
    const app = await detail();
    await app.press(value);
    await app.type(edit, "9");
    await app.host.send("a2ui.message", {
      version: "1.0", updateDataModel: { surfaceId: "s", path: "/item", value: { id: "b", amount: "1.500" } },
    });
    expect(app.shows(edit)).toBe(false);
    await app.press(value);
    expect(app.value(edit)).toBe("1.500");
    await app.press(save);
    expect(sentActions(app)).toEqual([]);
    expect(edits(app).length).toBe(2);
  });

  test("the same record read again keeps the number being typed", async () => {
    const app = await detail();
    await app.press(value);
    await app.clear(edit);
    await app.type(edit, "1,50");
    await app.host.send("a2ui.message", {
      version: "1.0", updateDataModel: { surfaceId: "s", path: "/item", value: { id: "a", amount: "3.00" } },
    });
    expect(app.value(edit)).toBe("1,50");
    await app.press(save);
    expect(sentActions(app)[0]?.context).toEqual({ id: "a", amount: "1.50" });
  });

  test("two boxes of one name each start an edit of their own kind", async () => {
    const app = await open(HARNESS, harnessOptions(surfaceMessages("s", [
      { id: "root", component: "Form", submit: "save", submitLabel: "Save", children: ["amount", "count"] },
      amount,
      { ...amount, id: "count", label: "Count", input: "number" },
    ]), {}, { numberEdit }));
    await app.type(box, "1.500");
    await app.clear("id:s:count");
    await app.type("id:s:count", "2");
    await app.press(submit);
    expect(edits(app).filter((edit) => "input" in (edit as object))).toEqual([
      { input: "money" }, { input: "number" },
    ]);
    expect(sentActions(app)[0]?.context).toEqual({ amount: "2" });
  });

  test("an outside write of the same text drops its edit and error", async () => {
    const app = await form({ draft: true });
    await app.type(box, "1.500");
    await app.press(submit);
    expect(app.shows(box + ":error")).toBe(true);
    await app.press(box + ":draft");
    await app.host.send("a2ui.answer", { text: "1.500" });
    expect(app.shows(box + ":error")).toBe(false);
    await app.press(submit);
    expect(sentActions(app)[1]?.context).toEqual({ amount: "1.500" });
    expect(edits(app)).toEqual([{ input: "money" }, ...typing("1.500"), { read: "1.500" }]);
  });

  test("a new bound default replaces an edit from outside", async () => {
    const app = await form({ default: { "@path": "/starting" } });
    await app.type(box, "1.500");
    await app.press(submit);
    expect(app.shows(box + ":error")).toBe(true);
    await app.host.send("a2ui.message", {
      version: "1.0", updateDataModel: { surfaceId: "s", path: "/starting", value: "1,50" },
    });
    expect(app.value(box)).toBe("1,50");
    expect(app.shows(box + ":error")).toBe(false);
    await app.press(submit);
    expect(sentActions(app)[0]?.context).toEqual({ amount: "1,50" });
  });

  test("hiding and showing a field removes the edit", async () => {
    const app = await form({ when: { "@path": "/show" } });
    const show = (value: boolean) => app.host.send("a2ui.message", {
      version: "1.0", updateDataModel: { surfaceId: "s", path: "/show", value },
    });
    await show(true);
    await app.type(box, "1.500");
    await app.press(submit);
    await show(false);
    await show(true);
    expect(app.value(box)).toBe("");
    expect(app.shows(box + ":error")).toBe(false);
    await app.press(submit);
    expect(sentActions(app)[0]?.context).toEqual({});
  });

  test("a scan feeds a number box without submitting", async () => {
    const app = await form({ scan: true }, { numberEdit, scan: true });
    await app.press(box + ":scan");
    await app.host.send("a2ui.scanAnswer", { value: "1,50" });
    expect(sentActions(app)).toEqual([]);
    await app.press(submit);
    expect(sentActions(app)[0]?.context).toEqual({ amount: "1.50" });
  });

  test("kurus keeps the typed text even with the option", async () => {
    const app = await form({ input: "kurus" });
    await app.type(box, "1.500");
    await app.press(submit);
    expect(edits(app)).toEqual([]);
    expect(sentActions(app)[0]?.context).toEqual({ amount: "1.500" });
  });

  test("without the option typed text is sent as before", async () => {
    const app = await form({}, {});
    await app.type(box, "1.500");
    await app.press(submit);
    expect(sentActions(app)[0]?.context).toEqual({ amount: "1.500" });
    expect(app.shows(box + ":error")).toBe(false);
    expect(announced(app)).toEqual([]);
  });
});
