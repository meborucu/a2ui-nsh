/**
 * Headless `nsh test` harness for the xlarge catalog renderers.
 *
 * `host.params`:
 * - `catalog`: xlarge's A2UI 1.0 catalog definition (`tech.yerly.xlarge/v1`);
 * - `messages`: the A2UI messages to process at startup;
 * - `timeZone`: optional workspace IANA zone;
 * - `translations`: optional i18n code → words map (missing codes show as-is);
 * - `strictMode`: optional, validates every message strictly;
 * - `skipValidation`: optional, skips schema validation (for a renderer tested
 *   with a value the catalog schema refuses).
 * - `toastMs`: optional, how long a `Toast` shows (the renderer option);
 * - `manualTimers`: optional, Toast and Field suggestion timers run on a manual
 *   clock (the `timers` renderer option) that `a2ui.advance` (milliseconds)
 *   moves;
 * - `terminal`: optional, draws as a terminal host would (the renderer option);
 * - `fileBase`: optional, an `Image`'s attachment id is drawn from
 *   `fileBase + encodeURIComponent(id)` (the `fileUrl` renderer option);
 * - `openLinks`: optional, a `QrCode`'s "open in app" button posts
 *   `a2ui.openUrl` (the `openUrl` renderer option);
 * - `upload`: optional, a `Field` with `input: "file"` posts
 *   `a2ui.upload` with `{ accept, retention }` and waits; `a2ui.uploadAnswer`
 *   with `{ value: { id, name } }` puts that id in the draft, `{ value: null }`
 *   cancels, and `{ fails: true }` rejects (the `upload` renderer option);
 * - `scan`: optional, a `Field` with `scan: true` posts `a2ui.scan` and
 *   waits; `a2ui.scanAnswer` with `{ value: "code" }` fills the draft,
 *   `{ value: null }` cancels, and `{ fails: true }` rejects (the `scan`
 *   renderer option);
 * - `numberEdit`: optional, maps typed text to a value or error.
 * - `againstBeforeLabel`: optional, the words after a `Metric`'s change;
 * - `openArticle`: optional, a `Field` article panel More button posts
 *   `a2ui.openArticle` with `{ id }` (the `openArticle` renderer option);
 * - `answer`: optional, the record the last action was answered with (the
 *   `answer` renderer option); `a2ui.answer` replaces it while open;
 * - `idempotencyKeys`: optional, the keys a `once` form hands to its
 *   `newIdempotencyKey` option, in order (the renderer option);
 * - `refuseActions`: optional, the host refuses every action (`true`) or the
 *   named ones (a list), posting `a2ui.refusedAction` and failing the dispatch;
 * - `previewBase`: optional, a `Preview` posts `a2ui.preview` with its action
 *   and body and draws `previewBase + encodeURIComponent(action)` (the
 *   `preview` renderer option); with `previewFails` the ask is refused;
 *   `previewPauseMs` is how long after the last change it asks.
 *
 * What a renderer announces (`announce`) is posted as `a2ui.announce`.
 *
 * Reports outbound actions and errors via `host.post("a2ui.*", ...)`, and
 * answers `a2ui.readData` with the surface data at a path.
 */

import { Scroll, host, mount, signal, type JSX } from "nsh";
import { Catalog, buildV10BasicCatalogDocument } from "../../core/catalog";
import type { TimerSeam } from "../../core/rpc";
import { FunctionRegistry } from "../../core/functions";
import { A2uiStore } from "../../store/surface_store";
import { A2uiSurface } from "../../renderer/A2uiSurface";
import { createBasicCatalogRegistry } from "../basic";
import { registerXlargeCatalogComponents } from "./index";

function safePost(name: string, data: unknown): void {
  if (!host.available()) {
    return;
  }
  try {
    host.post(name, data);
  } catch {
    // The host may not list this channel.
  }
}

/** A timer seam whose time moves only when `advance` is called. */
function manualTimers(): TimerSeam & { advance(ms: number): void } {
  let now = 0;
  let nextId = 1;
  const pending = new Map<number, { at: number; run: () => void }>();
  return {
    setTimeout(run, ms) {
      const id = nextId++;
      pending.set(id, { at: now + Math.max(0, ms), run });
      return id;
    },
    clearTimeout(handle) {
      pending.delete(handle as number);
    },
    advance(ms) {
      const until = now + Math.max(0, ms);
      for (;;) {
        let dueId: number | undefined;
        let dueAt = Infinity;
        for (const [id, timer] of pending) {
          if (timer.at <= until && timer.at < dueAt) {
            dueId = id;
            dueAt = timer.at;
          }
        }
        if (dueId === undefined) {
          break;
        }
        const due = pending.get(dueId)!;
        pending.delete(dueId);
        now = due.at;
        due.run();
      }
      now = until;
    },
  };
}

function XlargeHarnessApp(): JSX.Element {
  const params = host.params ?? {};
  const translations =
    typeof params["translations"] === "object" && params["translations"] !== null
      ? (params["translations"] as Record<string, string>)
      : {};

  const catalogs: Catalog[] = [Catalog.fromJson(buildV10BasicCatalogDocument())];
  if (params["catalog"] !== undefined) {
    catalogs.push(Catalog.fromJson(params["catalog"]));
  }

  const asRecord = (value: unknown): Record<string, unknown> | null =>
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  const pendingUploads: Array<{
    resolve: (file: { readonly id: string; readonly name: string } | null) => void;
    reject: (reason: unknown) => void;
  }> = [];
  host.on("a2ui.uploadAnswer", (payload) => {
    const next = pendingUploads.shift();
    if (next === undefined) {
      return;
    }
    const answer = asRecord(payload);
    if (answer !== null && answer["fails"] === true) {
      next.reject(new Error("upload refused by the test host"));
      return;
    }
    const file = answer !== null ? asRecord(answer["value"]) : null;
    next.resolve(
      file !== null && typeof file["id"] === "string" && typeof file["name"] === "string"
        ? { id: file["id"], name: file["name"] }
        : null,
    );
  });
  const pendingScans: Array<{
    resolve: (code: string | null) => void;
    reject: (reason: unknown) => void;
  }> = [];
  host.on("a2ui.scanAnswer", (payload) => {
    const next = pendingScans.shift();
    if (next === undefined) {
      return;
    }
    const settled = asRecord(payload);
    if (settled !== null && settled["fails"] === true) {
      next.reject(new Error("scan refused by the test host"));
      return;
    }
    const value = settled !== null ? settled["value"] : null;
    next.resolve(typeof value === "string" ? value : null);
  });
  const answer = signal<Record<string, unknown> | null>(asRecord(params["answer"]));
  host.on("a2ui.answer", (payload) => answer.set(asRecord(payload)));
  const previewBase = params["previewBase"];
  const idempotencyKeys = Array.isArray(params["idempotencyKeys"])
    ? [...params["idempotencyKeys"]]
    : undefined;
  let keyFallback = 0;
  const newIdempotencyKey =
    idempotencyKeys === undefined
      ? undefined
      : () => {
          const next = idempotencyKeys.shift();
          if (typeof next === "string") {
            return next;
          }
          keyFallback += 1;
          return "key-" + keyFallback;
        };
  const refuseActions = params["refuseActions"];
  const refusesAction = (name: string): boolean =>
    refuseActions === true ||
    (Array.isArray(refuseActions) && refuseActions.includes(name));
  const timers = params["manualTimers"] === true ? manualTimers() : undefined;
  if (timers !== undefined) {
    host.on("a2ui.advance", (payload) => timers.advance(typeof payload === "number" ? payload : 0));
  }

  const numbers = asRecord(params["numberEdit"]);
  const registry = createBasicCatalogRegistry();
  registerXlargeCatalogComponents(registry, {
    answer: () => answer(),
    preview:
      typeof previewBase === "string"
        ? (action, body) => {
            safePost("a2ui.preview", { action, body });
            return params["previewFails"] === true
              ? Promise.reject(new Error("refused"))
              : Promise.resolve(`${previewBase}${encodeURIComponent(action)}`);
          }
        : undefined,
    newIdempotencyKey,
    previewPauseMs: typeof params["previewPauseMs"] === "number" ? params["previewPauseMs"] : undefined,
    timeZone: typeof params["timeZone"] === "string" ? params["timeZone"] : undefined,
    translate: (code) => translations[code] ?? code,
    toastMs: typeof params["toastMs"] === "number" ? params["toastMs"] : undefined,
    timers,
    terminal: typeof params["terminal"] === "boolean" ? params["terminal"] : undefined,
    fileUrl:
      typeof params["fileBase"] === "string"
        ? (id) => `${params["fileBase"] as string}${encodeURIComponent(id)}`
        : undefined,
    openUrl: params["openLinks"] === true ? (url) => safePost("a2ui.openUrl", { url }) : undefined,
    openArticle:
      params["openArticle"] === true
        ? (id) => safePost("a2ui.openArticle", { id })
        : undefined,
    upload:
      params["upload"] === true
        ? (request) => {
            safePost("a2ui.upload", request);
            return new Promise<{ id: string; name: string } | null>((resolve, reject) => {
              pendingUploads.push({ resolve, reject });
            });
          }
        : undefined,
    scan:
      params["scan"] === true
        ? (request) => {
            safePost("a2ui.scan", {});
            request.signal.addEventListener("abort", () => safePost("a2ui.scanAborted", {}));
            return new Promise<string | null>((resolve, reject) => {
              pendingScans.push({ resolve, reject });
            });
          }
        : undefined,
    numberEdit: numbers === null ? undefined : (input) => {
      safePost("a2ui.numberEdit", { input });
      let text = "";
      return {
        change(value) {
          text = value;
          safePost("a2ui.numberEdit", { change: text });
        },
        read() {
          safePost("a2ui.numberEdit", { read: text });
          const result = asRecord(numbers[text]);
          if (typeof result?.["error"] === "string") return { error: result["error"] };
          const value = result?.["value"];
          return { value: typeof value === "string" || value === null ? value : text };
        },
      };
    },
    againstBeforeLabel:
      typeof params["againstBeforeLabel"] === "string" ? params["againstBeforeLabel"] : undefined,
    announce: (message) => safePost("a2ui.announce", { message }),
  });

  let settle: ((accepted: boolean) => void) | undefined;
  host.on("a2ui.settle", (value) => settle?.(value === true));
  const store = new A2uiStore({
    catalogs,
    functionRegistry: FunctionRegistry.withBasicV1(),
    strictMode: params["strictMode"] === true,
    skipValidation: params["skipValidation"] === true,
    nowIso: () => "2026-11-23T00:00:00.000Z",
    onAction: params["noHandler"] === true ? undefined : (envelope) => {
      if (refusesAction(envelope.action.name)) {
        safePost("a2ui.refusedAction", envelope);
        throw new Error("action refused by the test host");
      }
      safePost("a2ui.action", envelope);
      if (params["reject"] === envelope.action.name) {
        return Promise.reject(new Error("delivery failed"));
      }
      if (params["defer"] === envelope.action.name) {
        return new Promise<boolean>((resolve) => { settle = resolve; });
      }
    },
    onError: (envelope) => safePost("a2ui.error", envelope),
  });

  const handle = (payload: unknown): void => {
    try {
      store.processMessages(payload);
    } catch (err) {
      safePost("a2ui.exception", {
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  if (params["messages"] !== undefined) {
    handle(params["messages"]);
  }
  host.on("a2ui.message", handle);
  host.on("a2ui.readData", (payload) => {
    const req = (payload ?? {}) as { surfaceId?: string; path?: string };
    const surface = req.surfaceId ? store.getSurface(req.surfaceId) : store.surfaces()[0];
    const path = typeof req.path === "string" ? req.path : "/";
    safePost("a2ui.data", {
      path,
      value: surface ? surface.surface.dataModel.get(path) : undefined,
    });
  });

  return (
    <Scroll class="flex-1 bg-background" contentClass="p-4">
      <Each of={store.surfaces()} key={(s) => s.surfaceId}>
        {(surface) => <A2uiSurface store={surface()} registry={registry} />}
      </Each>
    </Scroll>
  );
}

mount(XlargeHarnessApp);
