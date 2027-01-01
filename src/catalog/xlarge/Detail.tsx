/**
 * xlarge catalog `Detail` (`tech.yerly.xlarge/v1`) on Native Shell.
 *
 * Shows one record's labelled values: `record` (a data binding,
 * `{"@path": "/deal"}`) under `rows` (a list or a data binding to one, of
 * `Table.columns`-style entries: `field`, `label` code, `format`,
 * `unitField`, `tones`, `enumPrefix`, `edit`; or bare field names). Without
 * `rows` every plain value of the record shows under its key; `skipEmpty`
 * leaves out values that hold nothing, except one that may be filled in. A
 * value that holds nothing reads as a dash.
 *
 * Where the screen names `update`, a row with `edit` is corrected in place,
 * as xlarge does (spec 009; there is no edit button): pressing the value opens
 * that row as a bare `Field` (the same control a Form would draw: text, note,
 * number, date, choice, record, flag), holding a local draft of the record
 * value under `edit.field`, with its own `checks` (a failed `required`
 * shows its error and sends nothing) and `example`. Save sends the A2UI 1.0
 * event
 * `{ name: update, context: { id, version?, [edit.field ?? field]: value } }`
 * (`detailEditContext`; an emptied box sends `null`), and a value left as it
 * was sends nothing. Cancel puts it back.
 * `when` and `unless` (data bindings) hide it as `guardShown` says.
 */

import { Text, View, computed, effect, signal, type JSX, type Signal } from "nsh";
import { Button } from "nsh/base";
import {
  unwrapBinding,
  unwrapOptionalString,
  type A2uiComponentProps,
} from "../../renderer/A2uiSurface";
import type { A2uiComponentRenderer } from "../../renderer/registry";
import { BUTTON_CLASS, BUTTON_TEXT_CLASS, sendXlargeAction } from "./ask";
import { toneColor } from "./Chart";
import {
  FormDraftContext,
  checkFields,
  createFormDraft,
  isNumberInput,
  readGuard,
  type FormDraft,
  type ResolvedXlargeOptions,
} from "./context";
import { createXlargeField } from "./Field";
import {
  detailEditContext,
  detailEntries,
  fieldControl,
  guardShown,
  sameValue,
  type DetailEntry,
} from "./model";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toneStyle(tone: DetailEntry["tone"]): { readonly color?: string } {
  return tone !== undefined ? { color: toneColor(tone) } : {};
}

/** The raw `rows` entry `entry` names, for the props `edit` carries beyond `field`/`input`. */
function rawRowFor(
  rows: unknown,
  entry: DetailEntry,
): Record<string, unknown> | undefined {
  if (!Array.isArray(rows)) {
    return undefined;
  }
  for (const row of rows) {
    if (isRecord(row) && row["field"] === entry.field) {
      return row;
    }
  }
  return undefined;
}

/** The `edit` object of a raw row, or none when it is not an object. */
function rawEditOf(row: Record<string, unknown> | undefined): Record<string, unknown> {
  return row !== undefined && isRecord(row["edit"]) ? row["edit"] : {};
}

/**
 * A bridge over the fixed props of one in-place `Field`: the Field reads its
 * properties through `prop(key)` exactly as it does under a `Form`.
 */
function fieldBridge(
  source: Readonly<Record<string, unknown>>,
): A2uiComponentProps["bridge"] {
  const held = new Map<string, Signal<unknown>>();
  return {
    prop<V>(key: string) {
      let value = held.get(key);
      if (value === undefined) {
        value = signal<unknown>(source[key]);
        held.set(key, value);
      }
      return value as unknown as () => V;
    },
  } as unknown as A2uiComponentProps["bridge"];
}

/** Whether a picker edit names options or rows the Field can offer. */
function offersChoices(spec: Readonly<Record<string, unknown>>): boolean {
  if (Array.isArray(spec["options"]) && spec["options"].length > 0) {
    return true;
  }
  if (spec["optionsAt"] !== undefined) {
    return true;
  }
  const from = spec["from"];
  return typeof from === "string" && from.length > 0;
}

/** The one Detail row being corrected, its local draft, and the Field it draws. */
interface OpenEdit {
  readonly entry: DetailEntry;
  readonly recordId: unknown;
  readonly draft: FormDraft;
  readonly spec: Readonly<Record<string, unknown>>;
  readonly bridge: A2uiComponentProps["bridge"];
}

export function createXlargeDetail(
  options: ResolvedXlargeOptions,
): A2uiComponentRenderer {
  const FieldView = createXlargeField(options);
  return function XlargeDetail(props: A2uiComponentProps): JSX.Element {
    const recordProp = props.bridge.prop("record");
    const rowsProp = props.bridge.prop("rows");
    const skipEmptyProp = props.bridge.prop("skipEmpty");
    const updateProp = props.bridge.prop("update");
    const whenProp = props.bridge.prop("when");
    const unlessProp = props.bridge.prop("unless");
    const shown = computed(() => guardShown(readGuard(whenProp()), readGuard(unlessProp())));

    const record = computed(() => unwrapBinding(recordProp()));
    const update = computed(() => unwrapOptionalString(updateProp()));
    const entries = computed(() =>
      detailEntries(
        unwrapBinding(rowsProp()),
        record(),
        unwrapBinding(skipEmptyProp()) === true,
        options.translate,
        update() !== undefined,
      ),
    );

    // The one row being corrected, and what its box holds.
    const openEdit = signal<OpenEdit | null>(null);
    const sending = signal(false);

    const held = (entry: DetailEntry): unknown => {
      const data = record();
      return entry.edit !== undefined && typeof data === "object" && data !== null
        ? (data as Record<string, unknown>)[entry.edit.field]
        : undefined;
    };

    const recordId = () => {
      const data = record();
      return isRecord(data) ? data["id"] : undefined;
    };

    if (options.numberEdit) {
      effect(() => {
        const open = openEdit();
        // The same record read again keeps what is typed, as it does without the option.
        if (open && isNumberInput(open.spec["input"]) && recordId() !== open.recordId) {
          openEdit.set(null);
        }
      });
    }

    const begin = (entry: DetailEntry): void => {
      if (entry.edit === undefined) {
        return;
      }
      const row = rawRowFor(unwrapBinding(rowsProp()), entry);
      const label =
        row !== undefined && typeof row["label"] === "string"
          ? row["label"]
          : entry.label;
      const spec: Record<string, unknown> = {
        ...rawEditOf(row),
        field: entry.edit.field,
        label,
        bare: true,
      };
      // A picker with nothing to pick keeps the text box it had before.
      const control = fieldControl(spec["input"]);
      if (
        (control === "select" || control === "records") &&
        !offersChoices(spec)
      ) {
        spec["input"] = "text";
      }
      const draft = createFormDraft();
      draft.set(entry.edit.field, held(entry));
      openEdit.set({ entry, recordId: recordId(), draft, spec, bridge: fieldBridge(spec) });
    };

    const save = async (): Promise<void> => {
      const action = update();
      const open = openEdit();
      if (
        action === undefined ||
        open === null ||
        open.entry.edit === undefined ||
        sending()
      ) {
        return;
      }
      const name = open.entry.edit.field;
      const checks = open.spec["checks"];
      const checked = checkFields(
        open.draft,
        [
          {
            name,
            required: Array.isArray(checks) && checks.includes("required"),
            fallback: unwrapBinding(open.spec["default"]),
            flag: fieldControl(open.spec["input"]) === "flag",
          },
        ],
        options.requiredMessage,
      );
      if (!checked) return;
      const submitted = open.draft.values();
      const value = checked.values[name];
      if (sameValue(value, held(open.entry))) {
        openEdit.set(null);
        return;
      }
      sending.set(true);
      try {
        const sent = await sendXlargeAction(
          props,
          action,
          detailEditContext(record(), name, value),
        );
        if (sent && openEdit() === open && open.draft.values() === submitted) {
          openEdit.set(null);
        }
      } finally {
        sending.set(false);
      }
    };

    return (
      <If when={shown()}>
        <View testID={props.testId} class="gap-2">
          <Each of={entries()} key={(entry) => entry.field}>
            {(entry) => {
              const open = computed(() => {
                const current = openEdit();
                return current !== null && current.entry.field === entry().field
                  ? current
                  : null;
              });
              return (
                <View
                  testID={`${props.testId}:row:${entry().field}`}
                  class="flex-row flex-wrap gap-x-4 gap-y-1 border-b border-border py-2"
                  accessibilityLabel={`${entry().label}: ${entry().text}`}
                >
                  <Text class="w-40 text-sm text-muted-foreground">{entry().label}</Text>
                  <If
                    when={entry().edit !== undefined}
                    else={
                      <Text
                        testID={`${props.testId}:value:${entry().field}`}
                        class="min-w-0 flex-1 text-sm text-foreground"
                        style={{
                          numberOfLines: 1,
                          textOverflow: "ellipsis",
                          ...toneStyle(entry().tone),
                        }}
                      >
                        {entry().text === "" ? "—" : entry().text}
                      </Text>
                    }
                  >
                    <If
                      when={open() !== null}
                      else={
                        <Button
                          testID={`${props.testId}:value:${entry().field}`}
                          accessibilityLabel={`${entry().label}: ${entry().text}`}
                          class="min-h-[44px] min-w-0 flex-1 flex-row items-center rounded-(--radius) px-2 hover:bg-muted focus-visible:outline-2"
                          onPress={() => begin(entry())}
                        >
                          <Text
                            class="text-sm text-foreground"
                            style={{
                              numberOfLines: 1,
                              textOverflow: "ellipsis",
                              ...toneStyle(entry().tone),
                            }}
                          >
                            {entry().text === "" ? "—" : entry().text}
                          </Text>
                        </Button>
                      }
                    >
                      <View class="min-w-0 flex-1 gap-2">
                        <FormDraftContext.Provider value={open()?.draft}>
                          <FieldView
                            node={props.node}
                            bridge={open()!.bridge}
                            store={props.store}
                            renderNode={props.renderNode}
                            testId={`${props.testId}:edit:${entry().field}`}
                            onAccessibilitySnapshot={props.onAccessibilitySnapshot}
                          />
                        </FormDraftContext.Provider>
                        <View class="flex-row flex-wrap gap-2">
                          <Button
                            testID={`${props.testId}:save:${entry().field}`}
                            accessibilityLabel={options.translate("action.save")}
                            disabled={sending()}
                            class={BUTTON_CLASS.primary}
                            onPress={() => {
                              void save();
                            }}
                          >
                            <Text class={BUTTON_TEXT_CLASS.primary}>{options.translate("action.save")}</Text>
                          </Button>
                          <Button
                            testID={`${props.testId}:cancel:${entry().field}`}
                            accessibilityLabel={options.cancelLabel}
                            disabled={sending()}
                            class={BUTTON_CLASS.secondary}
                            onPress={() => openEdit.set(null)}
                          >
                            <Text class={BUTTON_TEXT_CLASS.secondary}>{options.cancelLabel}</Text>
                          </Button>
                        </View>
                      </View>
                    </If>
                  </If>
                </View>
              );
            }}
          </Each>
        </View>
      </If>
    );
  };
}
