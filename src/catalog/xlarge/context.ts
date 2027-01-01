/**
 * Renderer-side state shared by the xlarge catalog components.
 *
 * xlarge's `Field` has no data-model binding for what a person types: the
 * values live in the client until the enclosing `Form` sends them. A `Form`
 * therefore provides a draft that its `Field`s read and write; nothing is
 * written into the surface data model.
 */

import { workspaceClock, type LocalInstant } from "./time_zone";
import { context, platform, signal, type Signal } from "nsh";
import type { TimerSeam } from "../../core/rpc";
import { unwrapBinding } from "../../renderer/A2uiSurface";
import { announce } from "../../renderer/accessibility";
import {
  SHOW_CODES,
  missingRequired,
  type FieldSpec,
  type Guard,
  type PreviewBody,
  type Translate,
} from "./model";

/** A `when`/`unless` property as `guardShown` reads it: unset, or its bound value. */
export function readGuard(raw: unknown): Guard {
  return raw === undefined ? undefined : { value: unwrapBinding(raw) };
}

export type NumberInput = "money" | "decimal" | "number";

export interface NumberEdit {
  change(text: string): void;
  read(): { value: string | null } | { error: string };
}

interface NumberFieldEdit {
  readonly edit: NumberEdit;
  /** The box it was typed in: another of the same name starts its own. */
  readonly node: object;
  readonly input: NumberInput;
  readonly dispose?: () => void;
}

export function isNumberInput(input: unknown): input is NumberInput {
  return input === "money" || input === "decimal" || input === "number";
}

/** The draft a `Form` holds for the fields drawn inside it. */
export interface FormDraft {
  /** Field name → what the person typed or chose. */
  readonly values: Signal<Readonly<Record<string, unknown>>>;
  /** Field name → the message shown under a refused field. */
  readonly errors: Signal<Readonly<Record<string, string>>>;
  /** The action the enclosing Form submits, when one is named. */
  readonly submit?: string;
  /** Edits stay here while a wizard shows another page. */
  readonly numbers: ReadonlyMap<string, NumberFieldEdit>;
  /** Only typing and scanning pass an edit. Other writes replace it. */
  set(name: string, value: unknown, number?: NumberFieldEdit): void;
  remove(name: string): void;
  /** Empties the draft and its errors (after a successful send). */
  reset(): void;
}

/** Creates an empty draft, sending the Form submit when one is named. */
export function createFormDraft(submit?: string): FormDraft {
  const values = signal<Readonly<Record<string, unknown>>>({});
  const errors = signal<Readonly<Record<string, string>>>({});
  const numbers = new Map<string, NumberFieldEdit>();

  function forget(name: string): void {
    numbers.get(name)?.dispose?.();
    numbers.delete(name);
  }

  function without<T>(prev: Readonly<Record<string, T>>, name: string) {
    if (!(name in prev)) return prev;
    const next = { ...prev };
    delete next[name];
    return next;
  }

  return {
    values,
    errors,
    numbers,
    ...(submit !== undefined ? { submit } : {}),
    set(name, value, number) {
      if (numbers.get(name) !== number) forget(name);
      if (number !== undefined) numbers.set(name, number);
      values.update((prev) => ({ ...prev, [name]: value }));
      if (errors()[name] !== undefined) {
        errors.update((prev) => without(prev, name));
      }
    },
    remove(name) {
      forget(name);
      values.update((prev) => without(prev, name));
      errors.update((prev) => without(prev, name));
    },
    reset() {
      for (const name of numbers.keys()) forget(name);
      values.set({});
      errors.set({});
    },
  };
}

/** Read once per check. An edited blank must not bring back the default. */
export function checkFields(
  draft: FormDraft,
  fields: readonly FieldSpec[],
  requiredMessage: string,
) {
  const values = { ...draft.values() };
  const errors: Record<string, string> = Object.create(null);
  const names = new Set(fields.map((field) => field.name));
  for (const name of names) {
    const number = draft.numbers.get(name);
    if (number === undefined) continue;
    const result = number.edit.read();
    if ("error" in result) {
      errors[name] = result.error;
    } else {
      values[name] = result.value;
    }
  }
  const checked = fields.map((field) =>
    draft.numbers.has(field.name) ? { ...field, fallback: undefined } : field,
  );
  for (const name of missingRequired(checked, values)) {
    errors[name] ??= requiredMessage;
  }
  draft.errors.set(errors);
  return Object.keys(errors).length === 0 ? { fields: checked, values } : undefined;
}

/** The draft of the nearest enclosing `Form`, if any. */
export const FormDraftContext = context<FormDraft | undefined>(undefined);

/** What a `Field` with `input: "file"` asks its host to pick and send. */
export interface FileUploadRequest {
  /** The field's `accept` as the surface gave it; absent when it did not. */
  readonly accept?: string;
  /** The field's `retention` as the surface gave it; absent when it did not. */
  readonly retention?: string;
}

/** The attachment a host `upload` option answered. */
export interface UploadedFile {
  /** The attachment id put in the draft. */
  readonly id: string;
  /** The file name shown muted beside the field. */
  readonly name: string;
}

/**
 * Picks and sends one file for a `Field` with `input: "file"`, as the xlarge
 * web client does: the bytes go up when the file is chosen, not at submit.
 * Answers `{ id, name }` to put the id in the draft and show the name, or
 * `null` when the person cancelled (the draft stays empty, nothing shows).
 * A rejection becomes that field's error (`file.failed`).
 */
export type UploadFile = (
  request: FileUploadRequest,
) => Promise<UploadedFile | null>;

/** What a `Field` with the literal `scan: true` asks its host for. */
export interface ScanRequest {
  /** Aborted when the person cancels the scan or the field unmounts. */
  readonly signal: AbortSignal;
}

/**
 * Scans one code for a `Field` with `scan: true`, as the xlarge web client
 * does with its camera: the host owns the camera and the decoding, so the
 * catalog imports none. Answers the scanned text, or `null` when the person
 * cancelled. A rejection means no camera was available (`shell.text.no_camera`).
 */
export type ScanCode = (request: ScanRequest) => Promise<string | null>;

/** Options every xlarge renderer reads. */
export interface XlargeRendererOptions {
  /** Turns xlarge's i18n codes into words. Default: shows the code. */
  readonly translate?: Translate;
  /** IANA zone for displaying instants. List supported zones in the host's nsh.json timeZones. */
  readonly timeZone?: string;
  /** The message under an empty required field. Default: `"Required"`. */
  readonly requiredMessage?: string;
  /** What an empty table says. Default: `"No rows"`. */
  readonly emptyMessage?: string;
  /** The placeholder of a table's search box. Default: `"Search"`. */
  readonly searchPlaceholder?: string;
  /** The label of a table's button that asks for another page. Default: `"More"`. */
  readonly moreLabel?: string;
  /** The label of a dialog form's cancel button. Default: `"Cancel"`. */
  readonly cancelLabel?: string;
  /** The label of a `Refusal` without `backLabel`. Default: `"Back"`. */
  readonly backLabel?: string;
  /** The name of a toast's close button. Default: `"Dismiss"`. */
  readonly dismissLabel?: string;
  /**
   * How long a `Toast` shows before it passes, in milliseconds; `0` keeps it
   * until it is dismissed. Default: `5000`.
   */
  readonly toastMs?: number;
  /**
   * Schedules a `Toast`'s passing after `toastMs` (the core `TimerSeam`), so
   * a test can advance time instead of sleeping. Default: the global
   * `setTimeout` / `clearTimeout`.
   */
  readonly timers?: TimerSeam;
  /** What a `Button` with `confirm` asks. Default: `"Are you sure?"`. */
  readonly confirmQuestion?: string;
  /** The yes button of a `Confirm` without `confirmLabel`. Default: `"Confirm"`. */
  readonly confirmLabel?: string;
  /** A `Wizard`'s button to the next page. Default: `"Next"`. */
  readonly nextLabel?: string;
  /** An `Arrange`'s add button without `addLabel`. Default: `"Add"`. */
  readonly addLabel?: string;
  /** An `Arrange`'s button that restores the order. Default: `"Reset"`. */
  readonly resetLabel?: string;
  /** An `Arrange` item's move-up button. Default: `"Move up"`. */
  readonly moveUpLabel?: string;
  /** An `Arrange` item's move-down button. Default: `"Move down"`. */
  readonly moveDownLabel?: string;
  /** An `Arrange` item's shown toggle. Default: `"Shown"`. */
  readonly shownLabel?: string;
  /** A removable `Arrange` item's remove button. Default: `"Remove"`. */
  readonly removeLabel?: string;
  /**
   * What an `Arrange` announces after a move or an add, with `{name}`,
   * `{at}` and `{count}` filled. Default: `"{name} moved to {at} of {count}"`.
   */
  readonly movedText?: string;
  /**
   * Says a message to assistive technology. Default: `announce()` from
   * `src/renderer/accessibility.ts` (`nsh`'s).
   */
  readonly announce?: (message: string) => void;
  /**
   * The record the last action this screen sent was answered with, while the
   * screen is open (xlarge's `answer()`): what a `Steps` draws. An A2UI 1.0
   * event carries no answer back, so the host that sends it and reads the
   * reply holds it; pass a signal's reader so a new answer redraws. Default:
   * none, so a `Steps` draws nothing.
   */
  readonly answer?: () => Readonly<Record<string, unknown>> | null | undefined;
  /**
   * Makes the `idempotencyKey` a `once` form adds to its submit context. The
   * form reuses one key until the host accepts a send. Default: a random key.
   */
  readonly newIdempotencyKey?: () => string;
  /**
   * Draws a `Preview`: asked with its `action` (xlarge's
   * `export:<screen>?shape=...`, never sent as an event) and the named draft
   * values (`{ draft, about }`), it answers the URL or data URI of the drawn
   * page, or `undefined` for none. A rejection says `preview.failed`.
   * Default: none, so a `Preview` lists the named draft values.
   */
  readonly preview?: (action: string, body: PreviewBody) => Promise<string | undefined>;
  /**
   * How long after the last change to a `Preview`'s draft it asks `preview`,
   * in milliseconds. Default: `600`, as xlarge's client.
   */
  readonly previewPauseMs?: number;
  /**
   * The host draws in a terminal: a `Chart` shows its table instead of a
   * drawing. Default: `platform.idiom === "terminal"`.
   */
  readonly terminal?: boolean;
  /** A `Calendar`'s weekday heads, Monday first (seven). Default: English. */
  readonly weekdayLabels?: readonly string[];
  /** A `Calendar`'s month names, January first (twelve). Default: English. */
  readonly monthLabels?: readonly string[];
  /**
   * Turns an attachment id an `Image` holds into the URL of its picture
   * (xlarge serves `/api/v1/files/<id>` with the session). The result is
   * still checked against unsafe schemes. Default: none, so a bare id draws
   * the named placeholder.
   */
  readonly fileUrl?: (id: string) => string | undefined;
  /**
   * Approves the initial HTTP(S) URL of an Image or QrCode, including URLs
   * returned by fileUrl. By default only host-resolved attachments can use
   * the network. Keep network and redirect grants narrow in the runtime.
   */
  readonly allowRemoteImage?: (url: URL) => boolean;
  /**
   * The xlarge server origin, such as `https://app.xlarge.test`. A `/` path
   * in a `Form` answer (`answer`) is shown as this origin plus the path, as
   * xlarge web client shows a portal link; without it the path is shown as
   * it came. Sits beside `fileUrl`, the seam that reads an attachment back.
   */
  readonly serverOrigin?: string;
  /**
   * Picks and sends the file a `Field` with `input: "file"` asks for. Asked
   * with the field's `accept` and `retention` as the surface gave them (an
   * absent one is not invented), it answers the attachment `{ id, name }`
   * or `null` when the person cancelled. The host owns the picker (Native
   * Shell's own) and the sending, so the catalog imports none. A
   * rejection shows `file.failed` beside the field. Default: none, so a
   * `file` field draws the text box as before. Sits beside `fileUrl`, the
   * seam that reads an attachment back.
   */
  readonly upload?: UploadFile;
  /**
   * Scans one code for a `Field` with the literal `scan: true`, as the
   * xlarge web client does with its camera. The host owns the camera and
   * the decoding, so the catalog imports none: it is asked with a signal
   * that a Cancel or unmount aborts, and answers the scanned text or
   * `null` when the person cancelled. A rejection shows
   * `shell.text.no_camera` beside the field. Default: none, so a `scan`
   * field draws as before (no camera).
   */
  readonly scan?: ScanCode;
  /**
   * Starts on the first edit of a number field or decimal grid cell.
   * The host receives each change and returns a value or a ready-to-show
   * message on read. Without this option the renderer sends the typed text.
   */
  readonly numberEdit?: (input: NumberInput) => NumberEdit;
  /**
   * Opens a link the host can resolve: an `otpauth:` link in the app that
   * holds it (a `QrCode` "open in app" button), or a linked phrase in a flag
   * `Field` label. A path that starts with `/` is passed exactly as the
   * surface gave it for the host to resolve; a phrase whose href has an unsafe
   * scheme, or a field without this option, draws as plain text. Default:
   * none, so no open button is offered and no flag phrase is a link.
   */
  readonly openUrl?: (url: string) => void;
  /**
   * Opens the whole article a `Field` with a non-empty `article` names, from
   * the `shell.info.more` button of its info panel. Asked with the article id
   * exactly as the surface gave it; the host owns the article and its page.
   * Default: none, so the panel shows the first paragraph and no more button.
   */
  readonly openArticle?: (id: string) => void;
  /** The words after a `Metric`'s change percent. Default: `"vs before"`. */
  readonly againstBeforeLabel?: string;
  /** A `QrCode`'s name and caption without `label`. Default: `"QR code"`. */
  readonly qrLabel?: string;
  /** A `QrCode`'s button that opens its link in an app. Default: `"Open in app"`. */
  readonly openInAppLabel?: string;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** `XlargeRendererOptions` with every default filled in. */
export interface ResolvedXlargeOptions {
  readonly translate: Translate;
  readonly localInstant?: LocalInstant;
  readonly requiredMessage: string;
  readonly emptyMessage: string;
  readonly searchPlaceholder: string;
  readonly moreLabel: string;
  readonly cancelLabel: string;
  readonly backLabel: string;
  readonly dismissLabel: string;
  readonly toastMs: number;
  readonly timers: TimerSeam;
  readonly confirmQuestion: string;
  readonly confirmLabel: string;
  readonly nextLabel: string;
  readonly addLabel: string;
  readonly resetLabel: string;
  readonly moveUpLabel: string;
  readonly moveDownLabel: string;
  readonly shownLabel: string;
  readonly removeLabel: string;
  readonly movedText: string;
  readonly announce: (message: string) => void;
  readonly answer: (() => Readonly<Record<string, unknown>> | null | undefined) | undefined;
  readonly newIdempotencyKey: () => string;
  readonly preview: ((action: string, body: PreviewBody) => Promise<string | undefined>) | undefined;
  readonly previewPauseMs: number;
  readonly terminal: boolean;
  readonly weekdayLabels: readonly string[];
  readonly monthLabels: readonly string[];
  readonly allowRemoteImage: XlargeRendererOptions["allowRemoteImage"];
  readonly fileUrl: ((id: string) => string | undefined) | undefined;
  readonly serverOrigin: string | undefined;
  readonly upload: UploadFile | undefined;
  readonly scan: ScanCode | undefined;
  readonly numberEdit: XlargeRendererOptions["numberEdit"];
  readonly openUrl: ((url: string) => void) | undefined;
  readonly openArticle: ((id: string) => void) | undefined;
  readonly againstBeforeLabel: string;
  readonly qrLabel: string;
  readonly openInAppLabel: string;
}

let keySequence = 0;

/** A random key for a `once` form when the host injects no `newIdempotencyKey`. */
function randomIdempotencyKey(): string {
  keySequence += 1;
  return `once-${Date.now().toString(36)}-${keySequence.toString(36)}-${Math.random().toString(36).slice(2)}`;
}

const GLOBAL_TIMERS: TimerSeam = {
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) =>
    globalThis.clearTimeout(handle as ReturnType<typeof globalThis.setTimeout>),
};

/** Fills in the defaults of `XlargeRendererOptions`. */
export function resolveXlargeOptions(
  options: XlargeRendererOptions = {},
): ResolvedXlargeOptions {
  return {
    translate: options.translate ?? SHOW_CODES,
    localInstant: workspaceClock(options.timeZone),
    requiredMessage: options.requiredMessage ?? "Required",
    emptyMessage: options.emptyMessage ?? "No rows",
    searchPlaceholder: options.searchPlaceholder ?? "Search",
    moreLabel: options.moreLabel ?? "More",
    cancelLabel: options.cancelLabel ?? "Cancel",
    backLabel: options.backLabel ?? "Back",
    dismissLabel: options.dismissLabel ?? "Dismiss",
    toastMs:
      options.toastMs !== undefined && Number.isFinite(options.toastMs) && options.toastMs >= 0
        ? options.toastMs
        : 5000,
    timers: options.timers ?? GLOBAL_TIMERS,
    confirmQuestion: options.confirmQuestion ?? "Are you sure?",
    confirmLabel: options.confirmLabel ?? "Confirm",
    nextLabel: options.nextLabel ?? "Next",
    addLabel: options.addLabel ?? "Add",
    resetLabel: options.resetLabel ?? "Reset",
    moveUpLabel: options.moveUpLabel ?? "Move up",
    moveDownLabel: options.moveDownLabel ?? "Move down",
    shownLabel: options.shownLabel ?? "Shown",
    removeLabel: options.removeLabel ?? "Remove",
    movedText: options.movedText ?? "{name} moved to {at} of {count}",
    announce: options.announce ?? announce,
    answer: options.answer,
    newIdempotencyKey: options.newIdempotencyKey ?? randomIdempotencyKey,
    preview: options.preview,
    previewPauseMs:
      options.previewPauseMs !== undefined &&
      Number.isFinite(options.previewPauseMs) &&
      options.previewPauseMs >= 0
        ? options.previewPauseMs
        : 600,
    terminal: options.terminal ?? platform.idiom === "terminal",
    weekdayLabels: options.weekdayLabels?.length === 7 ? options.weekdayLabels : WEEKDAYS,
    monthLabels: options.monthLabels?.length === 12 ? options.monthLabels : MONTHS,
    fileUrl: options.fileUrl,
    allowRemoteImage: options.allowRemoteImage,
    serverOrigin: options.serverOrigin,
    upload: options.upload,
    scan: options.scan,
    numberEdit: options.numberEdit,
    openUrl: options.openUrl,
    openArticle: options.openArticle,
    againstBeforeLabel: options.againstBeforeLabel ?? "vs before",
    qrLabel: options.qrLabel ?? "QR code",
    openInAppLabel: options.openInAppLabel ?? "Open in app",
  };
}
