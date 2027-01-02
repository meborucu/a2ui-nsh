import { describe, expect, test } from "nsh/test";
import {
  BASIC_CATALOG_V1_ID,
  Catalog,
  buildV10BasicCatalogDocument,
} from "./catalog";
import { MessageProcessor } from "./processor";
import { NodeResolver, ResolvedBinding, type ComponentNode } from "./resolver";

// A2UI 1.0 "Failure Propagation & Recovery Rules": a local evaluation failure
// in a binding or a check reaches the host as an `error` with the `surfaceId`.

const BROKEN = { "@call": "formatString", args: { value: "Total ${/a b}" } };

function unsafeRegex(path: string): Record<string, unknown> {
  return {
    "@call": "regex",
    args: { value: { "@path": path }, pattern: "(a+)+$" },
  };
}

function open(
  components: readonly unknown[],
  dataModel: unknown = {},
  skipValidation = false,
) {
  const errors: Array<Record<string, unknown>> = [];
  const processor = new MessageProcessor({
    catalogs: [Catalog.fromJson(buildV10BasicCatalogDocument())],
    strictMode: false,
    skipValidation,
    onError: (envelope) => {
      errors.push(envelope.error as unknown as Record<string, unknown>);
    },
  });
  let resolver: NodeResolver | undefined;
  processor.onSurfaceCreated((surface) => {
    resolver = new NodeResolver({ surface, processor });
  });
  const send = (body: Record<string, unknown>): void => {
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
    errors,
    root: (): ComponentNode => resolver!.rootNode!,
    set: (path: string, value: unknown) =>
      send({ updateDataModel: { surfaceId: "s", path, value } }),
    update: (list: readonly unknown[]) =>
      send({ updateComponents: { surfaceId: "s", components: list } }),
  };
}

const textOf = (node: ComponentNode): unknown =>
  (node.props["text"] as ResolvedBinding<unknown>).value;

describe("NodeResolver local evaluation failures", () => {
  test("a broken template in a binding is reported with the surfaceId", () => {
    const s = open([{ id: "root", component: "Text", text: BROKEN }]);
    expect(s.errors.length).toBe(1);
    expect(s.errors[0]!["code"]).toBe("EXPRESSION_ERROR");
    expect(s.errors[0]!["surfaceId"]).toBe("s");
    expect(s.errors[0]!["functionCallId"]).toBe(undefined);
    expect(s.root().state).toBe("resolved");
  });

  test("a failing check is reported once however often its field changes", () => {
    const s = open(
      [
        {
          id: "root",
          component: "TextField",
          label: "Name",
          value: { "@path": "/n" },
          "@checks": [{ condition: unsafeRegex("/n"), message: "bad" }],
        },
      ],
      { n: "a" },
    );
    s.set("/n", "ab");
    s.set("/n", "abc");
    expect(s.errors.length).toBe(1);
    expect(s.errors[0]!["code"]).toBe("EXPRESSION_ERROR");
    expect(s.root().props["isValid"]).toBe(false);
    expect(s.root().props["validationErrors"]).toEqual(["bad"]);
  });

  test("a failing accessibility field is reported and the component stays", () => {
    const s = open([
      {
        id: "root",
        component: "Text",
        text: "ok",
        "@accessibility": { label: BROKEN },
      },
    ]);
    expect(s.errors.length).toBe(1);
    expect(textOf(s.root())).toBe("ok");
  });

  test("the rows of a list share one report", () => {
    const s = open(
      [
        {
          id: "root",
          component: "Column",
          children: { componentId: "row", path: "/rows" },
        },
        { id: "row", component: "Text", text: BROKEN },
      ],
      { rows: [1, 2, 3] },
    );
    s.set("/rows", [1, 2, 3, 4]);
    s.set("/rows", [1]);
    expect(s.errors.length).toBe(1);
  });

  test("a template that comes from the data is reported once, whatever it holds", () => {
    const text = { "@call": "formatString", args: { value: { "@path": "/t" } } };
    const s = open([{ id: "root", component: "Text", text }], { t: "${a b" });
    s.set("/t", "${a bc");
    s.set("/t", "${a bcd");
    expect(s.errors.length).toBe(1);
  });

  test("rows that fail on different data share one report", () => {
    const text = { "@call": "formatString", args: { value: { "@path": "t" } } };
    const s = open(
      [
        {
          id: "root",
          component: "Column",
          children: { componentId: "row", path: "/rows" },
        },
        { id: "row", component: "Text", text },
      ],
      { rows: [{ t: "${a b0}" }, { t: "${a b1}" }, { t: "${a b2}" }] },
    );
    expect(s.errors.length).toBe(1);
  });

  test("two failures of one component are two reports", () => {
    const s = open([
      {
        id: "root",
        component: "TextField",
        label: BROKEN,
        value: "a",
        "@checks": [{ condition: unsafeRegex("/n"), message: "bad" }],
      },
    ]);
    expect(s.errors.length).toBe(2);
  });

  test("an expression that recovered is reported again when it fails again", () => {
    const s = open([{ id: "root", component: "Text", text: BROKEN }]);
    s.update([{ id: "root", component: "Text", text: BROKEN }]);
    expect(s.errors.length).toBe(1);
    s.update([{ id: "root", component: "Text", text: "fine" }]);
    expect(textOf(s.root())).toBe("fine");
    s.update([{ id: "root", component: "Text", text: BROKEN }]);
    expect(s.errors.length).toBe(2);
  });

  test("a call that names an unknown catalog is a catalog error", () => {
    const text = {
      "@call": "formatString",
      catalogId: "urn:none",
      args: { value: "a" },
    };
    const s = open([{ id: "root", component: "Text", text }], {}, true);
    expect(s.errors.map((e) => e["code"])).toEqual(["CATALOG_ERROR"]);
  });

  test("expressions that evaluate report nothing", () => {
    const s = open(
      [
        {
          id: "root",
          component: "TextField",
          label: { "@call": "formatString", args: { value: "Hi ${/n}" } },
          value: { "@path": "/n" },
          "@checks": [
            {
              condition: { "@call": "required", args: { value: { "@path": "/n" } } },
              message: "needed",
            },
          ],
        },
      ],
      {},
    );
    s.set("/n", "Ada");
    expect(s.errors).toEqual([]);
  });
});
