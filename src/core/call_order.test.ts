import { describe, expect, test } from "nsh/test";
import type { DispatchedActionEnvelope } from "./actions";
import { BASIC_CATALOG_V1_ID, Catalog, CatalogRegistry } from "./catalog";
import { FunctionRegistry, formatStringFunction } from "./functions";
import { MessageProcessor } from "./processor";
import type { OutboundRpcMessage } from "./rpc";

// A2UI 1.0 "Envelope Dispatch Ordering": envelopes are dispatched in arrival
// order. A call reads the data as the messages before it left them, never as a
// later message in the same batch will leave them.

const CAT = "order_cat";

interface Fixture {
  readonly processor: MessageProcessor;
  readonly outbound: OutboundRpcMessage[];
  readonly actions: DispatchedActionEnvelope[];
}

function fixture(): Fixture {
  const registry = CatalogRegistry.withBasicV1();
  registry.register(Catalog.fromJson({ catalogId: CAT, protocolVersion: "1.0" }));
  const functions = FunctionRegistry.withBasicV1();
  const common = {
    returnType: "any",
    allowedCallers: "rendererOrAgent",
    requiresUserActivation: false,
  } as const;
  functions.register(CAT, { ...common, name: "echo", execute: (args) => ({ ...args }) });
  functions.register(CAT, {
    ...common,
    name: "later",
    execute: async (args) => args["value"],
  });
  functions.register(CAT, {
    ...common,
    name: "template",
    execute: (args, ctx) => formatStringFunction.execute(args, ctx),
  });
  const outbound: OutboundRpcMessage[] = [];
  const actions: DispatchedActionEnvelope[] = [];
  const processor = new MessageProcessor({
    registry,
    functionRegistry: functions,
    strictMode: false,
    onOutbound: (message) => {
      outbound.push(message);
    },
    onAction: (envelope) => {
      actions.push(envelope);
    },
  });
  processor.processMessages({
    version: "1.0",
    createSurface: {
      surfaceId: "s",
      catalogId: BASIC_CATALOG_V1_ID,
      dataModel: { n: 1 },
    },
  });
  return { processor, outbound, actions };
}

function call(name: string, args: Record<string, unknown>): unknown {
  return {
    version: "1.0",
    callRendererFunction: {
      surfaceId: "s",
      functionCallId: "c1",
      callFunction: { "@call": name, catalogId: CAT, args },
    },
  };
}

function setN(value: number): unknown {
  return { version: "1.0", updateDataModel: { surfaceId: "s", path: "/n", value } };
}

function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function answer(value: unknown): unknown {
  return {
    version: "1.0",
    rendererFunctionResponse: { functionCallId: "c1", value },
  };
}

const N = { "@path": "/n" };

describe("callRendererFunction between two data updates of one batch", () => {
  test("reads every argument from the data the earlier messages left", async () => {
    const f = fixture();
    f.processor.processMessages([
      setN(2),
      call("echo", {
        first: N,
        second: N,
        list: [N, N],
        nested: { "@call": "echo", catalogId: CAT, args: { a: N, b: N } },
      }),
      setN(3),
    ]);
    await settle();
    expect(f.outbound).toEqual([
      answer({ first: 2, second: 2, list: [2, 2], nested: { a: 2, b: 2 } }),
    ]);
  });

  test("runs a function that reads the data itself before the later message", async () => {
    const f = fixture();
    f.processor.processMessages([
      setN(2),
      call("template", { value: "n is ${/n}" }),
      setN(3),
    ]);
    await settle();
    expect(f.outbound).toEqual([answer("n is 2")]);
  });

  test("still waits for an asynchronous argument and answers once", async () => {
    const f = fixture();
    f.processor.processMessages([
      call("echo", {
        first: { "@call": "later", catalogId: CAT, args: { value: N } },
      }),
      setN(3),
    ]);
    expect(f.outbound).toEqual([]);
    await settle();
    expect(f.outbound).toEqual([answer({ first: 1 })]);
  });
});

describe("an event action followed at once by a data update", () => {
  test("sends context and userMessage as they were when it was dispatched", async () => {
    const f = fixture();
    const dispatched = f.processor.dispatchAction({
      surfaceId: "s",
      sourceComponentId: "send",
      actionPayload: {
        event: {
          name: "send",
          context: { first: N, second: N, deep: { list: [N, N] } },
          userMessage: { "@call": "formatString", args: { value: "n is ${/n}" } },
        },
      },
    });
    f.processor.processMessages(setN(2));
    await dispatched;
    expect(f.actions).toHaveLength(1);
    expect(f.actions[0]!.action.context).toEqual({
      first: 1,
      second: 1,
      deep: { list: [1, 1] },
    });
    expect(f.actions[0]!.action.userMessage).toBe("n is 1");
  });
});
