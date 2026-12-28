import { describe, expect, open, test } from "nsh/test";
import { BASIC_CATALOG_V1_ID } from "../../core/catalog";

const HARNESS = "../../renderer/test_harness.tsx";

function openModalWith(
  trigger: Record<string, unknown>,
  extra: readonly Record<string, unknown>[] = [],
  dataModel: Record<string, unknown> = {},
) {
  return open(HARNESS, {
    platform: "macos",
    host: {
      handlers: { "a2ui.data": null },
      params: {
        messages: [
          {
            version: "1.0",
            createSurface: {
              surfaceId: "s",
              catalogId: BASIC_CATALOG_V1_ID,
              dataModel,
              components: [
                {
                  id: "root",
                  component: "Modal",
                  trigger: "trig",
                  content: "body",
                },
                { id: "trig", ...trigger },
                { id: "body", component: "Text", text: "Dialog body" },
                ...extra,
              ],
            },
          },
        ],
      },
    },
  });
}

const OPTIONS = [
  { label: "Small", value: "s" },
  { label: "Large", value: "l" },
];


type App = Awaited<ReturnType<typeof openModalWith>>;

async function read(app: App, path: string): Promise<unknown> {
  await app.host.send("a2ui.readData", { surfaceId: "s", path });
  const answers = app.host.posts().filter((p) => p.name === "a2ui.data");
  return (answers[answers.length - 1]?.data as { value?: unknown }).value;
}

describe("Modal opened by a control in its trigger", () => {
  test("a CheckBox takes the new value and opens the modal, by press and by keyboard", async () => {
    const app = await openModalWith(
      { component: "CheckBox", label: "Agree", value: { "@path": "/ok" } },
      [],
      { ok: false },
    );
    await app.press("role:checkbox");
    await app.waitFor("text:Dialog body");
    expect(await read(app, "/ok")).toBe(true);
    await app.keyboard.press("escape");
    expect(app.shows("text:Dialog body")).toBe(false);

    // The focus is back on the trigger; the next stop is the checkbox itself.
    await app.keyboard.press("tab");
    await app.keyboard.press("space");
    await app.waitFor("text:Dialog body");
    expect(await read(app, "/ok")).toBe(false);
  });

  test("a CheckBox whose check fails after the press does not open the modal", async () => {
    const app = await openModalWith(
      {
        component: "CheckBox",
        label: "Agree",
        value: { "@path": "/ok" },
        "@checks": [
          { condition: { "@path": "/ok" }, message: "Agree to go on" },
        ],
      },
      [],
      { ok: true },
    );
    await app.press("role:checkbox");
    await app.waitFor("text:Agree to go on");
    expect(await read(app, "/ok")).toBe(false);
    expect(app.shows("text:Dialog body")).toBe(false);

    await app.press("role:checkbox");
    await app.waitFor("text:Dialog body");
    expect(await read(app, "/ok")).toBe(true);
  });

  test("a control inside a Row trigger does not open the modal while its own check fails", async () => {
    for (const [control, press, wrong, right] of [
      [
        {
          component: "CheckBox",
          label: "Agree",
          "@checks": [{ condition: { "@path": "/v" }, message: "Not this" }],
        },
        ["role:checkbox", "role:checkbox"],
        false,
        true,
      ],
      [
        {
          component: "ChoicePicker",
          label: "Size",
          variant: "multipleSelection",
          options: OPTIONS,
          "@checks": [
            {
              condition: {
                "@call": "length",
                args: { value: { "@path": "/v" }, max: 1 },
              },
              message: "Not this",
            },
          ],
        },
        ["label:Large", "label:Small"],
        ["s", "l"],
        ["l"],
      ],
    ] as const) {
      const app = await openModalWith(
        { component: "Row", children: ["ctl"] },
        [{ id: "ctl", ...control, value: { "@path": "/v" } }],
        { v: control.component === "CheckBox" ? true : ["s"] },
      );
      await app.press(press[0]);
      await app.waitFor("text:Not this");
      expect(await read(app, "/v")).toEqual(wrong);
      expect(app.shows("text:Dialog body")).toBe(false);

      await app.press(press[1]);
      await app.waitFor("text:Dialog body");
      expect(await read(app, "/v")).toEqual(right);
    }
  });

  for (const [variant, displayStyle, chosen] of [
    ["mutuallyExclusive", "checkbox", ["l"]],
    ["mutuallyExclusive", "chips", ["l"]],
    ["multipleSelection", "checkbox", ["s", "l"]],
    ["multipleSelection", "chips", ["s", "l"]],
  ] as const) {
    test(`a ChoicePicker (${variant}, ${displayStyle}) takes the choice and opens the modal`, async () => {
      const app = await openModalWith(
        {
          component: "ChoicePicker",
          label: "Size",
          variant,
          displayStyle,
          options: OPTIONS,
          value: { "@path": "/size" },
        },
        [],
        { size: ["s"] },
      );
      await app.press("label:Large");
      await app.waitFor("text:Dialog body");
      expect(await read(app, "/size")).toEqual(chosen);

      // The focus is back on the trigger: the key opens it, the choice stays.
      await app.keyboard.press("escape");
      expect(app.shows("text:Dialog body")).toBe(false);
      await app.keyboard.press("space");
      await app.waitFor("text:Dialog body");
      expect(await read(app, "/size")).toEqual(chosen);
    });
  }

  test("Tabs switch the panel and open the modal", async () => {
    const app = await openModalWith(
      {
        component: "Tabs",
        tabs: [
          { title: "One", child: "p1" },
          { title: "Two", child: "p2" },
        ],
      },
      [
        { id: "p1", component: "Text", text: "Panel one" },
        { id: "p2", component: "Text", text: "Panel two" },
      ],
    );
    await app.press("text:Two");
    await app.waitFor("text:Dialog body");
    expect(app.shows("text:Panel two")).toBe(true);
    await app.keyboard.press("escape");
    expect(app.shows("text:Dialog body")).toBe(false);
    await app.keyboard.press("space");
    await app.waitFor("text:Dialog body");
  });
});
