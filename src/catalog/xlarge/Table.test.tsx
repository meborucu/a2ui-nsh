import { describe, expect, open, test } from "nsh/test";
import captured from "../../../tests/fixtures/xlarge/crm-deals.json";
import capturedJob from "../../../tests/fixtures/xlarge/imports.job-captured.json";
import {
  HARNESS,
  announced,
  harnessOptions,
  reportedErrors,
  sentActions,
  surfaceMessages,
} from "./test_support";

const COLUMNS = [
  { field: "title", label: "col.title", grow: true },
  { field: "state", label: "col.state", enumPrefix: "state." },
  { field: "amount", label: "col.amount", format: "money" },
  { field: "on", label: "col.on", format: "date" },
];

const WORDS = {
  "col.title": "Title",
  "col.state": "State",
  "col.amount": "Amount",
  "col.on": "On",
  "state.won": "Won",
  "list.title": "Deals list",
};

const ROWS = [
  { id: "r1", title: "First", state: "won", amount: "1200.5", on: "2026-01-02T10:00:00Z" },
  { id: "r2", title: "Second", state: "won", amount: "7", on: null },
];

const BOARD_WORDS = {
  ...WORDS,
  "crm.state.active": "Active",
  "crm.state.won": "Won",
  "crm.state.lost": "Lost",
  "list.board": "Board",
  "list.list": "Rows",
  "list.move": "Move to",
  "list.column_count": "{count} cards",
};

function capturedBoardMessages(): unknown[] {
  return captured.messages.map((message) => {
    const raw = message as unknown as {
      updateComponents?: { surfaceId: string; components: Record<string, unknown>[] };
    };
    if (raw.updateComponents === undefined) {
      return message;
    }
    return {
      ...raw,
      updateComponents: {
        ...raw.updateComponents,
        components: raw.updateComponents.components.map((node) => node["id"] === "table" ? {
          ...node,
          boardFirst: true,
          card: "title",
          group: "state",
          groupOptions: ["active", "won", "lost"],
          groupPrefix: "crm.state.",
          move: "crm.move_deal",
        } : node),
      },
    };
  });
}

describe("xlarge catalog Table", () => {
  test("draws headers and formatted rows bound by @path, and follows data updates", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        surfaceMessages(
          "s_tbl",
          [{ id: "root", component: "Table", title: "list.title", columns: COLUMNS, rows: { "@path": "/rows" } }],
          { rows: ROWS },
        ),
        WORDS,
      ),
    );
    expect(reportedErrors(app)).toEqual([]);
    expect(app.texts()).toEqual([
      "Deals list",
      "Title", "State", "Amount", "On",
      "First", "Won", "1,200.50", "2026-01-02",
      "Second", "Won", "7.00", "",
    ]);
    // Without rowAction a row is not a button.
    expect(app.shows("label:First")).toBe(false);
    expect(app.shows("id:s_tbl:root:search")).toBe(false);
    expect(app.shows("id:s_tbl:root:more")).toBe(false);

    await app.host.send("a2ui.message", {
      version: "1.0",
      updateDataModel: { surfaceId: "s_tbl", path: "/rows", value: [] },
    });
    expect(app.texts()).not.toContain("First");
    expect(app.shows("id:s_tbl:root:empty")).toBe(true);
  });

  test("a row that stays shows the new answer's values, with an id and without one", async () => {
    const rows = (title: string, amount: string): unknown[] => [
      { title, state: "won", amount, on: null },
      { id: "r2", title: `${title} two`, state: "won", amount, on: null },
    ];
    const app = await open(
      HARNESS,
      harnessOptions(
        surfaceMessages(
          "s_tbl_again",
          [{ id: "root", component: "Table", columns: COLUMNS, rows: { "@path": "/rows" } }],
          { rows: rows("Last year", "10") },
        ),
        WORDS,
      ),
    );
    expect(app.texts()).toContain("Last year two");
    await app.host.send("a2ui.message", {
      version: "1.0",
      updateDataModel: { surfaceId: "s_tbl_again", path: "/rows", value: rows("This year", "25") },
    });
    expect(app.texts()).toEqual([
      "Title", "State", "Amount", "On",
      "This year", "Won", "25.00", "",
      "This year two", "Won", "25.00", "",
    ]);
  });

  test("draws a column's range, unit, below line and tones", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        surfaceMessages(
          "s_tbl_props",
          [
            {
              id: "root",
              component: "Table",
              columns: [
                { field: "parameter", label: "col.parameter", below: "methodCode", grow: true },
                { field: "value", label: "col.value", format: "decimal", unitField: "unit" },
                { field: "minValue", label: "col.limits", format: "range", until: "maxValue", unitField: "unit" },
                {
                  field: "verdict",
                  label: "col.verdict",
                  enumPrefix: "verdict.",
                  tones: { in_spec: "success", out_of_spec: "danger" },
                },
              ],
              rows: { "@path": "/rows" },
            },
          ],
          {
            rows: [
              {
                id: "r1",
                parameter: "Conductivity",
                methodCode: "COND",
                value: "7.2",
                unit: "kg",
                minValue: "0",
                maxValue: "12.5",
                verdict: "out_of_spec",
              },
              { id: "r2", parameter: "", methodCode: "", value: null, unit: "kg", minValue: null, maxValue: null, verdict: null },
            ],
          },
        ),
        {
          "col.parameter": "Parameter",
          "col.value": "Value",
          "col.limits": "Limits",
          "col.verdict": "Verdict",
          "verdict.in_spec": "In spec",
          "verdict.out_of_spec": "Out of spec",
        },
      ),
    );
    expect(reportedErrors(app)).toEqual([]);
    expect(app.texts()).toEqual([
      "Parameter", "Value", "Limits", "Verdict",
      "Conductivity", "COND", "7.20 kg", "0.00 – 12.50 kg", "Out of spec",
      "", "", "", "",
    ]);
    expect(app.shows("id:s_tbl_props:root:below:id:r1:parameter")).toBe(true);
    expect(app.shows("id:s_tbl_props:root:below:id:r2:parameter")).toBe(false);
  });

  test("a list of codes under `enumPrefix` is translated entry by entry", async () => {
    // As xlarge's audit history sends it: `changed`, `format = "list"`, `enumPrefix = ""`.
    const app = await open(
      HARNESS,
      harnessOptions(
        surfaceMessages(
          "s_tbl_list",
          [
            {
              id: "root",
              component: "Table",
              columns: [{ enumPrefix: "", field: "changed", format: "list", grow: true, label: "audit.field.changed" }],
              rows: { "@path": "/history" },
            },
          ],
          { history: [{ id: "h1", changed: ["field.amount", "field.stage"] }, { id: "h2", changed: [] }] },
        ),
        { "audit.field.changed": "Changed", "field.amount": "Amount", "field.stage": "Stage" },
      ),
    );
    expect(reportedErrors(app)).toEqual([]);
    expect(app.texts()).toEqual(["Changed", "Amount, Stage", ""]);
  });

  test("a row press sends rowAction (or rowOpens) with the row id", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        surfaceMessages(
          "s_tbl_act",
          [{ id: "root", component: "Table", columns: COLUMNS, rows: { "@path": "/rows" }, rowOpens: "screen:deal" }],
          { rows: ROWS },
        ),
        WORDS,
      ),
    );
    await app.press("label:Second");
    await app.press("id:s_tbl_act:root:row:id:r1");
    expect(sentActions(app)).toEqual([
      { name: "screen:deal", sourceComponentId: "root", context: { id: "r2" } },
      { name: "screen:deal", sourceComponentId: "root", context: { id: "r1" } },
    ]);
  });

  test("a Table with `when` bound to an empty path draws nothing until the path is set", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        surfaceMessages(
          "s_tbl_when",
          [{
            id: "root",
            component: "Table",
            columns: COLUMNS,
            rows: { "@path": "/rows" },
            search: true,
            searchAction: "deals.list",
            when: { "@path": "/visible" },
          }],
          { rows: ROWS },
        ),
        WORDS,
      ),
    );
    expect(app.shows("id:s_tbl_when:root:container")).toBe(false);
    expect(app.shows("id:s_tbl_when:root")).toBe(false);
    expect(app.shows("id:s_tbl_when:root:search")).toBe(false);
    expect(app.texts()).toEqual([]);

    await app.host.send("a2ui.message", {
      version: "1.0",
      updateDataModel: { surfaceId: "s_tbl_when", path: "/visible", value: true },
    });
    expect(app.shows("id:s_tbl_when:root:container")).toBe(true);
    expect(app.shows("id:s_tbl_when:root")).toBe(true);
    expect(app.shows("id:s_tbl_when:root:search")).toBe(true);
    expect(app.texts()).toContain("First");
  });

  test("a Table whose `unless` path is set draws nothing until the path is cleared", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        surfaceMessages(
          "s_tbl_unless",
          [{
            id: "root",
            component: "Table",
            columns: COLUMNS,
            rows: { "@path": "/rows" },
            boardFirst: true,
            card: "title",
            group: "state",
            listAction: "deals.list",
            unless: { "@path": "/hidden" },
          }],
          { rows: ROWS, hidden: true },
        ),
        WORDS,
      ),
    );
    expect(app.shows("id:s_tbl_unless:root:container")).toBe(false);
    expect(app.shows("id:s_tbl_unless:root:board")).toBe(false);
    expect(app.shows("id:s_tbl_unless:root:more")).toBe(false);
    expect(app.texts()).toEqual([]);

    await app.host.send("a2ui.message", {
      version: "1.0",
      updateDataModel: { surfaceId: "s_tbl_unless", path: "/hidden", value: false },
    });
    expect(app.shows("id:s_tbl_unless:root:container")).toBe(true);
    expect(app.shows("id:s_tbl_unless:root:board")).toBe(true);
    expect(app.shows("id:s_tbl_unless:root:more")).toBe(true);
    expect(app.texts()).toContain("First");
  });

  test("searchText fills the search box and an immediate submit sends it with searchInput", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        surfaceMessages("s_tbl_search_text", [{
          id: "root",
          component: "Table",
          columns: COLUMNS,
          rows: { "@path": "/rows" },
          search: true,
          searchAction: "deals.list",
          searchInput: { limit: 20 },
          searchText: "acme",
        }]),
      ),
    );
    expect(app.value("id:s_tbl_search_text:root:search")).toBe("acme");
    await app.type("id:s_tbl_search_text:root:search", "\n");
    expect(sentActions(app)).toEqual([
      { name: "deals.list", sourceComponentId: "root", context: { limit: 20, query: "acme" } },
    ]);
  });

  test("typed search text replaces searchText and is sent", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        surfaceMessages("s_tbl_search_typed", [{
          id: "root",
          component: "Table",
          columns: COLUMNS,
          rows: { "@path": "/rows" },
          search: true,
          searchAction: "deals.list",
          searchInput: { limit: 20 },
          searchText: "acme",
        }]),
      ),
    );
    await app.clear("id:s_tbl_search_typed:root:search");
    await app.type("id:s_tbl_search_typed:root:search", "globex\n");
    expect(app.value("id:s_tbl_search_typed:root:search")).toBe("globex");
    expect(sentActions(app)).toEqual([
      { name: "deals.list", sourceComponentId: "root", context: { limit: 20, query: "globex" } },
    ]);
  });

  test("a new server searchText fills the box while the person has not typed", async () => {
    const table = {
      id: "root",
      component: "Table",
      columns: COLUMNS,
      rows: { "@path": "/rows" },
      search: true,
      searchAction: "deals.list",
      searchText: "acme",
    };
    const app = await open(
      HARNESS,
      harnessOptions(surfaceMessages("s_tbl_search_untouched", [table])),
    );
    expect(reportedErrors(app)).toEqual([]);
    expect(app.value("id:s_tbl_search_untouched:root:search")).toBe("acme");
    await app.host.send("a2ui.message", {
      version: "1.0",
      updateComponents: {
        surfaceId: "s_tbl_search_untouched",
        components: [{ ...table, searchText: "globex" }],
      },
    });
    expect(app.value("id:s_tbl_search_untouched:root:search")).toBe("globex");
  });

  test("a new server searchText does not overwrite text the person typed", async () => {
    const table = {
      id: "root",
      component: "Table",
      columns: COLUMNS,
      rows: { "@path": "/rows" },
      search: true,
      searchAction: "deals.list",
      searchText: "acme",
    };
    const app = await open(
      HARNESS,
      harnessOptions(surfaceMessages("s_tbl_search_edited", [table])),
    );
    await app.clear("id:s_tbl_search_edited:root:search");
    await app.type("id:s_tbl_search_edited:root:search", "typed");
    await app.host.send("a2ui.message", {
      version: "1.0",
      updateComponents: {
        surfaceId: "s_tbl_search_edited",
        components: [{ ...table, searchText: "server" }],
      },
    });
    expect(app.value("id:s_tbl_search_edited:root:search")).toBe("typed");
  });

  test("search sends searchAction with searchInput and the trimmed query; an empty query is left out", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        surfaceMessages("s_tbl_search", [
          {
            id: "root",
            component: "Table",
            columns: COLUMNS,
            rows: { "@path": "/rows" },
            search: true,
            searchAction: "deals.list",
            searchInput: { limit: 20 },
          },
        ]),
      ),
    );
    await app.type("id:s_tbl_search:root:search", "  acme  \n");
    await app.clear("id:s_tbl_search:root:search");
    await app.type("id:s_tbl_search:root:search", "\n");
    expect(sentActions(app)).toEqual([
      { name: "deals.list", sourceComponentId: "root", context: { limit: 20, query: "acme" } },
      { name: "deals.list", sourceComponentId: "root", context: { limit: 20 } },
    ]);
  });

  test("the captured table asks for pages, appends answer rows, announces them and hides More at the end", async () => {
    const app = await open(HARNESS, harnessOptions([...captured.messages], WORDS));
    await app.host.send("a2ui.message", {
      version: "1.0",
      updateDataModel: {
        surfaceId: "crm.deals",
        path: "/deals",
        value: [{ id: "d1", title: "First page" }],
      },
    });
    expect(app.shows("id:crm.deals:table:more")).toBe(true);

    await app.press("label:More");
    expect(sentActions(app)).toEqual([
      { name: "crm.deals", sourceComponentId: "table", context: { limit: 50 } },
    ]);
    await app.host.send("a2ui.answer", {
      rows: [{ id: "d2", title: "Second page" }],
      nextCursor: "cursor-2",
    });
    expect(app.texts()).toContain("First page");
    expect(app.texts()).toContain("Second page");
    expect(announced(app)).toEqual(["1 rows added"]);
    expect(reportedErrors(app)).toEqual([]);

    await app.press("id:crm.deals:table:more");
    expect(sentActions(app)[1]).toEqual({
      name: "crm.deals",
      sourceComponentId: "table",
      context: { limit: 50, cursor: "cursor-2" },
    });
    await app.host.send("a2ui.answer", { rows: [{ id: "d3", title: "Last page" }] });
    expect(app.texts()).toContain("Last page");
    expect(app.shows("id:crm.deals:table:more")).toBe(false);
    expect(announced(app)).toEqual(["1 rows added", "1 rows added"]);
  });

  test("a new search drops appended pages and restarts the captured table without a cursor", async () => {
    const app = await open(HARNESS, harnessOptions([...captured.messages], WORDS));
    await app.press("id:crm.deals:table:more");
    await app.host.send("a2ui.answer", {
      rows: [{ id: "d2", title: "Second page" }],
      nextCursor: "cursor-2",
    });
    expect(app.texts()).toContain("Second page");

    await app.type("id:crm.deals:table:search", "acme\n");
    expect(app.texts()).not.toContain("Second page");
    expect(app.shows("id:crm.deals:table:more")).toBe(true);
    await app.press("id:crm.deals:table:more");
    expect(sentActions(app).map((action) => action.context)).toEqual([
      { limit: 50 },
      { limit: 50, query: "acme" },
      { limit: 50 },
    ]);
  });

  test("the captured crm.deals board opens first with translated column labels and counts", async () => {
    const app = await open(HARNESS, harnessOptions(capturedBoardMessages(), BOARD_WORDS));
    expect(app.shows("id:crm.deals:table:board")).toBe(true);
    expect(app.shows("id:crm.deals:table")).toBe(false);

    await app.host.send("a2ui.message", {
      version: "1.0",
      updateDataModel: {
        surfaceId: "crm.deals",
        path: "/deals",
        value: [
          { id: "d1", title: "Forklift fleet", state: "active", version: 2 },
          { id: "d2", title: "Warehouse", state: "active", version: 5 },
          { id: "d3", title: "Delivery", state: "won", version: 1 },
        ],
      },
    });
    expect(app.texts()).toContain("Forklift fleet");
    expect(app.accessibility("id:crm.deals:table:board:column:active")?.name).toBe("Active: 2 cards");
    expect(app.accessibility("id:crm.deals:table:board:column:won")?.name).toBe("Won: 1 cards");
    expect(app.accessibility("id:crm.deals:table:board:column:lost")?.name).toBe("Lost: 0 cards");
    expect(reportedErrors(app)).toEqual([]);
  });

  test("a captured grouped list without boardFirst opens as rows and its named toggle shows the board", async () => {
    const app = await open(HARNESS, harnessOptions([...capturedJob.messages], {
      "list.board": "Board",
      "list.list": "Rows",
      "list.column_count": "{count} cards",
    }));
    expect(app.shows("id:imports.job:table")).toBe(true);
    expect(app.shows("id:imports.job:table:board")).toBe(false);
    expect(app.accessibility("id:imports.job:table:toggle")?.name).toBe("Board");

    await app.press("id:imports.job:table:toggle");
    expect(app.shows("id:imports.job:table")).toBe(false);
    expect(app.shows("id:imports.job:table:board")).toBe(true);
    expect(app.accessibility("id:imports.job:table:toggle")?.name).toBe("Rows");
    expect(reportedErrors(app)).toEqual([]);
  });

  test("moving a card entirely from the keyboard sends move and then follows the current screen", async () => {
    const app = await open(HARNESS, {
      ...harnessOptions(surfaceMessages(
        "s_board_move",
        [{
          id: "root",
          component: "Table",
          columns: COLUMNS,
          rows: { "@path": "/rows" },
          boardFirst: true,
          card: "title",
          group: "state",
          groupOptions: ["active", "won"],
          move: "deals.move",
          moveField: "stage",
        }],
        { rows: [{ id: "r1", title: "First", state: "active", version: 3 }] },
      ), BOARD_WORDS),
      platform: "macos",
    });
    expect(app.shows("id:s_board_move:root:card:id:r1:move:menu")).toBe(true);
    await app.keyboard.press("tab");
    await app.keyboard.press("tab");
    await app.keyboard.press("enter");

    expect(sentActions(app)).toEqual([
      { name: "deals.move", sourceComponentId: "root", context: { id: "r1", version: 3, stage: "won" } },
      { name: "screen:s_board_move", sourceComponentId: "root", context: {} },
    ]);
    expect(reportedErrors(app)).toEqual([]);
  });

  test("pressing a captured board card sends rowAction with only its id", async () => {
    const app = await open(HARNESS, harnessOptions(capturedBoardMessages(), BOARD_WORDS));
    await app.host.send("a2ui.message", {
      version: "1.0",
      updateDataModel: {
        surfaceId: "crm.deals",
        path: "/deals",
        value: [{ id: "d1", title: "Forklift fleet", state: "active", version: 2 }],
      },
    });
    await app.press("id:crm.deals:table:card:id:d1");
    expect(sentActions(app)).toEqual([
      { name: "screen:crm.deal", sourceComponentId: "table", context: { id: "d1" } },
    ]);
  });
});

test("a long table cell takes one line at 320 points even with large text", async () => {
  const email = "accounts-payable.department@cobaltharbor.example";
  for (const fontScale of [1, 2]) {
    const app = await open(HARNESS, {
      width: 320,
      fontScale,
      ...harnessOptions(surfaceMessages("list", [
        { id: "root", component: "Table", rows: { "@path": "/rows" }, rowAction: "open",
          columns: [{ field: "email", label: "Email", grow: true }] },
      ], { rows: [{ id: "a", email }, { id: "b", email: "short" }] })),
    });
    const cell = "id:list:root:cell:id:";
    expect(app.layout(cell + "a:email")!.height).toBe(app.layout(cell + "b:email")!.height);
    expect(app.layout(cell + "a:email")!.clipped).toBe(false);
    expect(app.accessibility("id:list:root:row:id:a")?.name).toBe(email);
  }
});
