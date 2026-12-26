import { describe, expect, open, test } from "nsh/test";
import { BASIC_CATALOG_V1_ID } from "../../core/catalog";

const HARNESS = "../../renderer/test_harness.tsx";

// `/u` holds a string, so a control bound to `/u/v` cannot write: the data model
// refuses to replace a primitive (conformance `rejects_write_through_primitive`).
function start(component: Record<string, unknown>) {
  return open(HARNESS, {
    platform: "macos",
    host: {
      params: {
        messages: [
          {
            version: "1.0",
            createSurface: {
              surfaceId: "s",
              catalogId: BASIC_CATALOG_V1_ID,
              dataModel: { u: "" },
              components: [
                { id: "root", component: "Column", children: ["c", "after"] },
                { id: "c", label: "Control", value: { "@path": "/u/v" }, ...component },
                { id: "after", component: "Text", text: "Still here" },
              ],
            },
          },
        ],
      },
      handlers: { "a2ui.data": null, "a2ui.error": null },
    },
  });
}

type App = Awaited<ReturnType<typeof start>>;

const CASES: readonly {
  readonly component: Record<string, unknown>;
  readonly edit: (app: App) => Promise<void>;
  readonly written: unknown;
}[] = [
  {
    component: { component: "TextField" },
    edit: async (app) => {
      await app.type("id:s:c", "xy");
    },
    written: "xy",
  },
  {
    component: { component: "CheckBox" },
    edit: async (app) => {
      await app.press("id:s:c");
    },
    written: true,
  },
  {
    component: {
      component: "ChoicePicker",
      variant: "mutuallyExclusive",
      options: [
        { label: "Red", value: "red" },
        { label: "Blue", value: "blue" },
      ],
    },
    edit: async (app) => {
      await app.press("id:s:c:option:blue");
    },
    written: ["blue"],
  },
  {
    component: { component: "Slider", min: 0, max: 100, steps: 4 },
    edit: async (app) => {
      await app.keyboard.press("tab");
      await app.keyboard.press("end");
    },
    written: 100,
  },
  {
    component: { component: "DateTimeInput", enableTime: true },
    edit: async (app) => {
      await app.press("id:s:c:time:hour");
      await app.keyboard.press("up");
    },
    // The first "up" was refused but the field shows it, so this is the second.
    written: "02:00",
  },
];

function posted(app: App, name: string): unknown[] {
  return app.host
    .posts()
    .filter((p) => p.name === name)
    .map((p) => p.data);
}

describe("a control whose write the data model refuses", () => {
  for (const c of CASES) {
    const type = String(c.component["component"]);
    test(`${type} stays mounted, reports the error once and writes when the data allows it`, async () => {
      const app = await start(c.component);
      await c.edit(app);

      expect(app.shows("id:s:c")).toBe(true);
      expect(app.texts()).not.toContain(`Unable to render ${type}`);
      expect(app.shows("text:Still here")).toBe(true);
      expect(posted(app, "a2ui.error")).toEqual([
        {
          version: "1.0",
          error: {
            code: "DATA_ERROR",
            surfaceId: "s",
            message:
              'Cannot set path "/u/v": cannot traverse through primitive at segment "v"',
          },
        },
      ]);

      await app.host.send("a2ui.readData", { surfaceId: "s", path: "/u" });
      expect(posted(app, "a2ui.data").pop()).toEqual({
        surfaceId: "s",
        path: "/u",
        value: "",
      });

      // The agent repairs the data: the same control writes again.
      await app.host.send("a2ui.message", {
        version: "1.0",
        updateDataModel: { surfaceId: "s", path: "/u", value: {} },
      });
      if (type === "TextField") {
        await app.clear("id:s:c");
      }
      await c.edit(app);
      await app.host.send("a2ui.readData", { surfaceId: "s", path: "/u/v" });
      expect(posted(app, "a2ui.data").pop()).toEqual({
        surfaceId: "s",
        path: "/u/v",
        value: c.written,
      });
      expect(posted(app, "a2ui.error")).toHaveLength(1);
    });
  }
});
