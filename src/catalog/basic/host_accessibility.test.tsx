/**
 * Where the A2UI `@accessibility` fields and the `@checks` feedback of a
 * component that wraps an `nsh/base` host land in the accessibility tree: on
 * the control a screen reader stops at, not on the role-less box around it,
 * which is not in the tree.
 */

import { describe, expect, open, test, type AccessibilityNode } from "nsh/test";
import { BASIC_CATALOG_V1_ID } from "../../core/catalog";

const HARNESS = "../../renderer/test_harness.tsx";
const MESSAGE = "Needs a manager.";

const OPTIONS = [
  { label: "Card", value: "card" },
  { label: "Cash", value: "cash" },
];

/** Opens one component (id `c`) with `@accessibility` and a check that fails while `/ok` is false. */
async function openComponent(
  component: Record<string, unknown>,
  options: {
    accessibility?: Record<string, unknown>;
    ok?: boolean;
    checks?: boolean;
  } = {},
) {
  return await open(HARNESS, {
    platform: "macos",
    host: {
      params: {
        messages: [
          {
            version: "1.0",
            createSurface: {
              surfaceId: "s",
              catalogId: BASIC_CATALOG_V1_ID,
              dataModel: { ok: options.ok ?? true },
              components: [
                {
                  id: "root",
                  component: "Column",
                  children: ["c"],
                  "@accessibility": { label: "Screen" },
                },
                {
                  id: "c",
                  ...component,
                  "@accessibility": {
                    label: "Name",
                    description: "Extra help",
                    ...options.accessibility,
                  },
                  ...(options.checks === false
                    ? {}
                    : {
                        "@checks": [
                          { condition: { "@path": "/ok" }, message: MESSAGE },
                        ],
                      }),
                },
                { id: "child", component: "Text", text: "Child" },
              ],
            },
          },
        ],
      },
    },
  });
}

type App = Awaited<ReturnType<typeof openComponent>>;

/** Every node a screen reader finds on the surface, in tree order. */
function nodes(app: App): AccessibilityNode[] {
  const out: AccessibilityNode[] = [];
  const walk = (node: AccessibilityNode): void => {
    for (const child of node.children) {
      out.push(child);
      walk(child);
    }
  };
  const root = app.accessibility("id:s:root");
  if (root) {
    walk(root);
  }
  return out;
}

function named(app: App, name: string): AccessibilityNode | undefined {
  return nodes(app).find((node) => node.label === name);
}

const BUTTON = {
  component: "Button",
  child: "child",
  action: { event: { name: "go" } },
};
const CHECK_BOX = { component: "CheckBox", label: "Agree", value: true };
const SLIDER = { component: "Slider", label: "Discount", max: 10, value: 3 };
const DATE = {
  component: "DateTimeInput",
  label: "Due",
  enableDate: true,
  value: "2026-01-02",
};
const TIME = {
  component: "DateTimeInput",
  label: "Due",
  enableTime: true,
  value: "10:20",
};
const DATE_TIME = {
  component: "DateTimeInput",
  label: "Due",
  enableDate: true,
  enableTime: true,
  value: "2026-01-02T10:20",
};
const RADIOS = {
  component: "ChoicePicker",
  label: "Pay",
  variant: "mutuallyExclusive",
  options: OPTIONS,
  value: ["card"],
};
const CHECKS = { ...RADIOS, variant: "multipleSelection" };
const CHIPS = { ...RADIOS, displayStyle: "chips" };

describe("host accessibility", () => {
  const described: readonly [string, Record<string, unknown>, string][] = [
    ["Button", BUTTON, "button"],
    ["CheckBox", CHECK_BOX, "checkbox"],
    ["DateTimeInput (date and time)", DATE_TIME, "group"],
    ["ChoicePicker (radios)", RADIOS, "radiogroup"],
    ["ChoicePicker (checkboxes)", CHECKS, "group"],
    ["ChoicePicker (chips)", CHIPS, "group"],
  ];
  for (const [name, component, role] of described) {
    test(`${name}: the description is on the control`, async () => {
      const app = await openComponent(component);
      expect(named(app, "Name")).toMatchObject({
        role,
        description: "Extra help",
      });
      expect(
        nodes(app).filter((node) => node.description === "Extra help"),
      ).toHaveLength(1);
    });
  }

  // An `alert` box is in the tree, so it reads the description while no group is drawn.
  const describedNodes = (app: App): (string | null)[][] =>
    nodes(app)
      .filter((node) => node.description === "Extra help")
      .map((node) => [node.role ?? null, node.label ?? null]);

  for (const [name, component, role] of [
    ["radios", RADIOS, "radiogroup"],
    ["checkboxes", CHECKS, "group"],
    ["chips", CHIPS, "group"],
  ] as const) {
    test(`ChoicePicker (${name}): an assertive one without visible options keeps its description, read once`, async () => {
      const app = await openComponent(
        { ...component, filterable: true },
        { accessibility: { live: "assertive" } },
      );
      expect(describedNodes(app)).toEqual([[role, "Name"]]);
      await app.type("id:s:c:filter", "zzz");
      expect(app.shows("id:s:c:empty")).toBe(true);
      expect(describedNodes(app)).toEqual([["alert", null]]);
      await app.clear("id:s:c:filter");
      expect(describedNodes(app)).toEqual([[role, "Name"]]);
    });
  }

  test("ChoicePicker: an assertive one with no options keeps its description", async () => {
    const app = await openComponent(
      { ...RADIOS, options: [] },
      { accessibility: { live: "assertive" } },
    );
    expect(describedNodes(app)).toEqual([["alert", null]]);
  });

  test("Tabs: the description is on the tab list", async () => {
    const app = await openComponent(
      { component: "Tabs", tabs: [{ title: "One", child: "child" }] },
      { checks: false },
    );
    expect(named(app, "Name")).toMatchObject({
      role: "tablist",
      description: "Extra help",
    });
  });

  // Label of each node that reads the failed check as its description.
  const checked: readonly [string, Record<string, unknown>, string[]][] = [
    ["CheckBox", CHECK_BOX, ["Name"]],
    ["Slider", SLIDER, ["Name"]],
    ["DateTimeInput (date)", DATE, ["Name"]],
    ["DateTimeInput (time)", TIME, ["Name"]],
    ["DateTimeInput (date and time)", DATE_TIME, ["Name", "Name time"]],
    ["ChoicePicker (radios)", RADIOS, ["Card", "Cash"]],
    ["ChoicePicker (checkboxes)", CHECKS, ["Name"]],
    ["ChoicePicker (chips)", CHIPS, ["Name"]],
  ];
  for (const [name, component, labels] of checked) {
    test(`${name}: a failed check describes the control and stays readable`, async () => {
      const app = await openComponent(component, { ok: false });
      expect(
        nodes(app)
          .filter((node) => node.description === MESSAGE)
          .map((node) => node.label),
      ).toEqual(labels);
      const alerts = nodes(app).filter((node) => node.role === "alert");
      expect(alerts.map((node) => node.name)).toEqual([MESSAGE]);
    });
  }

  test("CheckBox: the description is back once the check passes", async () => {
    const app = await openComponent(
      { ...CHECK_BOX, value: { "@path": "/ok" } },
      { ok: false },
    );
    expect(named(app, "Name")?.description).toBe(MESSAGE);
    await app.press("id:s:c");
    expect(named(app, "Name")?.description).toBe("Extra help");
    await app.press("id:s:c");
    expect(named(app, "Name")?.description).toBe(MESSAGE);
  });

  test("Button: a failed check stays readable beside the description", async () => {
    const app = await openComponent(BUTTON, { ok: false });
    expect(named(app, "Name")).toMatchObject({
      role: "button",
      disabled: true,
      description: "Extra help",
    });
    const alerts = nodes(app).filter((node) => node.role === "alert");
    expect(alerts.map((node) => node.name)).toEqual([MESSAGE]);
  });

  // The box around the control is the `alert`; the control stays what it is.
  for (const [name, component, control] of [
    ["Button", BUTTON, { role: "button" }],
    ["CheckBox", CHECK_BOX, { role: "checkbox", checked: "true" }],
    [
      "CheckBox (unchecked)",
      { ...CHECK_BOX, value: false },
      { role: "checkbox", checked: "false" },
    ],
  ] as const) {
    test(`${name}: an assertive live region keeps the control's role`, async () => {
      const app = await openComponent(component, {
        accessibility: { live: "assertive" },
      });
      expect(nodes(app).filter((node) => node.label === "Name")).toHaveLength(1);
      expect(named(app, "Name")).toMatchObject({
        ...control,
        description: "Extra help",
      });
      const alerts = nodes(app).filter((node) => node.role === "alert");
      expect(alerts).toHaveLength(1);
      expect(alerts[0]?.description ?? null).toBeNull();
      expect(alerts[0]?.children.map((node) => node.label)).toEqual(["Name"]);
    });
  }

  const all: readonly [string, Record<string, unknown>][] = [
    ["Button", BUTTON],
    ["CheckBox", CHECK_BOX],
    ["Slider", SLIDER],
    ["DateTimeInput", DATE_TIME],
    ["ChoicePicker (radios)", RADIOS],
    ["ChoicePicker (checkboxes)", CHECKS],
    ["ChoicePicker (chips)", CHIPS],
  ];
  for (const [name, component] of all) {
    test(`${name}: hidden hides the control and its feedback`, async () => {
      const app = await openComponent(component, {
        ok: false,
        accessibility: { hidden: true },
      });
      expect(app.shows(`text:${MESSAGE}`)).toBe(true);
      expect(nodes(app)).toEqual([]);
    });
  }
});
