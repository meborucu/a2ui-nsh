import { describe, expect, open, test } from "nsh/test";
import consentFlag from "../../../tests/fixtures/xlarge-consent-flag-synthetic.json";
import draftField from "../../../tests/fixtures/xlarge/field-draft-synthetic.json";
import picker from "../../../tests/fixtures/xlarge-picker-synthetic.json";
import {
  HARNESS,
  announced,
  harnessOptions,
  reportedErrors,
  refusedActions,
  sentActions,
  surfaceMessages,
} from "./test_support";

const WORDS = {
  "f.name": "Name",
  "f.amount": "Amount",
  "f.due": "Due",
  "f.state": "State",
  "f.owner": "Owner",
  "f.bilingual": "Bilingual",
  "f.members": "Members",
  "f.note": "Note",
  "f.at": "At",
  "f.eight": "Eight",
  "f.nine": "Nine",
  "f.many": "Many",
  "f.pick": "Pick",
  "f.coded": "Coded",
  "f.contact": "Contact",
  "f.code": "Code",
  "f.named": "Deal for {name}",
  "ex.name": "e.g. Forklift fleet",
  "ex.code": "e.g. 123456",
  "st.open": "Open",
  "st.closed": "Closed",
  "consent.accept": "I accept the privacy notice and the terms.",
  "consent.privacy": "privacy notice",
  "consent.terms": "terms",
  "consent.repeat": "Read the terms and the terms.",
  "consent.help": "help",
};

const DRAFT_WORDS = {
  "complaints.field.complaint": "Complaint",
  "action.save": "Save",
  "agents.action.draft": "Draft with the assistant",
  "agents.drafting": "Drafting…",
  "agents.draft_needs_words": "Add a few words first",
  "agents.drafted": "Drafted",
  "agents.draft_refused": "Could not draft ({reason})",
};

function fieldForm(surfaceId: string, fields: Record<string, unknown>[], data: Record<string, unknown> = {}) {
  return surfaceMessages(
    surfaceId,
    [
      { id: "root", component: "Form", submit: "save", submitLabel: "Save", children: fields.map((f) => f["id"]) },
      ...fields,
    ],
    data,
  );
}

function suggestForm(surfaceId: string) {
  return fieldForm(surfaceId, [
    {
      id: "contact",
      component: "Field",
      field: "contact",
      input: "text",
      label: "f.contact",
      suggest: "crm.suggest_contact",
    },
  ]);
}

const MANUAL = { manualTimers: true };

describe("xlarge catalog Field", () => {
  test("labelParams fills the translated label", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm("s_fld_label_params", [
          {
            id: "name",
            component: "Field",
            field: "name",
            input: "text",
            label: "f.named",
            labelParams: { name: "Forklift fleet" },
          },
        ]),
        WORDS,
      ),
    );
    expect(app.texts()).toContain("Deal for Forklift fleet");
    expect(app.accessibility("id:s_fld_label_params:name")?.name).toBe("Deal for Forklift fleet");
  });

  test("labelParams reads bound values and follows data updates", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm(
          "s_fld_label_bound",
          [
            {
              id: "name",
              component: "Field",
              field: "name",
              input: "text",
              label: "f.named",
              labelParams: { name: { "@path": "/dealName" } },
            },
          ],
          { dealName: "Forklift fleet" },
        ),
        WORDS,
      ),
    );
    expect(app.texts()).toContain("Deal for Forklift fleet");
    await app.host.send("a2ui.message", {
      version: "1.0",
      updateDataModel: {
        surfaceId: "s_fld_label_bound",
        path: "/dealName",
        value: "Warehouse fleet",
      },
    });
    expect(app.texts()).toContain("Deal for Warehouse fleet");
  });

  test("a missing labelParam leaves its placeholder as Button does", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm("s_fld_label_missing", [
          {
            id: "name",
            component: "Field",
            field: "name",
            input: "text",
            label: "f.named",
            labelParams: {},
          },
        ]),
        WORDS,
      ),
    );
    expect(app.texts()).toContain("Deal for {name}");
  });

  test("text, number (money), note and datetime inputs type into the form's draft", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm("s_fld", [
          { id: "name", component: "Field", field: "name", input: "text", label: "f.name", example: "ex.name" },
          { id: "amount", component: "Field", field: "amount", input: "money", label: "f.amount" },
          { id: "note", component: "Field", field: "note", input: "note", label: "f.note" },
          { id: "at", component: "Field", field: "at", input: "datetime", label: "f.at" },
        ]),
        WORDS,
      ),
    );
    expect(reportedErrors(app)).toEqual([]);
    expect(app.texts()).toEqual(["Name", "Amount", "Note", "At", "Save"]);
    expect(app.shows("label:Name")).toBe(true);

    await app.type("text:e.g. Forklift fleet", "Fleet");
    await app.type("id:s_fld:amount", "1250.75");
    await app.type("id:s_fld:note", "line one");
    await app.type("text:YYYY-MM-DDTHH:MM", "2026-12-01T09:30");
    expect(app.value("id:s_fld:name")).toBe("Fleet");
    expect(app.value("id:s_fld:amount")).toBe("1250.75");

    await app.press("id:s_fld:root:submit");
    expect(sentActions(app)).toEqual([
      {
        name: "save",
        sourceComponentId: "root",
        // An amount goes out as the string typed, never a float.
        context: { name: "Fleet", amount: "1250.75", note: "line one", at: "2026-12-01T09:30" },
      },
    ]);
  });

  test("choice translates options through optionPrefix and starts at its default", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm("s_fld_choice", [
          {
            id: "state",
            component: "Field",
            field: "state",
            input: "choice",
            label: "f.state",
            options: ["open", "closed"],
            optionPrefix: "st.",
            default: "open",
          },
        ]),
        WORDS,
      ),
    );
    expect(app.texts()).toContain("Open");
    await app.press("id:s_fld_choice:state:trigger");
    await app.press("text:Closed");
    await app.press("id:s_fld_choice:root:submit");
    expect(sentActions(app)).toEqual([
      { name: "save", sourceComponentId: "root", context: { state: "closed" } },
    ]);
  });

  test("choice optionsAt reads options from its data-model path", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm(
          "s_fld_options_at",
          [
            {
              id: "state",
              component: "Field",
              field: "state",
              input: "choice",
              label: "f.state",
              optionsAt: { "@path": "/states" },
              optionPrefix: "st.",
            },
          ],
          { states: ["open", "closed"] },
        ),
        WORDS,
      ),
    );
    await app.press("id:s_fld_options_at:state:trigger");
    expect(app.texts()).toContain("Open");
    expect(app.texts()).toContain("Closed");
    await app.press("text:Closed");
    await app.press("id:s_fld_options_at:root:submit");
    expect(sentActions(app)).toEqual([
      { name: "save", sourceComponentId: "root", context: { state: "closed" } },
    ]);
  });

  test("an empty or missing optionsAt path gives no options and no crash", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm(
          "s_fld_options_empty",
          [
            {
              id: "empty",
              component: "Field",
              field: "empty",
              input: "choice",
              label: "f.state",
              optionsAt: { "@path": "/empty" },
            },
            {
              id: "missing",
              component: "Field",
              field: "missing",
              input: "choice",
              label: "f.owner",
              optionsAt: { "@path": "/missing" },
            },
          ],
          { empty: [] },
        ),
        WORDS,
      ),
    );
    expect(reportedErrors(app)).toEqual([]);
    // nsh 0.10 opens an empty listbox that covers the other triggers until Escape closes it.
    await app.press("id:s_fld_options_empty:empty:trigger");
    expect(app.texts()).not.toContain("Open");
    await app.keyboard.press("Escape");
    await app.press("id:s_fld_options_empty:missing:trigger");
    expect(app.texts()).not.toContain("Open");
    await app.keyboard.press("Escape");
    expect(reportedErrors(app)).toEqual([]);
  });

  test("optionsAt wins over inline options as xlarge decides", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm(
          "s_fld_options_precedence",
          [
            {
              id: "state",
              component: "Field",
              field: "state",
              input: "choice",
              label: "f.state",
              optionsAt: { "@path": "/states" },
              options: ["closed"],
              optionPrefix: "st.",
            },
          ],
          { states: ["open"] },
        ),
        WORDS,
      ),
    );
    await app.press("id:s_fld_options_precedence:state:trigger");
    expect(app.texts()).toContain("Open");
    expect(app.texts()).not.toContain("Closed");
  });

  test("record options come from the rows under /<from> and follow data updates", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm(
          "s_fld_rec",
          [
            {
              id: "owner",
              component: "Field",
              field: "owner",
              input: "record",
              label: "f.owner",
              from: "users.list",
              value: "id",
              show: "name",
            },
          ],
          { "users.list": [{ id: "u1", name: "Ada" }] },
        ),
        WORDS,
      ),
    );
    await app.host.send("a2ui.message", {
      version: "1.0",
      updateDataModel: {
        surfaceId: "s_fld_rec",
        path: "/users.list",
        value: [
          { id: "u1", name: "Ada" },
          { id: "u2", name: "Grace" },
        ],
      },
    });
    await app.press("id:s_fld_rec:owner:trigger");
    await app.press("text:Grace");
    expect(app.texts()).toContain("Grace");
    await app.press("id:s_fld_rec:root:submit");
    expect(sentActions(app)).toEqual([
      { name: "save", sourceComponentId: "root", context: { owner: "u2" } },
    ]);
  });

  test("a date field shows its default day and sends it", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm(
          "s_fld_date",
          [{ id: "due", component: "Field", field: "due", input: "date", label: "f.due", default: { "@path": "/today" } }],
          { today: "2026-11-23" },
        ),
        WORDS,
      ),
    );
    expect(app.shows("id:s_fld_date:due:trigger")).toBe(true);
    expect(app.texts()).toContain("2026-11-23");
    await app.press("id:s_fld_date:root:submit");
    expect(sentActions(app)).toEqual([
      { name: "save", sourceComponentId: "root", context: { due: "2026-11-23" } },
    ]);
  });

  test("an unknown input draws as text; a field outside a form still takes typing", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        surfaceMessages("s_fld_alone", [
          { id: "root", component: "Card", children: ["code"] },
          { id: "code", component: "Field", field: "code", input: "barcode", label: "f.name" },
        ]),
        WORDS,
      ),
    );
    expect(reportedErrors(app)).toEqual([]);
    await app.type("id:s_fld_alone:code", "ABC-1");
    expect(app.value("id:s_fld_alone:code")).toBe("ABC-1");
  });

  test("a flag toggles and its draft value is a boolean", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm("s_fld_flag", [
          { id: "bilingual", component: "Field", field: "bilingual", input: "flag", label: "f.bilingual" },
        ]),
        WORDS,
      ),
    );
    expect(reportedErrors(app)).toEqual([]);
    expect(app.accessibility("role:checkbox[Bilingual]")?.checked).toBe("false");

    await app.press("id:s_fld_flag:bilingual");
    expect(app.accessibility("role:checkbox[Bilingual]")?.checked).toBe("true");
    await app.press("id:s_fld_flag:root:submit");
    expect(sentActions(app)).toEqual([
      { name: "save", sourceComponentId: "root", context: { bilingual: true } },
    ]);

    // Toggling back off sends false, not a string and not nothing.
    await app.press("id:s_fld_flag:bilingual");
    await app.press("id:s_fld_flag:bilingual");
    await app.press("id:s_fld_flag:root:submit");
    expect(sentActions(app)).toEqual([
      { name: "save", sourceComponentId: "root", context: { bilingual: true } },
      { name: "save", sourceComponentId: "root", context: { bilingual: false } },
    ]);
  });

  test("a flag honours its default", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm("s_fld_flag_default", [
          {
            id: "bilingual",
            component: "Field",
            field: "bilingual",
            input: "flag",
            label: "f.bilingual",
            default: true,
          },
        ]),
        WORDS,
      ),
    );
    expect(app.accessibility("role:checkbox[Bilingual]")?.checked).toBe("true");
    await app.press("id:s_fld_flag_default:root:submit");
    expect(sentActions(app)).toEqual([
      { name: "save", sourceComponentId: "root", context: { bilingual: true } },
    ]);
  });

  test("records lists the rows under /<from>", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm(
          "s_fld_records",
          [
            {
              id: "members",
              component: "Field",
              field: "members",
              input: "records",
              label: "f.members",
              from: "users.list",
              value: "id",
              show: "name",
            },
          ],
          {
            "users.list": [
              { id: "u1", name: "Ada" },
              { id: "u2", name: "Grace" },
              { id: "u3", name: "Lin" },
            ],
          },
        ),
        WORDS,
      ),
    );
    expect(reportedErrors(app)).toEqual([]);
    expect(app.shows("role:checkbox[Ada]")).toBe(true);
    expect(app.shows("role:checkbox[Grace]")).toBe(true);
    expect(app.shows("role:checkbox[Lin]")).toBe(true);
    expect(app.accessibility("role:checkbox[Ada]")?.label).toBe("Ada");
  });

  test("records sends the chosen value keys in row order", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm(
          "s_fld_records_order",
          [
            {
              id: "members",
              component: "Field",
              field: "members",
              input: "records",
              label: "f.members",
              from: "users.list",
              value: "id",
              show: "name",
            },
          ],
          {
            "users.list": [
              { id: "u1", name: "Ada" },
              { id: "u2", name: "Grace" },
              { id: "u3", name: "Lin" },
            ],
          },
        ),
        WORDS,
      ),
    );
    // Chosen last first: xlarge's multi-select sends the rows' order.
    await app.press("id:s_fld_records_order:members:option:u3");
    await app.press("id:s_fld_records_order:members:option:u1");
    await app.press("id:s_fld_records_order:root:submit");
    expect(sentActions(app)).toEqual([
      { name: "save", sourceComponentId: "root", context: { members: ["u1", "u3"] } },
    ]);
  });

  test("suggest under three trimmed characters asks nothing", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(suggestForm("s_suggest_short"), WORDS, MANUAL),
    );
    await app.type("id:s_suggest_short:contact", "  ab  ");
    await app.host.send("a2ui.advance", 1_000);
    expect(sentActions(app)).toEqual([]);
  });

  test("suggest asks once after 300 ms with the trimmed query and limit five", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(suggestForm("s_suggest_ask"), WORDS, MANUAL),
    );
    await app.type("id:s_suggest_ask:contact", "  Fork  ");
    await app.host.send("a2ui.advance", 299);
    expect(sentActions(app)).toEqual([]);
    await app.host.send("a2ui.advance", 1);
    expect(sentActions(app)).toEqual([
      {
        name: "crm.suggest_contact",
        sourceComponentId: "contact",
        context: { query: "Fork", limit: 5 },
      },
    ]);
    await app.host.send("a2ui.advance", 1_000);
    expect(sentActions(app)).toHaveLength(1);
  });

  test("a further keystroke cancels the pending suggest ask", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(suggestForm("s_suggest_cancel"), WORDS, MANUAL),
    );
    await app.type("id:s_suggest_cancel:contact", "For");
    await app.host.send("a2ui.advance", 299);
    await app.type("id:s_suggest_cancel:contact", "t");
    await app.host.send("a2ui.advance", 1);
    expect(sentActions(app)).toEqual([]);
    await app.host.send("a2ui.advance", 299);
    expect(sentActions(app)).toEqual([
      {
        name: "crm.suggest_contact",
        sourceComponentId: "contact",
        context: { query: "Fort", limit: 5 },
      },
    ]);
  });

  test("picking a suggestion fills the draft and closes the named keyboard list", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(suggestForm("s_suggest_pick"), WORDS, MANUAL),
    );
    await app.type("id:s_suggest_pick:contact", "For");
    await app.host.send("a2ui.advance", 300);
    await app.host.send("a2ui.answer", { suggestions: ["Forklift fleet"] });
    expect(app.accessibility("role:list[Contact]")?.name).toBe("Contact");
    expect(app.accessibility("role:button[Forklift fleet]")?.name).toBe("Forklift fleet");
    await app.press("id:s_suggest_pick:contact:suggestion:Forklift fleet");
    expect(app.value("id:s_suggest_pick:contact")).toBe("Forklift fleet");
    expect(app.shows("id:s_suggest_pick:contact:suggestions")).toBe(false);
  });

  test("ignoring a suggestion answer keeps the typed text", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(suggestForm("s_suggest_ignore"), WORDS, MANUAL),
    );
    await app.type("id:s_suggest_ignore:contact", "For");
    await app.host.send("a2ui.advance", 300);
    await app.host.send("a2ui.answer", { suggestions: ["Forklift fleet"] });
    expect(app.texts()).toContain("Forklift fleet");
    expect(app.value("id:s_suggest_ignore:contact")).toBe("For");
  });

  test("the flag and each record row have an accessible name", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm(
          "s_fld_names",
          [
            { id: "bilingual", component: "Field", field: "bilingual", input: "flag", label: "f.bilingual" },
            {
              id: "members",
              component: "Field",
              field: "members",
              input: "records",
              label: "f.members",
              from: "users.list",
              value: "id",
              show: "name",
            },
          ],
          { "users.list": [{ id: "u1", name: "Ada" }] },
        ),
        WORDS,
      ),
    );
    expect(app.accessibility("role:checkbox[Bilingual]")?.name).toBe("Bilingual");
    expect(app.accessibility("role:checkbox[Ada]")?.name).toBe("Ada");
    expect(app.accessibility("id:s_fld_names:members:group")?.name).toBe("Members");
  });

  test("an unset when path hides the field and a set one shows it", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        surfaceMessages(
          "s_fld_when",
          [
            { id: "root", component: "Form", submit: "save", submitLabel: "Save", children: ["title"] },
            { id: "title", component: "Field", field: "title", input: "text", label: "f.name", when: { "@path": "/item/open" } },
          ],
          { item: {} },
        ),
        WORDS,
      ),
    );
    expect(app.count("id:s_fld_when:title")).toBe(0);
    await app.host.send("a2ui.message", {
      version: "1.0",
      updateDataModel: { surfaceId: "s_fld_when", path: "/item/open", value: true },
    });
    expect(app.count("id:s_fld_when:title")).toBe(1);
    expect(app.shows("id:s_fld_when:title:label")).toBe(true);
  });

  test("changing the bound data flips field visibility", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        surfaceMessages(
          "s_fld_when_flip",
          [
            { id: "root", component: "Form", submit: "save", submitLabel: "Save", children: ["title"] },
            { id: "title", component: "Field", field: "title", input: "text", label: "f.name", when: { "@path": "/item/open" } },
          ],
          { item: { open: true } },
        ),
        WORDS,
      ),
    );
    expect(app.count("id:s_fld_when_flip:title")).toBe(1);
    await app.host.send("a2ui.message", {
      version: "1.0",
      updateDataModel: { surfaceId: "s_fld_when_flip", path: "/item/open", value: false },
    });
    expect(app.count("id:s_fld_when_flip:title")).toBe(0);
    await app.host.send("a2ui.message", {
      version: "1.0",
      updateDataModel: { surfaceId: "s_fld_when_flip", path: "/item/open", value: true },
    });
    expect(app.count("id:s_fld_when_flip:title")).toBe(1);
  });

  test("a hidden field value is not sent with the form", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        surfaceMessages(
          "s_fld_when_value",
          [
            { id: "root", component: "Form", submit: "save", submitLabel: "Save", children: ["title", "note"] },
            { id: "title", component: "Field", field: "title", input: "text", label: "f.name", when: { "@path": "/item/open" } },
            { id: "note", component: "Field", field: "note", input: "note", label: "f.note" },
          ],
          { item: { open: true } },
        ),
        WORDS,
      ),
    );
    await app.type("id:s_fld_when_value:title", "Secret");
    await app.type("id:s_fld_when_value:note", "Kept");
    await app.host.send("a2ui.message", {
      version: "1.0",
      updateDataModel: { surfaceId: "s_fld_when_value", path: "/item/open", value: false },
    });
    expect(app.count("id:s_fld_when_value:title")).toBe(0);
    await app.press("id:s_fld_when_value:root:submit");
    expect(sentActions(app)).toEqual([
      { name: "save", sourceComponentId: "root", context: { note: "Kept" } },
    ]);
  });

  test("a field without when draws and sends exactly as before", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm("s_fld_no_when", [
          { id: "title", component: "Field", field: "title", input: "text", label: "f.name" },
        ]),
        WORDS,
      ),
    );
    expect(app.texts()).toEqual(["Name", "Save"]);
    await app.type("id:s_fld_no_when:title", "Fleet");
    await app.press("id:s_fld_no_when:root:submit");
    expect(sentActions(app)).toEqual([
      { name: "save", sourceComponentId: "root", context: { title: "Fleet" } },
    ]);
  });

  test("every known autofill word draws an editable field", async () => {
    const words = ["username", "current-password", "new-password", "one-time-code"] as const;
    const fields = words.map((word, index) => ({
      id: `f${index}`,
      component: "Field",
      field: `f${index}`,
      input: "text",
      label: "f.name",
      autofill: word,
    }));
    const app = await open(
      HARNESS,
      harnessOptions(fieldForm("s_fld_autofill_known", fields), WORDS),
    );
    expect(reportedErrors(app)).toEqual([]);
    await app.type("id:s_fld_autofill_known:f0", "ada");
    await app.type("id:s_fld_autofill_known:f1", "one");
    await app.type("id:s_fld_autofill_known:f2", "two");
    await app.type("id:s_fld_autofill_known:f3", "007");
    await app.press("id:s_fld_autofill_known:root:submit");
    expect(sentActions(app)).toEqual([
      {
        name: "save",
        sourceComponentId: "root",
        context: { f0: "ada", f1: "one", f2: "two", f3: "007" },
      },
    ]);
  });

  test("one-time-code keeps the typed code as text, leading zeros included", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm("s_fld_otp", [
          {
            id: "code",
            component: "Field",
            field: "code",
            input: "text",
            label: "f.code",
            autofill: "one-time-code",
            example: "ex.code",
          },
        ]),
        WORDS,
      ),
    );
    expect(reportedErrors(app)).toEqual([]);
    await app.type("id:s_fld_otp:code", "007123");
    expect(app.value("id:s_fld_otp:code")).toBe("007123");
    await app.press("id:s_fld_otp:root:submit");
    expect(sentActions(app)).toEqual([
      { name: "save", sourceComponentId: "root", context: { code: "007123" } },
    ]);
  });

  test("an unknown or absent autofill word draws today's Input unchanged", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm("s_fld_autofill_other", [
          { id: "owner", component: "Field", field: "owner", input: "text", label: "f.owner", autofill: "email" },
          { id: "name", component: "Field", field: "name", input: "text", label: "f.name" },
        ]),
        WORDS,
      ),
    );
    expect(reportedErrors(app)).toEqual([]);
    expect(app.texts()).toEqual(["Owner", "Name", "Save"]);
    await app.type("id:s_fld_autofill_other:owner", "Ada");
    await app.type("id:s_fld_autofill_other:name", "Fleet");
    await app.press("id:s_fld_autofill_other:root:submit");
    expect(sentActions(app)).toEqual([
      {
        name: "save",
        sourceComponentId: "root",
        context: { owner: "Ada", name: "Fleet" },
      },
    ]);
  });

  test("a linked flag draws the translated sentence with named links and no plain label", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(consentFlag.messages as unknown[], WORDS, { openLinks: true }),
    );
    expect(reportedErrors(app)).toEqual([]);
    const id = "id:synthetic.consent:consent";
    expect(app.accessibility(id)?.name).toBe("I accept the privacy notice and the terms.");
    expect(app.shows(`${id}:label`)).toBe(false);
    expect(app.shows(`${id}:link:1`)).toBe(true);
    expect(app.shows(`${id}:link:3`)).toBe(true);
    expect(app.accessibility(`${id}:link:1`)?.name).toBe("privacy notice");
    expect(app.accessibility(`${id}:link:3`)?.name).toBe("terms");
    expect(app.accessibility("role:link[privacy notice]")?.name).toBe("privacy notice");
    expect(app.accessibility("role:link[terms]")?.name).toBe("terms");
    expect(app.texts()).toContain("privacy notice");
    expect(app.texts()).toContain("terms");
  });

  test("a link press opens its href and leaves the flag draft unchanged", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(consentFlag.messages as unknown[], WORDS, { openLinks: true }),
    );
    const id = "id:synthetic.consent:consent";
    await app.press(id);
    await app.press(`${id}:link:1`);
    await app.press(`${id}:link:3`);
    expect(
      app.host
        .posts()
        .filter((post) => post.name === "a2ui.openUrl")
        .map((post) => (post.data as { url: string }).url),
    ).toEqual(["/legal/privacy", "https://xlarge.test/terms"]);
    await app.press("id:synthetic.consent:root:submit");
    expect(sentActions(app)).toEqual([
      { name: "consent.accept", sourceComponentId: "root", context: { consent: true } },
    ]);
  });

  test("a javascript href draws plain text and calls nothing", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm("s_fld_links_unsafe", [
          {
            id: "consent",
            component: "Field",
            field: "consent",
            input: "flag",
            label: "consent.accept",
            links: [{ phrase: "consent.terms", href: "javascript:alert(1)" }],
          },
        ]),
        WORDS,
        { openLinks: true },
      ),
    );
    expect(app.shows("id:s_fld_links_unsafe:consent:link:1")).toBe(false);
    expect(app.texts()).toContain("terms");
    await app.press("text:terms");
    expect(app.host.posts().filter((post) => post.name === "a2ui.openUrl")).toEqual([]);
  });

  test("without openUrl every phrase draws as plain text", async () => {
    const app = await open(HARNESS, harnessOptions(consentFlag.messages as unknown[], WORDS));
    const id = "id:synthetic.consent:consent";
    expect(app.shows(`${id}:link:1`)).toBe(false);
    expect(app.shows(`${id}:link:3`)).toBe(false);
    expect(app.texts()).toContain("privacy notice");
    expect(app.texts()).toContain("terms");
    expect(app.accessibility(id)?.name).toBe("I accept the privacy notice and the terms.");
  });

  test("a phrase missing from the sentence is appended as a link", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm("s_fld_links_missing", [
          {
            id: "consent",
            component: "Field",
            field: "consent",
            input: "flag",
            label: "consent.accept",
            links: [{ phrase: "consent.help", href: "/help" }],
          },
        ]),
        WORDS,
        { openLinks: true },
      ),
    );
    expect(app.shows("id:s_fld_links_missing:consent:link:2")).toBe(true);
    expect(app.texts()).toContain("help");
    await app.press("id:s_fld_links_missing:consent:link:2");
    expect(
      app.host
        .posts()
        .filter((post) => post.name === "a2ui.openUrl")
        .map((post) => (post.data as { url: string }).url),
    ).toEqual(["/help"]);
  });

  test("a record picker with eight rows and no more mark has no search box", async () => {
    const app = await open(
      HARNESS,
      harnessOptions([...picker.messages], WORDS, MANUAL),
    );
    expect(reportedErrors(app)).toEqual([]);
    expect(app.count("id:picker:eight:search")).toBe(0);
    expect(app.count("id:picker:eight:more")).toBe(0);
    expect(app.count("id:picker:eight")).toBe(1);
  });

  test("a record picker over nine rows shows a named search box and no More", async () => {
    const app = await open(
      HARNESS,
      harnessOptions([...picker.messages], WORDS, MANUAL),
    );
    expect(app.count("id:picker:nine:search")).toBe(1);
    expect(app.accessibility("id:picker:nine:search")?.name).toBe("Search");
    expect(app.count("id:picker:nine:more")).toBe(0);
  });

  test("typing waits 300 ms and each keystroke cancels the earlier ask", async () => {
    const app = await open(
      HARNESS,
      harnessOptions([...picker.messages], WORDS, MANUAL),
    );
    await app.type("id:picker:nine:search", "a");
    await app.host.send("a2ui.advance", 299);
    expect(sentActions(app)).toEqual([]);
    await app.type("id:picker:nine:search", "b");
    await app.host.send("a2ui.advance", 1);
    expect(sentActions(app)).toEqual([]);
    await app.host.send("a2ui.advance", 299);
    expect(sentActions(app)).toEqual([
      {
        name: "nine.list",
        sourceComponentId: "nine",
        context: { limit: 20, query: "ab" },
      },
    ]);
  });

  test("the rows a search answers with replace the offer", async () => {
    const app = await open(
      HARNESS,
      harnessOptions([...picker.messages], WORDS, MANUAL),
    );
    await app.type("id:picker:nine:search", "acme");
    await app.host.send("a2ui.advance", 300);
    await app.host.send("a2ui.answer", {
      rows: [{ id: "found", name: "Found" }],
    });
    await app.press("id:picker:nine:trigger");
    expect(app.texts()).toContain("Found");
    expect(app.texts()).not.toContain("N 1");
  });

  test("the chosen row stays shown and selected after a search omits it", async () => {
    const app = await open(
      HARNESS,
      harnessOptions([...picker.messages], WORDS, MANUAL),
    );
    await app.press("id:picker:nine:trigger");
    await app.press("text:N 3");
    await app.type("id:picker:nine:search", "other");
    await app.host.send("a2ui.advance", 300);
    await app.host.send("a2ui.answer", {
      rows: [{ id: "other", name: "Other" }],
    });
    expect(app.texts()).toContain("N 3");
    await app.press("id:picker:root:submit");
    expect(sentActions(app)).toEqual([
      {
        name: "nine.list",
        sourceComponentId: "nine",
        context: { limit: 20, query: "other" },
      },
      { name: "save", sourceComponentId: "root", context: { nine: "n3" } },
    ]);
  });

  test("More shows only with the more mark and appends its next page", async () => {
    const app = await open(
      HARNESS,
      harnessOptions([...picker.messages], WORDS, MANUAL),
    );
    expect(app.count("id:picker:nine:more")).toBe(0);
    expect(app.count("id:picker:many:more")).toBe(1);
    expect(app.accessibility("id:picker:many:more")?.name).toBe("More");
    await app.press("id:picker:many:more");
    expect(sentActions(app)).toEqual([
      {
        name: "many.list",
        sourceComponentId: "many",
        context: { cursor: "cursor-many" },
      },
    ]);
    await app.host.send("a2ui.answer", {
      rows: [{ id: "m10", name: "M 10" }],
      nextCursor: "cursor-next",
    });
    expect(app.texts()).toContain("M 10");
    expect(announced(app)).toEqual(["1 rows added"]);
    expect(app.shows("id:picker:many:more")).toBe(true);
    await app.press("id:picker:many:more");
    expect(sentActions(app)[1]).toEqual({
      name: "many.list",
      sourceComponentId: "many",
      context: { cursor: "cursor-next" },
    });
    await app.host.send("a2ui.answer", {
      rows: [{ id: "m11", name: "M 11" }],
    });
    expect(app.texts()).toContain("M 11");
    expect(app.shows("id:picker:many:more")).toBe(false);
    expect(announced(app)).toEqual(["1 rows added", "1 rows added"]);
  });

  test("a choice field and an optionPrefix picker draw as before", async () => {
    const app = await open(
      HARNESS,
      harnessOptions([...picker.messages], WORDS, MANUAL),
    );
    expect(app.count("id:picker:pick:search")).toBe(0);
    expect(app.count("id:picker:pick:more")).toBe(0);
    expect(app.count("id:picker:coded:search")).toBe(0);
    expect(app.count("id:picker:coded:more")).toBe(0);
  });

  test("a phrase used twice links both places", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm("s_fld_links_twice", [
          {
            id: "consent",
            component: "Field",
            field: "consent",
            input: "flag",
            label: "consent.repeat",
            links: [{ phrase: "consent.terms", href: "/terms" }],
          },
        ]),
        WORDS,
        { openLinks: true },
      ),
    );
    expect(app.shows("id:s_fld_links_twice:consent:link:1")).toBe(true);
    expect(app.shows("id:s_fld_links_twice:consent:link:3")).toBe(true);
    await app.press("id:s_fld_links_twice:consent:link:1");
    await app.press("id:s_fld_links_twice:consent:link:3");
    expect(
      app.host
        .posts()
        .filter((post) => post.name === "a2ui.openUrl")
        .map((post) => (post.data as { url: string }).url),
    ).toEqual(["/terms", "/terms"]);
  });

  test("without draft or with any value but true no draft button is drawn", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        fieldForm("s_fld_draft_off", [
          { id: "plain", component: "Field", field: "plain", input: "text", label: "f.name" },
          {
            id: "yes",
            component: "Field",
            field: "yes",
            input: "text",
            label: "f.name",
            draft: "yes",
          },
        ]),
        WORDS,
        { skipValidation: true },
      ),
    );
    expect(app.count("id:s_fld_draft_off:plain:draft")).toBe(0);
    expect(app.count("id:s_fld_draft_off:yes:draft")).toBe(0);
    expect(app.count("id:s_fld_draft_off:yes:draft:status")).toBe(0);
  });

  test("draft: true draws the named button below the box and the box keeps its name", async () => {
    const app = await open(HARNESS, harnessOptions(draftField.messages as unknown[], DRAFT_WORDS));
    const field = "id:synthetic.draft:complaint";
    expect(app.shows(`${field}:draft`)).toBe(true);
    expect(app.accessibility(field)?.name).toBe("Complaint");
    expect(app.accessibility(`${field}:draft`)?.name).toBe("Draft with the assistant");
    const texts = app.texts();
    expect(texts.indexOf("Draft with the assistant")).toBeGreaterThan(texts.indexOf("Complaint"));
  });

  test("an empty or whitespace box asks nothing and says it needs words", async () => {
    const app = await open(HARNESS, harnessOptions(draftField.messages as unknown[], DRAFT_WORDS));
    const field = "id:synthetic.draft:complaint";
    await app.press(`${field}:draft`);
    expect(sentActions(app)).toEqual([]);
    expect(app.texts()).toContain("Add a few words first");
    await app.type(field, "   ");
    await app.press(`${field}:draft`);
    expect(sentActions(app)).toEqual([]);
  });

  test("a typed box asks agents.draft with the trimmed words, label and form submit", async () => {
    const app = await open(HARNESS, harnessOptions(draftField.messages as unknown[], DRAFT_WORDS));
    const field = "id:synthetic.draft:complaint";
    await app.type(field, "  The boiler leaks  ");
    await app.press(`${field}:draft`);
    expect(sentActions(app)).toEqual([
      {
        name: "agents.draft",
        sourceComponentId: "complaint",
        context: {
          ask: "The boiler leaks",
          purpose: "Complaint",
          for: "complaints.save",
        },
      },
    ]);
  });

  test("outside a form the ask carries an empty for", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(
        surfaceMessages("s_fld_draft_alone", [
          { id: "root", component: "Card", children: ["complaint"] },
          {
            id: "complaint",
            component: "Field",
            field: "complaint",
            input: "note",
            label: "complaints.field.complaint",
            draft: true,
          },
        ]),
        DRAFT_WORDS,
      ),
    );
    const field = "id:s_fld_draft_alone:complaint";
    await app.type(field, "Fix the leak");
    await app.press(`${field}:draft`);
    expect(sentActions(app)).toEqual([
      {
        name: "agents.draft",
        sourceComponentId: "complaint",
        context: { ask: "Fix the leak", purpose: "Complaint", for: "" },
      },
    ]);
  });

  test("an answered text fills the draft and the form then sends it", async () => {
    const app = await open(HARNESS, harnessOptions(draftField.messages as unknown[], DRAFT_WORDS));
    const field = "id:synthetic.draft:complaint";
    await app.type(field, "rough notes");
    await app.press(`${field}:draft`);
    await app.host.send("a2ui.answer", { text: "The boiler leaks in the cellar." });
    expect(app.value(field)).toBe("The boiler leaks in the cellar.");
    expect(app.texts()).toContain("Drafted");
    await app.press("id:synthetic.draft:root:submit");
    expect(sentActions(app)).toEqual([
      {
        name: "agents.draft",
        sourceComponentId: "complaint",
        context: { ask: "rough notes", purpose: "Complaint", for: "complaints.save" },
      },
      {
        name: "complaints.save",
        sourceComponentId: "root",
        context: { complaint: "The boiler leaks in the cellar." },
      },
    ]);
  });

  test("a refusal shows its translated code and leaves the draft as typed", async () => {
    const app = await open(
      HARNESS,
      harnessOptions(draftField.messages as unknown[], DRAFT_WORDS, {
        refuseActions: ["agents.draft"],
        answer: { code: "agents.draft_refused", params: { reason: "busy" } },
      }),
    );
    const field = "id:synthetic.draft:complaint";
    await app.type(field, "rough notes");
    await app.press(`${field}:draft`);
    expect(sentActions(app)).toEqual([]);
    expect(refusedActions(app)).toHaveLength(1);
    expect(app.value(field)).toBe("rough notes");
    expect(app.texts()).toContain("Could not draft (busy)");
  });

  test("the button is disabled and relabelled while the ask waits", async () => {
    const app = await open(HARNESS, harnessOptions(draftField.messages as unknown[], DRAFT_WORDS));
    const field = "id:synthetic.draft:complaint";
    await app.type(field, "rough notes");
    await app.press(`${field}:draft`);
    expect(app.accessibility(`${field}:draft`)?.name).toBe("Drafting…");
    expect(app.texts()).toContain("Drafting…");
    let refused = false;
    try {
      await app.press(`${field}:draft`);
    } catch {
      refused = true;
    }
    expect(refused).toBe(true);
    expect(sentActions(app)).toHaveLength(1);
    await app.host.send("a2ui.answer", { text: "Polished notes." });
    expect(app.accessibility(`${field}:draft`)?.name).toBe("Draft with the assistant");
  });
});
