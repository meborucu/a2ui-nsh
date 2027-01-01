/**
 * xlarge catalog `Field` (`tech.yerly.xlarge/v1`) on Native Shell.
 *
 * One input of a `Form`, keyed by `field`. `input` picks the control
 * (`fieldControl`): text, multiline (`note`), email, password, number
 * (`number`, `decimal`, `money`, `kurus` — typed text with a decimal keypad,
 * never a float), date (`DatePicker`), and select (`choice` from `options` or
 * `optionsAt`, `record` from the rows under `/<from>`), a checkbox (`flag`),
 * and a checkbox per row under `/<from>` (`records`, the chosen `value` keys in
 * row order), and a file picker (`file`, asked of the host `upload` option
 * with `accept` and `retention`; without that option it draws the text box
 * as before). `scan` (literally `true`, with the host `scan` option) draws
 * a scan button below the box (`FieldScan`): a non-empty answer fills the
 * draft as typing would, and a scan never submits. `labelParams` fills the
 * translated label. A text field with `suggest` asks that action after a
 * pause and lists its answer to pick or ignore. A `record`/`records` picker
 * over more than 8 rows, or over a list
 * with a `/_more/<from>` mark, shows a named search box that asks the list's
 * own action (named by `from`) with `searchInput` and the trimmed `query`
 * after a 300 ms pause, and a named More button while the mark is set that
 * sends the mark's cursor and appends the answered page. The chosen row stays
 * first, even when a search's rows leave it out. `autofill` maps a known word
 * to the Input `autoComplete`, and `one-time-code` also asks for the decimal
 * keypad. Unknown inputs draw as text.
 * `when` (a data binding) hides the field as `guardShown` says, and a
 * hidden field's draft value is dropped, so it is not sent with the
 * enclosing `Form`.
 *
 * The value lives in the enclosing `Form`'s draft (`FormDraftContext`), not in
 * the surface data model: xlarge's catalog binds no property to it.
 */

import { Text, View, cleanup, computed, effect, signal, type JSX, type KeyboardType } from "nsh";
import { Button, Checkbox, DatePicker, Input, Select } from "nsh/base";
import {
  unwrapBinding,
  unwrapOptionalString,
  type A2uiComponentProps,
} from "../../renderer/A2uiSurface";
import type { A2uiComponentRenderer } from "../../renderer/registry";
import { useLiveRegionAnnouncement } from "../../renderer/accessibility";
import {
  FormDraftContext,
  createFormDraft,
  isNumberInput,
  readGuard,
  type NumberEdit,
  type NumberInput,
  type ResolvedXlargeOptions,
} from "./context";
import { BUTTON_CLASS, BUTTON_TEXT_CLASS, sendXlargeAction } from "./ask";
import {
  parseFieldLinks,
  safeFieldLinkHref,
  splitLinkedSentence,
} from "./field_links";
import { draftAsk, draftOutcome } from "./field_draft";
import { FieldError } from "./FieldError";
import { FieldHtml } from "./FieldHtml";
import { FieldMark } from "./FieldMark";
import { FieldScan } from "./FieldScan";
import { fieldScans } from "./field_scan";
import {
  SUGGEST_LIMIT,
  SUGGEST_PAUSE_MS,
  actionContext,
  autofillOf,
  fieldControl,
  fieldKeyboardType,
  fieldOptions,
  guardShown,
  isBlank,
  mergeTablePage,
  messageText,
  recordRowsPath,
  suggestQuery,
  suggestionItems,
  tablePageInput,
  tableRows,
  type FieldOption,
  type TablePageState,
} from "./model";

/** xlarge's picker search: a named box once a list is longer than this. */
const SEARCH_FROM = 8;

/** How long xlarge's picker waits after a keystroke before asking. */
const TYPING_PAUSE_MS = 300;

function asText(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  return typeof value === "string" ? value : String(value);
}

/** A property as the string the surface gave, or `undefined` when absent. */
function asGivenText(value: unknown): string | undefined {
  const raw = unwrapBinding(value);
  return typeof raw === "string" ? raw : undefined;
}

export function createXlargeField(
  options: ResolvedXlargeOptions,
): A2uiComponentRenderer {
  return function XlargeField(props: A2uiComponentProps): JSX.Element {
    // A field outside any form still works, on a draft of its own.
    const draft = FormDraftContext() ?? createFormDraft();

    const fieldProp = props.bridge.prop("field");
    const inputProp = props.bridge.prop("input");
    const autofillProp = props.bridge.prop("autofill");
    const acceptProp = props.bridge.prop("accept");
    const retentionProp = props.bridge.prop("retention");
    const scanProp = props.bridge.prop("scan");
    const articleProp = props.bridge.prop("article");
    const bareProp = props.bridge.prop("bare");
    const labelProp = props.bridge.prop("label");
    const labelParamsProp = props.bridge.prop("labelParams");
    const linksProp = props.bridge.prop("links");
    const exampleProp = props.bridge.prop("example");
    const checksProp = props.bridge.prop("checks");
    const defaultProp = props.bridge.prop("default");
    const fromProp = props.bridge.prop("from");
    const optionsProp = props.bridge.prop("options");
    const optionsAtProp = props.bridge.prop("optionsAt");
    const optionPrefixProp = props.bridge.prop("optionPrefix");
    const searchInputProp = props.bridge.prop("searchInput");
    const valueKeyProp = props.bridge.prop("value");
    const showProp = props.bridge.prop("show");
    const suggestProp = props.bridge.prop("suggest");
    const draftProp = props.bridge.prop("draft");
    const whenProp = props.bridge.prop("when");

    const name = computed(() => asText(fieldProp()));
    const shown = computed(() => guardShown(readGuard(whenProp()), undefined));
    const control = computed(() => fieldControl(inputProp()));
    const autofill = computed(() => autofillOf(autofillProp()));
    const label = computed(() => {
      const code = unwrapOptionalString(labelProp());
      if (code === undefined) {
        return "";
      }
      const params = actionContext(labelParamsProp(), (path) =>
        props.store.dataSignal(path, props.node.dataPath)(),
      );
      return messageText(code, params, options.translate, options.localInstant);
    });
    const article = computed(() => asGivenText(articleProp()) ?? "");
    const bare = computed(() => bareProp() === true);
    const links = computed(() => parseFieldLinks(unwrapBinding(linksProp())));
    const linkedFlag = computed(
      () => control() === "flag" && links().length > 0,
    );
    const sentence = computed(() =>
      linkedFlag()
        ? splitLinkedSentence(label(), links(), options.translate)
        : [],
    );
    const linkedName = computed(() =>
      sentence()
        .map((part) => part.text)
        .join(""),
    );
    const example = computed(() => {
      const code = unwrapOptionalString(exampleProp());
      return code !== undefined ? options.translate(code) : undefined;
    });
    const required = computed(() => {
      const checks = checksProp();
      return Array.isArray(checks) && checks.includes("required");
    });
    const fallback = computed(() => unwrapBinding(defaultProp()));
    const current = computed<unknown>(() => {
      const typed = draft.values()[name()];
      return isBlank(typed) && !draft.numbers.has(name()) ? fallback() : typed;
    });
    const htmlCurrent = computed<unknown>(() => {
      const typed = draft.values()[name()];
      return typed === undefined ? fallback() : typed;
    });
    const error = computed(() => draft.errors()[name()]);
    // A hidden field drops its value so the enclosing form cannot send it.
    effect(() => {
      if (shown()) {
        return;
      }
      draft.remove(name());
    });

    const accept = computed(() => asGivenText(acceptProp()));
    const retention = computed(() => asGivenText(retentionProp()));
    const upload = options.upload;
    const fileInput = computed(() => control() === "file" && upload !== undefined);
    const scans = computed(() =>
      fieldScans(unwrapBinding(scanProp()), options.scan !== undefined),
    );
    const sendingFile = signal(false);
    const pickedFile = signal<{ readonly id: string; readonly name: string } | null>(null);
    const pickedName = computed(() => {
      const picked = pickedFile();
      return picked !== null && draft.values()[name()] === picked.id
        ? picked.name
        : undefined;
    });

    const pickFile = (): void => {
      if (upload === undefined || sendingFile()) {
        return;
      }
      const field = name();
      // The bytes go up now, not at submit; a new pick clears the earlier
      // attachment id before its own upload answers.
      draft.remove(field);
      pickedFile.set(null);
      sendingFile.set(true);
      const request: { accept?: string; retention?: string } = {};
      const accepted = accept();
      const kept = retention();
      if (accepted !== undefined) {
        request.accept = accepted;
      }
      if (kept !== undefined) {
        request.retention = kept;
      }
      void (async () => {
        try {
          const answer = await upload(request);
          if (answer === null) {
            return;
          }
          draft.set(field, answer.id);
          pickedFile.set({ id: answer.id, name: answer.name });
        } catch {
          draft.errors.update((prev) => ({
            ...prev,
            [field]: options.translate("file.failed"),
          }));
        } finally {
          sendingFile.set(false);
        }
      })();
    };

    const rowsPath = computed(() =>
      control() === "select" || control() === "records"
        ? recordRowsPath(fromProp())
        : undefined,
    );
    const rows = computed<unknown>(() => {
      const path = rowsPath();
      return path !== undefined ? props.store.dataSignal(path)() : undefined;
    });
    const loaded = signal<readonly unknown[] | undefined>(undefined);
    let seenRows: unknown;
    effect(() => {
      const next = rows();
      if (next === seenRows) {
        return;
      }
      seenRows = next;
      loaded.set(undefined);
    });
    const drawnRows = computed<unknown>(() => loaded() ?? rows());
    const rawChoices = computed(() =>
      fieldOptions(
        {
          input: inputProp(),
          options: optionsProp(),
          ...(optionsAtProp() !== undefined
            ? { optionsAt: unwrapBinding(optionsAtProp()) }
            : {}),
          optionPrefix: optionPrefixProp(),
          value: unwrapBinding(valueKeyProp()),
          show: showProp(),
        },
        drawnRows(),
        options.translate,
      ),
    );
    const optionPrefix = computed(() => unwrapBinding(optionPrefixProp()));
    const recordPicker = computed(
      () => inputProp() === "record" || inputProp() === "records",
    );
    const morePath = computed(() => {
      const path = rowsPath();
      return path !== undefined ? `/_more${path}` : undefined;
    });
    const moreMark = computed<unknown>(() => {
      const path = morePath();
      return path !== undefined ? props.store.dataSignal(path)() : undefined;
    });
    const moreSet = computed(() => moreMark() !== undefined && moreMark() !== null);
    const page = signal<TablePageState>({ hasMore: false });
    let seenMoreMark: unknown;
    effect(() => {
      const mark = moreMark();
      if (mark === seenMoreMark) {
        return;
      }
      seenMoreMark = mark;
      page.set({
        ...(typeof mark === "string" && mark.length > 0 ? { cursor: mark } : {}),
        hasMore: mark !== undefined && mark !== null,
      });
    });
    const searchText = signal("");
    const searchable = computed(
      () =>
        recordPicker() &&
        rowsPath() !== undefined &&
        optionPrefix() === undefined &&
        (searchText().length > 0 ||
          moreSet() ||
          rawChoices().length > SEARCH_FROM),
    );
    const moreVisible = computed(
      () =>
        recordPicker() &&
        rowsPath() !== undefined &&
        optionPrefix() === undefined &&
        page().hasMore,
    );

    const suggestAction = computed(() => unwrapOptionalString(suggestProp()));
    const rawAnswer = computed(() => options.answer?.());
    const suggestions = signal<readonly string[]>([]);
    let suggestTimer: unknown;
    let waiting:
      | {
          readonly before: Readonly<Record<string, unknown>> | null | undefined;
          readonly query: string;
        }
      | undefined;

    const cancelSuggestionWait = (): void => {
      if (suggestTimer !== undefined) {
        options.timers.clearTimeout(suggestTimer);
        suggestTimer = undefined;
      }
      waiting = undefined;
    };

    effect(() => {
      const answer = rawAnswer();
      const requested = waiting;
      if (requested === undefined || answer == null || answer === requested.before) {
        return;
      }
      waiting = undefined;
      suggestions.set(suggestionItems(answer));
    });

    // The node outlives its box when a wizard changes pages.
    const trackNumber = (field: string, input: NumberInput, edit: NumberEdit) => {
      const node = props.node;
      if (node.type !== "Field") return { edit, node, input }; // Detail owns its record.
      const initial = fallback();
      const remove = () => draft.remove(field);
      const stop = node.onPropsChange((next) => {
        if (
          next["field"] !== field ||
          next["input"] !== input ||
          unwrapBinding(next["default"]) !== initial ||
          !guardShown(readGuard(next["when"]), undefined)
        ) {
          remove();
        }
      });
      const detach = node.onDestroyed(remove);
      return {
        edit,
        node,
        input,
        dispose() {
          stop();
          detach();
        },
      };
    };

    const enterText = (value: string): void => {
      const field = name();
      const input = inputProp();
      const before = draft.numbers.get(field);
      const number = options.numberEdit && isNumberInput(input)
        ? before?.node === props.node && before.input === input
          ? before
          : trackNumber(field, input, options.numberEdit(input))
        : undefined;
      number?.edit.change(value);
      draft.set(field, value, number);
    };

    const changeText = (value: string): void => {
      enterText(value);
      cancelSuggestionWait();
      suggestions.set([]);
      const action = suggestAction();
      const query = suggestQuery(value);
      if (action === undefined || query === undefined) {
        return;
      }
      const requested = { before: rawAnswer(), query };
      suggestTimer = options.timers.setTimeout(() => {
        suggestTimer = undefined;
        waiting = requested;
        void (async () => {
          const sent = await sendXlargeAction(props, action, {
            query,
            limit: SUGGEST_LIMIT,
          }, "automatic");
          if (!sent && waiting === requested) {
            waiting = undefined;
          }
        })();
      }, SUGGEST_PAUSE_MS);
    };

    const pickSuggestion = (value: string): void => {
      cancelSuggestionWait();
      suggestions.set([]);
      draft.set(name(), value);
    };
    cleanup(cancelSuggestionWait);

    const drafting = computed(() => draftProp() === true);
    const draftStatus = signal<string | undefined>(undefined);
    const draftingBusy = signal(false);
    let draftWaiting:
      | { readonly before: Readonly<Record<string, unknown>> | null | undefined }
      | undefined;

    const showDraftStatus = (message: string): void => {
      draftStatus.set(message);
    };

    const askDraft = async (): Promise<void> => {
      if (draftingBusy()) {
        return;
      }
      const request = draftAsk(current(), label(), draft.submit);
      if (request === undefined) {
        showDraftStatus(options.translate("agents.draft_needs_words"));
        return;
      }
      const requested = { before: rawAnswer() };
      draftWaiting = requested;
      draftingBusy.set(true);
      draftStatus.set(undefined);
      const sent = await sendXlargeAction(props, "agents.draft", { ...request });
      if (sent || draftWaiting !== requested) {
        return;
      }
      draftWaiting = undefined;
      draftingBusy.set(false);
      const outcome = draftOutcome(rawAnswer(), true);
      if (outcome !== undefined && outcome.kind === "refusal") {
        showDraftStatus(messageText(outcome.code, outcome.params, options.translate, options.localInstant));
      }
    };

    effect(() => {
      const answer = rawAnswer();
      const requested = draftWaiting;
      if (requested === undefined || answer == null || answer === requested.before) {
        return;
      }
      draftWaiting = undefined;
      draftingBusy.set(false);
      const outcome = draftOutcome(answer, false);
      if (outcome === undefined) {
        return;
      }
      if (outcome.kind === "fill") {
        draft.set(name(), outcome.text);
        showDraftStatus(options.translate("agents.drafted"));
        return;
      }
      showDraftStatus(messageText(outcome.code, outcome.params, options.translate, options.localInstant));
    });

    const draftStatusA11y = computed(() => ({ live: "polite" as const }));
    useLiveRegionAnnouncement(draftStatusA11y, () => draftStatus() ?? "", options.announce);

    const searchInput = computed<Record<string, unknown>>(() => {
      const raw = searchInputProp();
      return typeof raw === "object" && raw !== null && !Array.isArray(raw)
        ? { ...(raw as Record<string, unknown>) }
        : {};
    });
    const listAction = computed(() => {
      const from = fromProp();
      return typeof from === "string" && from.length > 0 ? from : undefined;
    });
    let searchTimer: unknown;
    let searchWaiting:
      | {
          readonly before: Readonly<Record<string, unknown>> | null | undefined;
          readonly action: string;
        }
      | undefined;
    let moreWaiting:
      | {
          readonly before: Readonly<Record<string, unknown>> | null | undefined;
          readonly rows: readonly Record<string, unknown>[];
        }
      | undefined;
    const fetching = signal(false);

    const cancelSearchWait = (): void => {
      if (searchTimer !== undefined) {
        options.timers.clearTimeout(searchTimer);
        searchTimer = undefined;
      }
    };

    const askSearch = (text: string): void => {
      const action = listAction();
      if (action === undefined) {
        return;
      }
      const requested = { before: rawAnswer(), action };
      searchWaiting = requested;
      const asked = searchInput();
      const query = text.trim();
      if (query.length > 0) {
        asked["query"] = query;
      }
      void (async () => {
        const sent = await sendXlargeAction(props, action, asked, "automatic");
        if (!sent && searchWaiting === requested) {
          searchWaiting = undefined;
        }
      })();
    };

    const changeSearch = (value: string): void => {
      searchText.set(value);
      cancelSearchWait();
      searchWaiting = undefined;
      searchTimer = options.timers.setTimeout(() => {
        searchTimer = undefined;
        askSearch(value);
      }, TYPING_PAUSE_MS);
    };
    cleanup(cancelSearchWait);

    effect(() => {
      const answer = rawAnswer();
      const requestedSearch = searchWaiting;
      if (requestedSearch !== undefined) {
        if (answer == null || answer === requestedSearch.before) {
          return;
        }
        searchWaiting = undefined;
        loaded.set(tableRows(answer["rows"]));
        const mark = moreMark();
        page.set({
          ...(typeof mark === "string" && mark.length > 0 ? { cursor: mark } : {}),
          hasMore: mark !== undefined && mark !== null,
        });
        return;
      }
      const requestedMore = moreWaiting;
      if (requestedMore === undefined || answer == null || answer === requestedMore.before) {
        return;
      }
      moreWaiting = undefined;
      const merged = mergeTablePage(requestedMore.rows, answer);
      loaded.set(merged.rows);
      page.set(merged.state);
      fetching.set(false);
      options.announce(`${merged.added} rows added`);
    });

    const askMore = async (): Promise<void> => {
      const action = listAction();
      if (
        action === undefined ||
        searchWaiting !== undefined ||
        moreWaiting !== undefined ||
        !page().hasMore
      ) {
        return;
      }
      const requested = { before: rawAnswer(), rows: tableRows(drawnRows()) };
      moreWaiting = requested;
      fetching.set(true);
      const sent = await sendXlargeAction(props, action, tablePageInput(undefined, page()));
      if (!sent && moreWaiting === requested) {
        moreWaiting = undefined;
        fetching.set(false);
      }
    };

    const selectedRecords = computed<readonly string[]>(() => {
      const held = current();
      return Array.isArray(held) ? held.map(asText) : [];
    });

    const remembered = signal<readonly FieldOption[]>([]);
    effect(() => {
      const fresh = rawChoices();
      remembered.update((prev) => {
        const next = [...prev];
        const at = new Map(next.map((option, index) => [option.value, index]));
        let changed = false;
        for (const option of fresh) {
          const index = at.get(option.value);
          if (index === undefined) {
            at.set(option.value, next.length);
            next.push(option);
            changed = true;
          } else if (next[index]?.title !== option.title) {
            next[index] = option;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    });

    const chosenValues = computed<readonly string[]>(() => {
      if (control() === "select") {
        const held = current();
        return isBlank(held) ? [] : [asText(held)];
      }
      return selectedRecords();
    });

    /** The chosen rows first, so a search that leaves one out still offers it. */
    const shownChoices = computed<readonly FieldOption[]>(() => {
      const all = rawChoices();
      const known = remembered();
      const chosen = chosenValues().map((value) =>
        known.find((choice) => choice.value === value) ??
        all.find((choice) => choice.value === value) ??
        { value, title: value },
      );
      const taken = new Set(chosen.map((choice) => choice.value));
      return [...chosen, ...all.filter((choice) => !taken.has(choice.value))];
    });

    const chosenTitle = computed(() => {
      const held = current();
      if (isBlank(held)) {
        return undefined;
      }
      const value = asText(held);
      return shownChoices().find((choice) => choice.value === value)?.title ?? value;
    });

    /** Keeps the chosen rows in row order, as xlarge's multi-select does. */
    const toggleRecord = (value: string, chosen: boolean): void => {
      const held = new Set(selectedRecords());
      if (chosen) {
        held.add(value);
      } else {
        held.delete(value);
      }
      const ordered = rawChoices()
        .map((choice) => choice.value)
        .filter((choice) => held.has(choice));
      for (const kept of held) {
        if (!ordered.includes(kept)) {
          ordered.push(kept);
        }
      }
      draft.set(name(), ordered);
    };

    const keyboardType = computed<KeyboardType>(() =>
      fieldKeyboardType(control(), autofill()),
    );

    const borderClass = computed(() =>
      error() !== undefined ? "border-destructive" : "border-input focus:border-primary",
    );
    const boxClass = computed(
      () =>
        `w-full rounded-(--radius) border bg-background px-3 text-sm text-foreground ${
          control() === "multiline" ? "min-h-[88px] py-2.5" : "min-h-[44px] py-2"
        } ${borderClass()} focus-visible:outline-2`,
    );
    const accessibleName = computed(() =>
      label().length > 0 ? label() : name(),
    );

    // A date is held as `YYYY-MM-DD`; anything else the picker cannot show.
    const datePart = computed(() => {
      const text = options.localInstant?.(current()) ?? asText(current());
      return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : null;
    });
    const dateOpen = signal(false);

    return (
      <If when={shown()}>
      <View testID={`${props.testId}:container`} class="gap-1.5">
        <If when={label().length > 0 && !linkedFlag()}>
          <View class="flex-row items-center gap-1.5">
            <Text
              testID={`${props.testId}:label`}
              class={
                error() !== undefined
                  ? "text-sm font-medium text-destructive"
                  : "text-sm font-medium text-foreground"
              }
            >
              {required() ? `${label()} *` : label()}
            </Text>
            <If when={article().length > 0 && !bare()}>
              <FieldMark
                testId={props.testId}
                article={article()}
                source={props}
                options={options}
              />
            </If>
          </View>
        </If>

        <If when={searchable()}>
          <Input
            testID={`${props.testId}:search`}
            value={searchText()}
            placeholder={options.searchPlaceholder}
            accessibilityLabel={options.searchPlaceholder}
            class="min-h-[44px] w-full rounded-(--radius) border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-primary"
            onChange={(event) => changeSearch(event.value)}
          />
        </If>

        <If when={control() === "flag"}>
          <Checkbox
            testID={props.testId}
            checked={current() === true}
            accessibilityLabel={linkedFlag() ? linkedName() : accessibleName()}
            class="group min-h-[44px] flex-row items-center gap-2.5 py-2 focus-visible:outline-2"
            indicatorClass="h-5 w-5 items-center justify-center rounded border border-input bg-background checked:border-primary checked:bg-primary"
            indicator={
              <If when={current() === true}>
                <Text class="text-xs text-primary-foreground">✓</Text>
              </If>
            }
            onChange={(event) => {
              draft.set(name(), event.checked);
            }}
          >
            <If when={linkedFlag()}>
              <View class="flex-1 flex-row flex-wrap items-center">
                <Each of={sentence()} key={(part) => part.key}>
                  {(part) => {
                    const hrefValue = part().href;
                    const href =
                      hrefValue !== undefined && options.openUrl !== undefined
                        ? safeFieldLinkHref(hrefValue)
                        : undefined;
                    return href !== undefined && options.openUrl !== undefined ? (
                      <Button
                        testID={`${props.testId}:link:${part().key}`}
                        role="link"
                        accessibilityLabel={part().text}
                        class="min-h-[24px] flex-row items-center rounded px-0.5 focus-visible:outline-2"
                        onPress={() => options.openUrl?.(href)}
                      >
                        <Text class="text-sm text-primary underline">{part().text}</Text>
                      </Button>
                    ) : (
                      <Text class="text-sm text-foreground">{part().text}</Text>
                    );
                  }}
                </Each>
              </View>
            </If>
          </Checkbox>
        </If>

        <If when={control() === "records"}>
          <View
            testID={`${props.testId}:group`}
            role="group"
            accessibilityLabel={accessibleName()}
            class="gap-1"
          >
            <Each of={shownChoices()} key={(choice) => choice.value}>
              {(choice) => (
                <Checkbox
                  testID={`${props.testId}:option:${choice().value}`}
                  checked={selectedRecords().includes(choice().value)}
                  accessibilityLabel={choice().title}
                  class="group min-h-[44px] flex-row items-center gap-2.5 py-2 focus-visible:outline-2"
                  indicatorClass="h-5 w-5 items-center justify-center rounded border border-input bg-background checked:border-primary checked:bg-primary"
                  indicator={
                    <If when={selectedRecords().includes(choice().value)}>
                      <Text class="text-xs text-primary-foreground">✓</Text>
                    </If>
                  }
                  onChange={(event) => {
                    toggleRecord(choice().value, event.checked);
                  }}
                >
                  <Text class="text-sm text-foreground">{choice().title}</Text>
                </Checkbox>
              )}
            </Each>
          </View>
        </If>

        <If when={control() === "select"}>
          <Select
            testID={props.testId}
            items={shownChoices().map((choice) => ({
              value: choice.value,
              title: choice.title,
            }))}
            value={isBlank(current()) ? null : asText(current())}
            placeholder={example() ?? null}
            searchable={!searchable() && rawChoices().length > 8}
            accessibilityLabel={accessibleName()}
            trigger={
              <View
                testID={`${props.testId}:trigger`}
                class={`${boxClass()} flex-row items-center`}
              >
                <Text class={chosenTitle() !== undefined ? "text-sm text-foreground" : "text-sm text-muted-foreground"}>
                  {chosenTitle() ?? example() ?? ""}
                </Text>
              </View>
            }
            popupClass="rounded-(--radius) border border-border bg-card p-1"
            itemClass="min-h-[36px] justify-center rounded px-2 text-sm text-foreground focus:bg-muted selected:bg-primary selected:text-primary-foreground"
            onChange={(event: { value: string | null }) => {
              draft.set(name(), event.value ?? "");
            }}
          />
        </If>

        <If when={moreVisible()}>
          <Button
            testID={`${props.testId}:more`}
            accessibilityLabel={options.moreLabel}
            disabled={fetching()}
            class={BUTTON_CLASS.secondary}
            onPress={() => void askMore()}
          >
            <Text class={BUTTON_TEXT_CLASS.secondary}>{options.moreLabel}</Text>
          </Button>
        </If>

        <If when={control() === "date"}>
          <DatePicker
            testID={props.testId}
            value={datePart()}
            open={dateOpen()}
            onOpenChange={(event: { open: boolean }) => dateOpen.set(event.open)}
            cleanable={true}
            accessibilityLabel={accessibleName()}
            popupClass="rounded-(--radius) border border-border bg-card p-3"
            headerClass="flex-row items-center justify-between pb-2"
            bodyClass="gap-1"
            rowClass="flex-row gap-1"
            itemClass="min-h-[36px] min-w-[36px] items-center justify-center rounded text-sm text-foreground hover:bg-muted selected:bg-primary selected:text-primary-foreground"
            trigger={
              <View
                testID={`${props.testId}:trigger`}
                class={`min-h-[44px] flex-row items-center rounded-(--radius) border ${borderClass()} bg-background px-3 py-2`}
              >
                <Text class={datePart() !== null ? "text-sm text-foreground" : "text-sm text-muted-foreground"}>
                  {datePart() ?? example() ?? "YYYY-MM-DD"}
                </Text>
              </View>
            }
            onChange={(event: { value: unknown }) => {
              draft.set(name(), typeof event.value === "string" ? event.value : "");
            }}
          />
        </If>

        <If when={fileInput()}>
          <View class="gap-1">
            <Button
              testID={`${props.testId}:pick`}
              accessibilityLabel={accessibleName()}
              disabled={sendingFile()}
              class={BUTTON_CLASS.secondary}
              onPress={pickFile}
            >
              <Text class={BUTTON_TEXT_CLASS.secondary}>{accessibleName()}</Text>
            </Button>
            <If when={sendingFile()}>
              <Text
                testID={`${props.testId}:sending`}
                class="text-xs text-muted-foreground"
              >
                {options.translate("file.on_its_way")}
              </Text>
            </If>
            <If when={!sendingFile() && pickedName() !== undefined}>
              <Text testID={`${props.testId}:name`} class="text-xs text-muted-foreground">
                {pickedName() ?? ""}
              </Text>
            </If>
          </View>
        </If>

        <If when={inputProp() === "html"}>
          <FieldHtml
            testId={props.testId}
            readValue={() => asText(htmlCurrent())}
            label={accessibleName()}
            invalid={error() !== undefined}
            translate={options.translate}
            onChange={(html) => draft.set(name(), html)}
          />
        </If>

        <If
          when={
            !fileInput() &&
            inputProp() !== "html" &&
            control() !== "select" &&
            control() !== "date" &&
            control() !== "flag" &&
            control() !== "records"
          }
        >
          <View class="gap-1">
            <Input
              testID={props.testId}
              value={control() === "datetime"
                ? options.localInstant?.(current())?.replace(" ", "T") ?? asText(current())
                : asText(current())}
              placeholder={
                example() ?? (control() === "datetime" ? "YYYY-MM-DDTHH:MM" : undefined)
              }
              multiline={control() === "multiline"}
              masked={control() === "password"}
              autoComplete={autofill()}
              keyboardType={keyboardType()}
              autoCapitalize={control() === "email" || control() === "password" ? "none" : undefined}
              autoCorrect={control() === "email" || control() === "password" ? false : undefined}
              class={boxClass()}
              accessibilityLabel={accessibleName()}
              accessibilityState={error() !== undefined ? { invalid: true } : undefined}
              onChange={(event) => changeText(event.value)}
            />
            <If when={suggestions().length > 0}>
              <View
                testID={`${props.testId}:suggestions`}
                role="list"
                accessibilityLabel={accessibleName()}
                class="gap-1 rounded-(--radius) border border-border bg-card p-1"
              >
                <Each of={suggestions()} key={(suggestion) => suggestion}>
                  {(suggestion) => (
                    <Button
                      testID={`${props.testId}:suggestion:${suggestion()}`}
                      accessibilityLabel={suggestion()}
                      class="min-h-[36px] justify-center rounded px-2 hover:bg-muted focus-visible:outline-2"
                      onPress={() => pickSuggestion(suggestion())}
                    >
                      <Text class="text-sm text-foreground">{suggestion()}</Text>
                    </Button>
                  )}
                </Each>
              </View>
            </If>
            <If when={drafting()}>
              <View class="gap-1">
                <Button
                  testID={`${props.testId}:draft`}
                  accessibilityLabel={
                    draftingBusy()
                      ? options.translate("agents.drafting")
                      : options.translate("agents.action.draft")
                  }
                  disabled={draftingBusy()}
                  class={BUTTON_CLASS.secondary}
                  onPress={() => void askDraft()}
                >
                  <Text class={BUTTON_TEXT_CLASS.secondary}>
                    {draftingBusy()
                      ? options.translate("agents.drafting")
                      : options.translate("agents.action.draft")}
                  </Text>
                </Button>
                <If when={draftStatus() !== undefined}>
                  <Text
                    testID={`${props.testId}:draft:status`}
                    accessibilityLiveRegion="polite"
                    class="text-xs text-muted-foreground"
                  >
                    {draftStatus() ?? ""}
                  </Text>
                </If>
              </View>
            </If>
          </View>
        </If>

        <If when={scans()}>
          <FieldScan
            testId={`${props.testId}:scan`}
            scan={options.scan}
            translate={options.translate}
            onFill={enterText}
          />
        </If>

        <If when={error() !== undefined}>
          <FieldError
            testId={`${props.testId}:error`}
            message={error() ?? ""}
            announce={draft.numbers.has(name()) ? options.announce : undefined}
          />
        </If>
      </View>
      </If>
    );
  };
}
