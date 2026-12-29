/**
 * xlarge catalog `Form` (`tech.yerly.xlarge/v1`) on Native Shell.
 *
 * Holds a draft for the `Field`s under it and, on submit:
 *
 * 1. refuses while a required field is empty (the message shows on the field);
 * 2. with `filters: "<tableId>"`, asks that table's `searchAction` again with
 *    its `searchInput` plus what the form holds (spec 008 in xlarge);
 * 3. otherwise sends the `submit` action with what the form holds, plus any
 *    literal `context` the form carries.
 *
 * With `confirm`, a valid submit asks first and only yes sends. A successful
 * send follows `after` with an empty context, as xlarge's `Button` does.
 *
 * With `once: true`, the submit context carries an `idempotencyKey` made by the
 * host (`newIdempotencyKey`, default a random key) and reused until a send is
 * accepted.
 *
 * Both go out as A2UI 1.0 `action` events (`name`, `context`) sourced from the
 * form, through the same dispatcher a Basic Catalog `Button` uses. A `dialog`
 * form is closed behind a button named by its `title` until pressed, and
 * closes again after a send.
 *
 * With `matrix` (xlarge spec 187), a non-empty `matrixField` draft value
 * (default `product`) asks that action after `SUGGEST_PAUSE_MS`, as a `Field`
 * with `suggest` does; the answer rows and columns draw a quantity grid, and a
 * submit adds its non-empty cells as `cells`. A product change clears the grid
 * and its quantities. A refusal says `matrix.failed`.
 *
 * With `variantChoices` (xlarge spec 187), a non-empty `variantField` draft
 * value (default `product`) asks that action with `{ code }` after 250 ms; an
 * answer that is not `direct: true` offers its `variants` rows under
 * `variantLabel` with `variantPrompt`, a refusal named by `variantError` offers
 * its `params.choices`, and submit sends a picked variant code under
 * `variantField`. A new code clears the pick and cancels the earlier ask.
 *
 * With `answer` (a string key), when the host's answer holds a non-empty
 * string under it, the form shows `action.answer_once` and that value once,
 * below the fields, as xlarge does. A `/` path is made absolute with the
 * host's `serverOrigin`; without it it stays the path. Such a form keeps its
 * dialog open and its draft after an accepted send and follows no `after`.
 *
 * The submitted context also carries `version` when the form declares one: a
 * data binding is read at submit time, a literal goes as it is, and an absent
 * or null one adds nothing (`actionContext`). The whole form, dialog opener
 * included, follows `when` and `unless` as `guardShown` says.
 * A dialog opener draws `icon` (a Basic Catalog icon name; others draw none)
 * and `variant: "primary"` as the primary button.
 */

import { Canvas, Path2D, Text, View, cleanup, computed, effect, signal, token, type JSX } from "nsh";
import { Button, Input } from "nsh/base";
import {
  isComponentNode,
  type ComponentNode,
} from "../../core/resolver";
import {
  unwrapBinding,
  unwrapOptionalString,
  type A2uiComponentProps,
} from "../../renderer/A2uiSurface";
import type { A2uiComponentRenderer } from "../../renderer/registry";
import { BASIC_ICON_PATHS } from "../basic/icon_paths";
import { extractChildNodes } from "../basic/layout_helpers";
import {
  AskPanel,
  BUTTON_CLASS,
  BUTTON_FOREGROUND,
  BUTTON_TEXT_CLASS,
  sendXlargeAction,
  sendXlargeActionWithAfter,
} from "./ask";
import {
  FormDraftContext,
  checkFields,
  createFormDraft,
  readGuard,
  type NumberEdit,
  type ResolvedXlargeOptions,
} from "./context";
import { FieldError } from "./FieldError";
import { formAnswerText } from "./form_answer";
import { matrixCells, matrixGrid, type MatrixGrid, type MatrixQuantities } from "./matrix";
import {
  SUGGEST_PAUSE_MS,
  actionContext,
  askStep,
  buttonVariant,
  guardShown,
  heldValues,
  onceContext,
  onceKey,
  type ButtonVariant,
  type FieldSpec,
} from "./model";
import {
  applyVariantPick,
  variantAnswer,
  variantRefusalChoices,
  type VariantChoice,
} from "./variants";

/** The `Field`s drawn under `node`, depth first, not crossing a nested `Form`. */
export function collectFieldSpecs(node: ComponentNode): readonly FieldSpec[] {
  const out: FieldSpec[] = [];
  const visit = (current: ComponentNode, isRoot: boolean): void => {
    if (!isRoot && current.type === "Form") {
      return;
    }
    if (current.type === "Field") {
      const name = current.props["field"];
      if (typeof name === "string" && name.length > 0) {
        const checks = current.props["checks"];
        out.push({
          name,
          required: Array.isArray(checks) && checks.includes("required"),
          fallback: unwrapBinding(current.props["default"]),
          flag: current.props["input"] === "flag",
        });
      }
    }
    for (const value of Object.values(current.props)) {
      if (isComponentNode(value)) {
        visit(value, false);
      } else if (Array.isArray(value)) {
        for (const item of value) {
          if (isComponentNode(item)) {
            visit(item, false);
          }
        }
      }
    }
  };
  visit(node, true);
  return out;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A draft value as text; `undefined` and `null` are empty. */
function draftText(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  return typeof value === "string" ? value : String(value);
}

const PRIMARY_BUTTON =
  "min-h-[44px] flex-row items-center justify-center rounded-(--radius) bg-primary px-4 py-2 hover:opacity-90 active:opacity-80 disabled:opacity-50 focus-visible:outline-2";
const SECONDARY_BUTTON =
  "min-h-[44px] flex-row items-center justify-center rounded-(--radius) border border-border bg-secondary px-4 py-2 hover:bg-muted active:opacity-80 disabled:opacity-50 focus-visible:outline-2";

const ICON_SIZE = 18;
const ICON_VIEWBOX = 24;
const VARIANT_PAUSE_MS = 250;

export function createXlargeForm(
  options: ResolvedXlargeOptions,
): A2uiComponentRenderer {
  return function XlargeForm(props: A2uiComponentProps): JSX.Element {
    const submitProp = props.bridge.prop("submit");
    const draft = createFormDraft(unwrapOptionalString(submitProp()));

    const childrenProp = props.bridge.prop("children");
    const titleProp = props.bridge.prop("title");
    const submitLabelProp = props.bridge.prop("submitLabel");
    const confirmProp = props.bridge.prop("confirm");
    const afterProp = props.bridge.prop("after");
    const filtersProp = props.bridge.prop("filters");
    const dialogProp = props.bridge.prop("dialog");
    const contextProp = props.bridge.prop("context");
    const rowProp = props.bridge.prop("row");
    const whenProp = props.bridge.prop("when");
    const unlessProp = props.bridge.prop("unless");
    const matrixProp = props.bridge.prop("matrix");
    const matrixFieldProp = props.bridge.prop("matrixField");
    const answerProp = props.bridge.prop("answer");
    const iconProp = props.bridge.prop("icon");
    const variantProp = props.bridge.prop("variant");
    const variantChoicesProp = props.bridge.prop("variantChoices");
    const variantFieldProp = props.bridge.prop("variantField");
    const variantLabelProp = props.bridge.prop("variantLabel");
    const variantPromptProp = props.bridge.prop("variantPrompt");
    const variantErrorProp = props.bridge.prop("variantError");

    const children = computed(() => extractChildNodes(childrenProp()));
    const shown = computed(() => guardShown(readGuard(whenProp()), readGuard(unlessProp())));
    const title = computed(() => {
      const code = unwrapOptionalString(titleProp());
      return code !== undefined ? options.translate(code) : undefined;
    });
    const submitLabel = computed(() =>
      options.translate(unwrapOptionalString(submitLabelProp()) ?? "action.save"),
    );
    const isDialog = computed(() => dialogProp() === true);
    const open = signal(false);
    const showBody = computed(() => !isDialog() || open());
    const asking = signal(false);
    const sending = signal(false);

    // xlarge spec 187: a non-empty product draft asks the matrix action after
    // the same pause a Field suggest uses; its answer draws the quantities.
    const matrixAction = computed(() => unwrapOptionalString(matrixProp()));
    const matrixField = computed(
      () => unwrapOptionalString(matrixFieldProp()) ?? "product",
    );
    const product = computed(() => draftText(draft.values()[matrixField()]));
    const rawAnswer = computed(() => options.answer?.());
    const answerKey = computed(() => unwrapOptionalString(answerProp()));
    const shownAnswer = computed(() =>
      formAnswerText(rawAnswer(), answerKey(), options.serverOrigin),
    );
    const openerVariant = computed<ButtonVariant>(() => {
      const raw = unwrapOptionalString(variantProp());
      return raw === undefined ? "primary" : buttonVariant(raw);
    });
    const openerIcon = computed(() => {
      const name = unwrapOptionalString(iconProp());
      return name !== undefined ? BASIC_ICON_PATHS[name] : undefined;
    });
    const variantAction = computed(() => unwrapOptionalString(variantChoicesProp()));
    const variantField = computed(
      () => unwrapOptionalString(variantFieldProp()) ?? "product",
    );
    const translated = (value: unknown): string | undefined => {
      const code = unwrapOptionalString(value);
      return code !== undefined ? options.translate(code) : undefined;
    };
    const variantLabel = computed(() => translated(variantLabelProp()));
    const variantPrompt = computed(() => translated(variantPromptProp()));
    const variantError = computed(() => unwrapOptionalString(variantErrorProp()));
    const variantCode = computed(() => draftText(draft.values()[variantField()]));
    const grid = signal<MatrixGrid | undefined>(undefined);
    const quantities = signal<MatrixQuantities>({});
    const cellKey = (row: string, column: string) => JSON.stringify([row, column]);
    const cellEdits = new Map<string, NumberEdit>();
    const cellErrors = signal<Readonly<Record<string, string>>>({});
    const resetQuantities = (): void => {
      cellEdits.clear();
      cellErrors.set({});
      quantities.set({});
    };
    const matrixFailed = signal(false);
    let matrixTimer: unknown;
    let matrixWaiting:
      | { readonly before: Readonly<Record<string, unknown>> | null | undefined }
      | undefined;

    const cancelMatrixWait = (): void => {
      if (matrixTimer !== undefined) {
        options.timers.clearTimeout(matrixTimer);
        matrixTimer = undefined;
      }
      matrixWaiting = undefined;
    };

    effect(() => {
      const action = matrixAction();
      const value = product();
      cancelMatrixWait();
      grid.set(undefined);
      resetQuantities();
      matrixFailed.set(false);
      if (action === undefined || value.trim() === "") {
        return;
      }
      matrixTimer = options.timers.setTimeout(() => {
        matrixTimer = undefined;
        const requested = { before: rawAnswer() };
        matrixWaiting = requested;
        void (async () => {
          const sent = await sendXlargeAction(props, action, { product: value }, "automatic");
          if (!sent && matrixWaiting === requested) {
            matrixWaiting = undefined;
            matrixFailed.set(true);
          }
        })();
      }, SUGGEST_PAUSE_MS);
    });

    effect(() => {
      const answer = rawAnswer();
      const requested = matrixWaiting;
      if (requested === undefined || answer == null || answer === requested.before) {
        return;
      }
      matrixWaiting = undefined;
      grid.set(matrixGrid(answer));
      resetQuantities();
    });
    cleanup(cancelMatrixWait);

    const offeredVariants = signal<readonly VariantChoice[] | undefined>(undefined);
    const pickedVariant = signal<VariantChoice | undefined>(undefined);
    let variantTimer: unknown;
    let variantWaiting:
      | {
          readonly before: Readonly<Record<string, unknown>> | null | undefined;
          readonly code: string;
        }
      | undefined;

    const cancelVariantWait = (): void => {
      if (variantTimer !== undefined) {
        options.timers.clearTimeout(variantTimer);
        variantTimer = undefined;
      }
      variantWaiting = undefined;
    };

    effect(() => {
      const action = variantAction();
      const code = variantCode().trim();
      cancelVariantWait();
      offeredVariants.set(undefined);
      pickedVariant.set(undefined);
      if (action === undefined || code === "") {
        return;
      }
      variantTimer = options.timers.setTimeout(() => {
        variantTimer = undefined;
        const requested = { before: rawAnswer(), code };
        variantWaiting = requested;
        void (async () => {
          const sent = await sendXlargeAction(props, action, { code }, "automatic");
          if (variantWaiting !== requested) {
            return;
          }
          if (sent) {
            return;
          }
          variantWaiting = undefined;
          const rows = variantRefusalChoices(rawAnswer(), variantError());
          if (rows !== undefined && rows.length > 0) {
            offeredVariants.set(rows);
          }
        })();
      }, VARIANT_PAUSE_MS);
    });

    effect(() => {
      const answer = rawAnswer();
      const requested = variantWaiting;
      if (requested === undefined || answer == null || answer === requested.before) {
        return;
      }
      variantWaiting = undefined;
      const parsed = variantAnswer(answer);
      if (parsed === undefined || parsed.direct || parsed.rows.length === 0) {
        offeredVariants.set(undefined);
        return;
      }
      offeredVariants.set(parsed.rows);
    });
    cleanup(cancelVariantWait);

    const pickVariant = (choice: VariantChoice): void => {
      pickedVariant.set(choice);
      offeredVariants.set(undefined);
    };

    const setQuantity = (rowId: string, columnId: string, value: string): void => {
      if (options.numberEdit) {
        const key = cellKey(rowId, columnId);
        const edit = cellEdits.get(key) ?? options.numberEdit("decimal");
        cellEdits.set(key, edit);
        edit.change(value);
        if (cellErrors()[key] !== undefined) {
          const next = { ...cellErrors() };
          delete next[key];
          cellErrors.set(next);
        }
      }
      quantities.update((prev) => ({
        ...prev,
        [rowId]: { ...(prev[rowId] ?? {}), [columnId]: value },
      }));
    };

    // The key repeated submits of a `once` form share until the host accepts one.
    let idempotencyKey: string | undefined;

    const validate = () => {
      const checked = checkFields(draft, collectFieldSpecs(props.node), options.requiredMessage);
      const errors: Record<string, string> = {};
      const cells = matrixAction() === undefined ? undefined : matrixCells(
        grid(), quantities(), (row, column, value) => {
          const key = cellKey(row.id, column.id);
          const edit = cellEdits.get(key);
          if (!edit) return value;
          const result = edit.read();
          if ("value" in result) return result.value;
          errors[key] = `${row.label} ${column.label}: ${result.error}`;
          return null;
        },
      );
      cellErrors.set(errors);
      if (!checked || Object.keys(errors).length > 0) return undefined;
      const held = heldValues(
        checked.fields,
        applyVariantPick(checked.values, variantField(), pickedVariant()),
      );
      return { held, cells };
    };

    const send = async (): Promise<void> => {
      if (sending()) return;
      const checked = validate();
      if (!checked) return;
      const { held, cells } = checked;
      const read = (path: string): unknown =>
        props.store.dataSignal(path, props.node.dataPath)();
      const version = actionContext(
        undefined,
        read,
        props.store.surface.components.get(props.node.componentId)?.properties["version"],
      );

      let payload: {
        readonly name: string;
        readonly context: Record<string, unknown>;
      } | undefined;
      const filters = unwrapOptionalString(filtersProp());
      if (filters !== undefined) {
        const table = props.store.surface.components.get(filters);
        const tableProps = table?.properties ?? {};
        const searchAction = tableProps["searchAction"];
        if (typeof searchAction !== "string" || searchAction.length === 0) {
          return;
        }
        const base = isObject(tableProps["searchInput"]) ? tableProps["searchInput"] : {};
        payload = {
          name: searchAction,
          context: { ...base, ...held, ...version, ...(cells !== undefined ? { cells } : {}) },
        };
      } else {
        const submit = unwrapOptionalString(submitProp());
        if (submit === undefined) {
          return;
        }
        const given = isObject(contextProp()) ? (contextProp() as Record<string, unknown>) : {};
        payload = {
          name: submit,
          context: { ...given, ...held, ...version, ...(cells !== undefined ? { cells } : {}) },
        };
      }

      if (payload === undefined) {
        return;
      }

      if (filters === undefined) {
        const once =
          props.store.surface.components.get(props.node.componentId)?.properties["once"] === true;
        const key = onceKey(once, idempotencyKey, options.newIdempotencyKey);
        if (key !== undefined) {
          idempotencyKey = key;
          payload = { name: payload.name, context: onceContext(payload.context, key) };
        }
      }

      const submitted = draft.values();
      const unchanged = () => submitted === draft.values();
      sending.set(true);
      try {
        await sendXlargeActionWithAfter(
          props,
          payload.name,
          payload.context,
          () =>
            unchanged() && answerKey() === undefined ? unwrapOptionalString(afterProp()) : undefined,
          () => {
            idempotencyKey = undefined;
            // xlarge: a form with `answer` stays open after an accepted send
            // so the answer can be read, and follows no `after`.
            if (unchanged() && filters === undefined && answerKey() === undefined) {
              draft.reset();
              open.set(false);
            }
          },
        );
      } finally {
        sending.set(false);
      }
    };

    const step = (which: "press" | "yes" | "cancel"): void => {
      if (sending()) {
        return;
      }
      const confirm = confirmProp() === true;
      if (which === "press" && confirm && !validate()) {
        return;
      }
      const next = askStep(which, confirm);
      asking.set(next.asking);
      if (next.send) {
        void send();
      }
    };

    const openerClass = computed(() => {
      const base = openerVariant() === "primary"
        ? PRIMARY_BUTTON
        : openerVariant() === "danger"
          ? BUTTON_CLASS.danger
          : SECONDARY_BUTTON;
      return openerIcon() === undefined ? base : `${base} gap-2`;
    });

    return (
      <If when={shown()}>
        <View testID={props.testId} class="gap-3">
          <If when={isDialog() && !open()}>
            <Button
              testID={`${props.testId}:open`}
              accessibilityLabel={title() ?? submitLabel()}
              class={openerClass()}
              onPress={() => open.set(true)}
            >
              <If when={openerIcon() !== undefined}>
                <Canvas
                  testID={`${props.testId}:open:icon`}
                  style={{ width: ICON_SIZE, height: ICON_SIZE }}
                  accessibilityElementsHidden={true}
                  importantForAccessibility="no-hide-descendants"
                  draw={(cx, size) => {
                    const data = openerIcon();
                    if (data === undefined) {
                      return;
                    }
                    const width = size.width > 0 ? size.width : ICON_SIZE;
                    const height = size.height > 0 ? size.height : ICON_SIZE;
                    cx.save();
                    cx.scale(width / ICON_VIEWBOX, height / ICON_VIEWBOX);
                    cx.fillStyle = token(BUTTON_FOREGROUND[openerVariant()]);
                    cx.fill(new Path2D(data), "evenodd");
                    cx.restore();
                  }}
                />
              </If>
              <Text class={BUTTON_TEXT_CLASS[openerVariant()]}>
                {title() ?? submitLabel()}
              </Text>
            </Button>
          </If>
          <If when={showBody()}>
            <View
              testID={`${props.testId}:body`}
              class={isDialog() ? "gap-3 rounded-(--radius) border border-border bg-card p-4" : "gap-3"}
              role={isDialog() ? "dialog" : "group"}
              accessibilityLabel={title()}
            >
              <If when={isDialog() && title() !== undefined}>
                <Text testID={`${props.testId}:title`} role="header" class="text-base font-semibold text-foreground">
                  {title() ?? ""}
                </Text>
              </If>
              <FormDraftContext.Provider value={draft}>
                <View class={rowProp() === true ? "flex-row flex-wrap gap-3" : "gap-3"}>
                  <Each of={children()} key={(child) => child.id}>
                    {(child) => props.renderNode(child())}
                  </Each>
                </View>
              </FormDraftContext.Provider>
              <If when={grid() !== undefined}>
                <View
                  testID={`${props.testId}:matrix`}
                  role="group"
                  accessibilityLabel={grid()?.rows.name}
                  class="gap-1"
                >
                  <View testID={`${props.testId}:matrix:header`} class="flex-row gap-2">
                    <Text class="flex-1 text-sm font-medium text-foreground">
                      {grid()?.rows.name ?? ""}
                    </Text>
                    <Each of={grid()?.columns.values ?? []} key={(column) => column.id}>
                      {(column) => (
                        <Text class="flex-1 text-sm font-medium text-foreground">
                          {column().label}
                        </Text>
                      )}
                    </Each>
                  </View>
                  <Each of={grid()?.rows.values ?? []} key={(row) => row.id}>
                    {(row) => (
                      <View
                        testID={`${props.testId}:matrix:row:${row().id}`}
                        class="flex-row items-center gap-2"
                      >
                        <Text class="flex-1 text-sm text-muted-foreground">{row().label}</Text>
                        <Each of={grid()?.columns.values ?? []} key={(column) => column.id}>
                          {(column) => (
                            <Input
                              testID={`${props.testId}:matrix:cell:${row().id}:${column().id}`}
                              value={String(quantities()[row().id]?.[column().id] ?? "")}
                              keyboardType="decimal-pad"
                              accessibilityState={
                                cellErrors()[cellKey(row().id, column().id)] !== undefined
                                  ? { invalid: true }
                                  : undefined
                              }
                              accessibilityLabel={`${row().label} ${column().label}`}
                              class="min-h-[44px] flex-1 rounded-(--radius) border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus-visible:outline-2"
                              onChange={(event) =>
                                setQuantity(row().id, column().id, event.value)
                              }
                            />
                          )}
                        </Each>
                      </View>
                    )}
                  </Each>
                </View>
              </If>
              <Each of={Object.keys(cellErrors())} key={(key) => key}>
                {(key) => (
                  <FieldError
                    testId={`${props.testId}:matrix:error:${key()}`}
                    message={cellErrors()[key()] ?? ""}
                    announce={options.announce}
                  />
                )}
              </Each>
              <If when={matrixFailed()}>
                <Text testID={`${props.testId}:matrix:failed`} class="text-sm text-destructive">
                  {options.translate("matrix.failed")}
                </Text>
              </If>
              <If when={offeredVariants() !== undefined}>
                <View
                  testID={`${props.testId}:variants`}
                  role="group"
                  accessibilityLabel={variantLabel() ?? variantPrompt() ?? ""}
                  class="gap-1 rounded-(--radius) border border-border bg-card p-1"
                >
                  <If when={variantPrompt() !== undefined}>
                    <Text testID={`${props.testId}:variants:prompt`} class="px-2 pt-1 text-xs text-muted-foreground">
                      {variantPrompt() ?? ""}
                    </Text>
                  </If>
                  <Each of={offeredVariants() ?? []} key={(choice) => choice.code}>
                    {(choice) => (
                      <Button
                        testID={`${props.testId}:variants:option:${choice().code}`}
                        accessibilityLabel={choice().label}
                        class="min-h-[44px] justify-center rounded px-2 hover:bg-muted focus-visible:outline-2"
                        onPress={() => pickVariant(choice())}
                      >
                        <Text class="text-sm text-foreground">{choice().label}</Text>
                      </Button>
                    )}
                  </Each>
                </View>
              </If>
              <If when={shownAnswer() !== undefined}>
                <View testID={`${props.testId}:answer`} class="gap-1">
                  <Text class="text-sm text-muted-foreground">
                    {options.translate("action.answer_once")}
                  </Text>
                  <Input
                    testID={`${props.testId}:answer:value`}
                    value={shownAnswer() ?? ""}
                    readonly
                    caret={false}
                    accessibilityLabel={options.translate("action.answer_once")}
                    class="rounded-(--radius) border border-border bg-muted px-3 py-2 font-mono text-sm text-foreground"
                  />
                </View>
              </If>
              <View class="flex-row gap-2">
                <Button
                  testID={`${props.testId}:submit`}
                  accessibilityLabel={submitLabel()}
                  disabled={sending() || asking()}
                  class={PRIMARY_BUTTON}
                  onPress={() => step("press")}
                >
                  <Text class="text-sm font-medium text-primary-foreground">{submitLabel()}</Text>
                </Button>
                <If when={isDialog()}>
                  <Button
                    testID={`${props.testId}:cancel`}
                    accessibilityLabel={options.cancelLabel}
                    class={SECONDARY_BUTTON}
                    onPress={() => {
                      draft.reset();
                      open.set(false);
                    }}
                  >
                    <Text class="text-sm text-secondary-foreground">{options.cancelLabel}</Text>
                  </Button>
                </If>
              </View>
              <If when={asking()}>
                <AskPanel
                  testId={`${props.testId}:ask`}
                  question={options.confirmQuestion}
                  yesLabel={submitLabel()}
                  cancelLabel={options.cancelLabel}
                  busy={sending()}
                  onYes={() => step("yes")}
                  onCancel={() => step("cancel")}
                />
              </If>
            </View>
          </If>
        </View>
      </If>
    );
  };
}
