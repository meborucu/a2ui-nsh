import { describe, expect, test } from "nsh/test";
import {
  BASIC_CATALOG_V1_ID,
  Catalog,
  buildV10BasicCatalogDocument,
} from "./catalog";
import { MessageProcessor } from "./processor";
import { NodeResolver, ResolvedBinding, type ComponentNode } from "./resolver";

// A2UI 1.0 "Function Location Resolution & Fallback Routing" and "Asynchronous
// Evaluation & Pending States", in the bindings and checks of a drawn surface.

type Json = Record<string, unknown>;

/** Declares `vatName` without implementing it: an agent-side function. */
function makeCatalog(): Catalog {
  const doc = buildV10BasicCatalogDocument() as unknown as {
    functions: Json;
    $defs: { anyFunction: { oneOf: Json[] } };
  };
  doc.$defs.anyFunction.oneOf.push({ $ref: "#/functions/vatName" });
  doc.functions["vatName"] = {
    type: "object",
    returnType: "any",
    properties: {
      "@call": { const: "vatName" },
      args: {
        type: "object",
        properties: { id: { $ref: "common_types.json#/$defs/DynamicString" } },
        required: ["id"],
        unevaluatedProperties: false,
      },
    },
    required: ["@call", "args"],
  };
  return Catalog.fromJson(doc as never);
}

const vatName = (path: string): Json => ({
  "@call": "vatName",
  args: { id: { "@path": path } },
});

function open(
  components: readonly unknown[],
  dataModel: unknown,
  options: { readonly listener?: boolean } = {},
) {
  const calls: Array<{ readonly id: string; readonly call: Json }> = [];
  const errors: Json[] = [];
  const processor = new MessageProcessor({
    catalogs: [makeCatalog()],
    onError: (envelope) => {
      errors.push(envelope.error as unknown as Json);
    },
    onOutbound:
      options.listener === false
        ? undefined
        : (message) => {
            if ("callAgentFunction" in message) {
              calls.push({
                id: message.callAgentFunction.functionCallId,
                call: message.callAgentFunction.callFunction as unknown as Json,
              });
            }
          },
  });
  let resolver: NodeResolver | undefined;
  processor.onSurfaceCreated((surface) => {
    resolver = new NodeResolver({ surface, processor });
  });
  const send = (body: Json): void => {
    processor.processMessages([{ version: "1.0", ...body }]);
  };
  send({
    createSurface: {
      surfaceId: "s",
      catalogId: BASIC_CATALOG_V1_ID,
      dataModel,
      components,
    },
  });
  return {
    calls,
    errors,
    ids: () => calls.map((c) => (c.call["args"] as Json)["id"]),
    root: (): ComponentNode => resolver!.rootNode!,
    set: (path: string, value: unknown) =>
      send({ updateDataModel: { surfaceId: "s", path, value } }),
    update: (list: readonly unknown[]) =>
      send({ updateComponents: { surfaceId: "s", components: list } }),
    remove: () => send({ deleteSurface: { surfaceId: "s" } }),
    answer: async (index: number, body: Json): Promise<void> => {
      send({
        agentFunctionResponse: { functionCallId: calls[index]!.id, ...body },
      });
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    },
  };
}

const textOf = (node: ComponentNode): unknown =>
  (node.props["text"] as ResolvedBinding<unknown>).value;

const boundText = [{ id: "root", component: "Text", text: vatName("/id") }];

const field = (rule: Json): readonly unknown[] => [
  {
    id: "root",
    component: "TextField",
    label: "VAT",
    value: { "@path": "/id" },
    "@checks": [rule],
  },
];

describe("NodeResolver agent functions", () => {
  test("a binding calls the agent once and shows its answer", async () => {
    const s = open(boundText, { id: "A" });
    expect(s.calls.map((c) => c.call)).toEqual([
      { "@call": "vatName", catalogId: BASIC_CATALOG_V1_ID, args: { id: "A" } },
    ]);
    expect(textOf(s.root())).toBe(undefined);

    let updates = 0;
    s.root().onPropsChange(() => {
      updates += 1;
    });
    await s.answer(0, { value: "Ada Ltd" });
    expect(textOf(s.root())).toBe("Ada Ltd");
    expect(updates).toBe(1);

    s.set("/other", 1);
    s.update(boundText);
    s.set("/id", "A");
    expect(s.calls.length).toBe(1);
    expect(textOf(s.root())).toBe("Ada Ltd");
    expect(s.errors).toEqual([]);
  });

  test("a changed input sends one new call and drops the late answer", async () => {
    const s = open(boundText, { id: "A" });
    await s.answer(0, { value: "Ada Ltd" });
    s.set("/id", "B");
    s.set("/id", "C");
    expect(s.ids()).toEqual(["A", "B", "C"]);
    expect(textOf(s.root())).toBe("Ada Ltd");

    await s.answer(2, { value: "Cem Ltd" });
    expect(textOf(s.root())).toBe("Cem Ltd");
    await s.answer(1, { value: "Bora Ltd" });
    expect(textOf(s.root())).toBe("Cem Ltd");
    expect(s.calls.length).toBe(3);
  });

  test("an answer after the surface is deleted changes nothing", async () => {
    const s = open(boundText, { id: "A" });
    const root = s.root();
    let updates = 0;
    root.onPropsChange(() => {
      updates += 1;
    });
    s.remove();
    await s.answer(0, { value: "late" });
    expect(root.disposed).toBe(true);
    expect(updates).toBe(0);
    expect(s.errors).toEqual([]);
  });

  test("an answer for a replaced expression changes nothing", async () => {
    const s = open(boundText, { id: "A" });
    s.update([{ id: "root", component: "Text", text: "plain" }]);
    await s.answer(0, { value: "late" });
    expect(textOf(s.root())).toBe("plain");
  });

  test("a failed binding is null, reported once and not sent again", async () => {
    const s = open(boundText, { id: "A" });
    await s.answer(0, { error: { code: "UNKNOWN_FUNCTION", message: "no" } });
    s.set("/other", 1);
    s.update(boundText);
    expect(textOf(s.root())).toBe(null);
    expect(s.calls.length).toBe(1);
    expect(s.errors).toEqual([
      { code: "EXPRESSION_ERROR", functionCallId: s.calls[0]!.id, message: "no" },
    ]);
    s.set("/id", "B");
    expect(s.ids()).toEqual(["A", "B"]);
  });

  test("a check passes while it waits and then follows the answer", async () => {
    const s = open(field({ condition: vatName("/id") }), { id: "A" });
    expect(s.root().props["isValid"]).toBe(true);
    await s.answer(0, { value: { valid: false, message: "Unknown number" } });
    expect(s.root().props["isValid"]).toBe(false);
    expect(s.root().props["validationErrors"]).toEqual(["Unknown number"]);
    s.set("/id", "B");
    expect(s.root().props["isValid"]).toBe(true);
    await s.answer(1, { value: true });
    expect(s.root().props["isValid"]).toBe(true);
    expect(s.calls.length).toBe(2);
  });

  test("a failed check is invalid, with the rule's message or the error's", async () => {
    const error = { code: "INVALID_FUNCTION_CALL", message: "service down" };
    const own = open(field({ condition: vatName("/id"), message: "bad" }), {
      id: "A",
    });
    await own.answer(0, { error });
    expect(own.root().props["validationErrors"]).toEqual(["bad"]);
    const bare = open(field({ condition: vatName("/id") }), { id: "A" });
    await bare.answer(0, { error });
    expect(bare.root().props["isValid"]).toBe(false);
    expect(bare.root().props["validationErrors"]).toEqual(["service down"]);
    expect(bare.errors.length).toBe(1);
  });

  test("a local function waits for the agent answer in its arguments", async () => {
    const s = open(
      field({
        condition: {
          "@call": "and",
          args: {
            values: [
              vatName("/id"),
              { "@call": "required", args: { value: { "@path": "/id" } } },
            ],
          },
        },
        message: "bad",
      }),
      { id: "A" },
    );
    expect(s.root().props["isValid"]).toBe(true);
    await s.answer(0, { value: { valid: false } });
    expect(s.root().props["validationErrors"]).toEqual(["bad"]);
  });

  test("list rows with the same input share a call, and a removed row ends its own", async () => {
    const s = open(
      [
        {
          id: "root",
          component: "Column",
          children: { componentId: "row", path: "/rows" },
        },
        { id: "row", component: "Text", text: vatName("id") },
      ],
      { rows: [{ id: "A" }, { id: "A" }, { id: "B" }] },
    );
    const rows = () => s.root().props["children"] as ComponentNode[];
    expect(s.ids()).toEqual(["A", "B"]);
    s.set("/rows", [{ id: "A" }, { id: "A" }]);
    await s.answer(0, { value: "Ada Ltd" });
    await s.answer(1, { value: "Bora Ltd" });
    expect(rows().map(textOf)).toEqual(["Ada Ltd", "Ada Ltd"]);
    expect(s.calls.length).toBe(2);
    expect(s.errors).toEqual([]);
  });

  test("a removed list row sends no call and reports no error", () => {
    // Without its row the first input is "TR-", a new one; the second is missing.
    const composed = {
      "@call": "vatName",
      args: { id: { "@call": "formatString", args: { value: "TR-${id}" } } },
    };
    for (const [call, sent] of [
      [composed, ["TR-A", "TR-B", "TR-C"]],
      [vatName("id"), ["A", "B", "C"]],
    ] as const) {
      for (const row of [
        { text: call },
        { text: "x", "@accessibility": { label: call } },
        {
          component: "TextField",
          label: "VAT",
          value: { "@path": "id" },
          "@checks": [{ condition: call, message: "bad" }],
        },
      ]) {
        const s = open(
          [
            {
              id: "root",
              component: "Column",
              children: { componentId: "row", path: "/rows" },
            },
            { id: "row", component: "Text", ...row },
          ],
          { rows: [{ id: "A" }, { id: "B" }, { id: "C" }] },
        );
        expect(s.ids()).toEqual(sent);
        s.set("/rows", [{ id: "A" }]);
        expect((s.root().props["children"] as unknown[]).length).toBe(1);
        s.set("/rows", []);
        expect(s.ids()).toEqual(sent);
        expect(s.errors).toEqual([]);
      }
    }
  });

  test("an accessibility label takes the agent's answer", async () => {
    const s = open(
      [
        {
          id: "root",
          component: "Text",
          text: "x",
          "@accessibility": { label: vatName("/id") },
        },
      ],
      { id: "A" },
    );
    await s.answer(0, { value: "Ada Ltd" });
    expect(s.root().accessibility?.["label"]).toBe("Ada Ltd");
    expect(s.calls.length).toBe(1);
  });

  test("without a way to reach the agent the call fails and is reported once", () => {
    const s = open(boundText, { id: "A" }, { listener: false });
    s.set("/id", "B");
    expect(textOf(s.root())).toBe(null);
    expect(s.errors.map((e) => [e["code"], e["surfaceId"]])).toEqual([
      ["EXPRESSION_ERROR", "s"],
    ]);
  });
});
