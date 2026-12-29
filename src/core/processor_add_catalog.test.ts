import { describe, expect, test } from "nsh/test";
import { A2uiCatalogError, Catalog, CatalogRegistry } from "./catalog";
import {
  FunctionRegistry,
  evaluateSurfaceComponents,
  type FunctionImplementation,
} from "./functions";
import { MessageProcessor, type MessageProcessorOptions } from "./processor";
import { NodeResolver } from "./resolver";
import type { OutboundRpcMessage } from "./rpc";
import type { RendererErrorEnvelope } from "./validator";

// MessageProcessor.addCatalog (google/A2UI #3304, conformance/core/add_catalog.yaml).

const BASE_ID = "test/base";
const LATE_ID = "test/late";

function baseCatalog(): Catalog {
  return Catalog.fromJson({
    catalogId: BASE_ID,
    protocolVersion: "1.0",
    components: {
      Label: {
        type: "object",
        properties: {
          component: { const: "Label" },
          text: { type: "string" },
        },
        required: ["component", "text"],
      },
    },
  });
}

function lateCatalog(): Catalog {
  return Catalog.fromJson({
    catalogId: LATE_ID,
    protocolVersion: "1.0",
    components: {
      Gauge: {
        type: "object",
        properties: {
          component: { const: "Gauge" },
          value: { type: "number" },
        },
        required: ["component", "value"],
      },
    },
  });
}

function catchError(run: () => void): unknown {
  try {
    run();
  } catch (err) {
    return err;
  }
  throw new Error("expected an error, got none");
}

function gaugeOn(surfaceId: string) {
  return {
    version: "1.0",
    updateComponents: {
      surfaceId,
      components: [
        { id: "root", component: "Gauge", "@catalogId": LATE_ID, value: 42 },
      ],
    },
  };
}

describe("MessageProcessor.addCatalog", () => {
  test("a later createSurface finds the added catalog", () => {
    const processor = new MessageProcessor({ catalogs: [baseCatalog()] });
    const create = {
      version: "1.0",
      createSurface: { surfaceId: "s_late", catalogId: LATE_ID },
    };
    const before = catchError(() => processor.processMessages([create]));
    expect(before instanceof A2uiCatalogError).toBe(true);

    processor.addCatalog(lateCatalog());
    processor.processMessages([create]);

    expect(processor.getSurface("s_late")?.defaultCatalogId).toBe(LATE_ID);
  });

  test("a surface created before the call does not see the added catalog", () => {
    const processor = new MessageProcessor({ catalogs: [baseCatalog()] });
    processor.processMessages([
      { version: "1.0", createSurface: { surfaceId: "s_early", catalogId: BASE_ID } },
    ]);
    processor.addCatalog(lateCatalog());

    const err = catchError(() => processor.processMessages([gaugeOn("s_early")]));

    expect(err instanceof A2uiCatalogError).toBe(true);
    expect((err as A2uiCatalogError).code).toBe("CATALOG_NOT_FOUND");
    expect(processor.getSurface("s_early")!.components.size).toBe(0);
  });

  test("a surface created before the call does not see it with validation skipped", () => {
    const processor = new MessageProcessor({
      catalogs: [baseCatalog()],
      skipValidation: true,
    });
    processor.processMessages([
      { version: "1.0", createSurface: { surfaceId: "s_early", catalogId: BASE_ID } },
    ]);
    processor.addCatalog(lateCatalog());

    const err = catchError(() => processor.processMessages([gaugeOn("s_early")]));

    expect(err instanceof A2uiCatalogError).toBe(true);
  });

  test("a surface created after the call can use the added catalog's components", () => {
    const processor = new MessageProcessor({ catalogs: [baseCatalog()] });
    processor.addCatalog(lateCatalog());
    processor.processMessages([
      { version: "1.0", createSurface: { surfaceId: "s_after", catalogId: BASE_ID } },
      gaugeOn("s_after"),
    ]);

    const root = processor.getSurface("s_after")!.components.get("root");
    expect(root?.catalogId).toBe(LATE_ID);
    expect(root?.type).toBe("Gauge");
  });

  test("a catalog whose id the processor already holds is refused with CatalogError", () => {
    const held = baseCatalog();
    const processor = new MessageProcessor({ catalogs: [held] });

    const err = catchError(() => processor.addCatalog(baseCatalog()));

    expect(err instanceof A2uiCatalogError).toBe(true);
    expect((err as A2uiCatalogError).code).toBe("CATALOG_ERROR");
    expect((err as Error).message).toBe(`Catalog already registered: ${BASE_ID}`);
    expect(processor.registry.get(BASE_ID)).toBe(held);
  });

  test("a catalog added once cannot be added again", () => {
    const processor = new MessageProcessor({ catalogs: [baseCatalog()] });
    processor.addCatalog(lateCatalog());

    const err = catchError(() => processor.addCatalog(lateCatalog()));
    expect(err instanceof A2uiCatalogError).toBe(true);
  });

  test("a malformed catalog document is refused with CatalogError and nothing is added", () => {
    const processor = new MessageProcessor({ catalogs: [baseCatalog()] });

    const err = catchError(() =>
      processor.addCatalog(Catalog.fromJson({ protocolVersion: "1.0", components: {} })),
    );

    expect(err instanceof A2uiCatalogError).toBe(true);
    expect((err as A2uiCatalogError).code).toBe("CATALOG_INVALID");
    expect(processor.registry.list().map((c) => c.catalogId)).toEqual([BASE_ID]);
  });

  test("getRendererCapabilities lists the added catalog after the held ones", () => {
    const processor = new MessageProcessor({ catalogs: [baseCatalog()] });
    processor.addCatalog(lateCatalog());

    expect(processor.getRendererCapabilities()).toEqual({
      "1.0": { supportedCatalogIds: [BASE_ID, LATE_ID] },
    });
  });

  test("a catalog registered on the registry directly stays visible to every surface", () => {
    const registry = new CatalogRegistry();
    registry.register(baseCatalog());
    const processor = new MessageProcessor({ registry });
    processor.processMessages([
      { version: "1.0", createSurface: { surfaceId: "s_early", catalogId: BASE_ID } },
    ]);
    registry.register(lateCatalog());

    processor.processMessages([gaugeOn("s_early")]);

    expect(processor.getSurface("s_early")!.components.get("root")?.type).toBe("Gauge");
  });
});

describe("functions of a catalog added after a surface was created", () => {
  const LATE_CALL = { "@call": "late", catalogId: LATE_ID };
  const NOT_FOUND = `Catalog not found: ${LATE_ID}`;

  function fn(
    name: string,
    execute: FunctionImplementation["execute"],
  ): FunctionImplementation {
    return {
      name,
      returnType: "any",
      allowedCallers: "rendererOrAgent",
      requiresUserActivation: false,
      execute,
    };
  }

  function functionCatalog(catalogId: string, names: readonly string[]): Catalog {
    return Catalog.fromJson({
      catalogId,
      protocolVersion: "1.0",
      components: {
        Label: {
          type: "object",
          properties: {
            component: { const: "Label" },
            text: { $ref: "common_types.json#/$defs/DynamicString" },
          },
        },
      },
      functions: Object.fromEntries(
        names.map((name) => [
          name,
          {
            type: "object",
            properties: { args: { type: "object" } },
            allowedCallers: "rendererOrAgent",
          },
        ]),
      ),
    });
  }

  /** `s_early` exists before the late catalog is added, `s_after` is created after it. */
  function setup(options: Partial<MessageProcessorOptions> = {}) {
    const errors: RendererErrorEnvelope[] = [];
    const outbound: OutboundRpcMessage[] = [];
    const seen = { lateRuns: 0, duringPause: () => {} };
    const functionRegistry = FunctionRegistry.withBasicV1();
    functionRegistry.registerCatalog(BASE_ID, [
      fn("echo", (args) => args["value"]),
      fn("pause", async () => {
        await Promise.resolve();
        seen.duringPause();
        return "paused";
      }),
    ]);
    functionRegistry.registerCatalog(LATE_ID, [
      fn("late", () => {
        seen.lateRuns += 1;
        return "late value";
      }),
      fn("lateEcho", (args) => args["value"]),
    ]);
    const processor = new MessageProcessor({
      catalogs: [functionCatalog(BASE_ID, ["echo", "pause"])],
      functionRegistry,
      onError: (envelope) => errors.push(envelope),
      onOutbound: (envelope) => outbound.push(envelope),
      ...options,
    });
    const create = (surfaceId: string) =>
      processor.processMessages([
        { version: "1.0", createSurface: { surfaceId, catalogId: BASE_ID } },
      ]);
    create("s_early");
    processor.addCatalog(functionCatalog(LATE_ID, ["late", "lateEcho"]));
    create("s_after");
    return { processor, errors, outbound, seen, create };
  }

  function act(processor: MessageProcessor, surfaceId: string, actionPayload: unknown) {
    return processor.dispatchAction({
      surfaceId,
      sourceComponentId: "root",
      actionPayload,
    });
  }

  test("an action's functionCall does not run them", async () => {
    const { processor, errors, seen } = setup();

    expect((await act(processor, "s_early", { functionCall: LATE_CALL })).kind).toBe("failed");
    expect(seen.lateRuns).toBe(0);
    expect(errors.map((e) => [e.error.code, e.error.message])).toEqual([
      ["CATALOG_ERROR", NOT_FOUND],
    ]);

    expect(await act(processor, "s_after", { functionCall: LATE_CALL })).toEqual({
      kind: "functionCall",
      value: "late value",
    });
  });

  test("an action's nested arguments, event context and userMessage do not run them", async () => {
    const { processor, seen } = setup({ onAction: () => {} });
    const payloads = [
      { functionCall: { "@call": "echo", args: { value: LATE_CALL } } },
      { event: { name: "save", context: { value: LATE_CALL } } },
      { event: { name: "save", userMessage: LATE_CALL } },
    ];

    for (const payload of payloads) {
      expect((await act(processor, "s_early", payload)).kind).toBe("failed");
    }
    expect(seen.lateRuns).toBe(0);

    for (const payload of payloads) {
      expect((await act(processor, "s_after", payload)).kind).not.toBe("failed");
    }
    expect(seen.lateRuns).toBe(3);
  });

  test("an action keeps its surface's catalogs when the surface is replaced while it runs", async () => {
    const { processor, seen, create } = setup();
    seen.duringPause = () => {
      processor.processMessages([{ version: "1.0", deleteSurface: { surfaceId: "s_early" } }]);
      create("s_early");
    };

    await act(processor, "s_early", {
      functionCall: { "@call": "echo", args: { first: { "@call": "pause" }, value: LATE_CALL } },
    });

    expect(seen.lateRuns).toBe(0);
  });

  test("a binding and a check rule do not run them", () => {
    const { processor, seen } = setup();

    const early = processor.evaluateBinding("s_early", LATE_CALL);
    expect(early.status).toBe("failed");
    expect(early.lastErrorMessage).toBe(NOT_FOUND);
    processor.evaluateCheckRule("s_early", LATE_CALL);
    expect(seen.lateRuns).toBe(0);

    expect(processor.evaluateBinding("s_after", LATE_CALL).value).toBe("late value");
  });

  test("a component property does not run them", () => {
    const { processor, seen } = setup({ skipValidation: true });
    const draw = (surfaceId: string) => {
      processor.processMessages([
        {
          version: "1.0",
          updateComponents: {
            surfaceId,
            components: [{ id: "root", component: "Label", text: LATE_CALL }],
          },
        },
      ]);
      const surface = processor.getSurface(surfaceId)!;
      const text = new NodeResolver({ surface, processor }).rootNode!.props["text"];
      return {
        text: (text as { readonly value: unknown } | undefined)?.value,
        evaluate: () =>
          evaluateSurfaceComponents(surface, {
            catalogRegistry: processor.registry,
            functionRegistry: processor.functionRegistry,
          }).get("root")?.properties["text"],
      };
    };

    const early = draw("s_early");
    expect(early.text).not.toBe("late value");
    expect(seen.lateRuns).toBe(0);
    expect((catchError(early.evaluate) as Error).message).toBe(NOT_FOUND);
    expect(seen.lateRuns).toBe(0);

    const after = draw("s_after");
    expect(after.text).toBe("late value");
    expect(after.evaluate()).toBe("late value");
  });

  test("callRendererFunction runs the one it names, and no other on the earlier surface", async () => {
    const { processor, outbound, seen } = setup();
    const call = async (callFunction: Record<string, unknown>) => {
      await processor.rpc.handleCallRendererFunction({
        functionCallId: `call-${outbound.length}`,
        surfaceId: "s_early",
        callFunction,
      } as never);
      const last = outbound[outbound.length - 1]!;
      return "rendererFunctionResponse" in last ? last.rendererFunctionResponse : undefined;
    };

    expect((await call(LATE_CALL))?.value).toBe("late value");
    // The catalog of the call itself stays usable in its arguments.
    expect(
      (await call({ "@call": "lateEcho", catalogId: LATE_ID, args: { value: LATE_CALL } }))?.value,
    ).toBe("late value");
    expect(seen.lateRuns).toBe(2);

    const nested = await call({ "@call": "echo", catalogId: BASE_ID, args: { value: LATE_CALL } });
    expect(nested?.error).toEqual({ code: "EXECUTION_ERROR", message: NOT_FOUND });
    expect(seen.lateRuns).toBe(2);
  });
});
