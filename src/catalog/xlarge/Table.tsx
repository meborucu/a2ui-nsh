/**
 * xlarge catalog `Table` (`tech.yerly.xlarge/v1`) on Native Shell.
 *
 * Draws `rows` (a data binding, `{"@path": "/deals"}`) under `columns`
 * (`field`, `label` code, `format`, `enumPrefix`, `grow`, `tones`, `toneField`,
 * `unitField`, `below`, `until`). A row press sends
 * `rowAction` with the row's `id` as an A2UI 1.0 `action` event. With
 * `search: true` and a `searchAction`, a search box opens with `searchText`
 * until the person types and sends that action with `searchInput` plus `query`
 * when the person submits it; the agent answers with an `updateDataModel` of
 * the rows. With `listAction`, the More button sends `listInput` plus the last
 * answer's cursor and appends its answer rows. `when` and `unless` hide the
 * whole table as `guardShown` says.
 * A non-empty `group` also offers a grouped card board (first when
 * `boardFirst` is true); cards open their row and keyboard-reachable column
 * choices send `move`, then refresh the current screen. A bound `cards`
 * property instead draws the bound `board` dashboard, including its drop action.
 * With the literal `build: "dashboards.save"`, the dashboard builder draws
 * above the rows or cards and saves the cards it adds.
 */

import { Text, View, computed, effect, signal, type JSX } from "nsh";
import { ResolvedBinding } from "../../core/resolver";
import {
  Button,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "nsh/base";
import {
  unwrapBinding,
  unwrapOptionalString,
  type A2uiComponentProps,
} from "../../renderer/A2uiSurface";
import type { A2uiComponentRenderer } from "../../renderer/registry";
import { BUTTON_CLASS, BUTTON_TEXT_CLASS, sendXlargeAction, sendXlargeActionWithAfter } from "./ask";
import { XlargeBoard } from "./Board";
import { toneColor } from "./Chart";
import { readGuard, type ResolvedXlargeOptions } from "./context";
import { XlargeDashboard } from "./Dashboard";
import { XlargeDashboardBuild } from "./DashboardBuild";
import {
  appendUnit,
  boardMoveBody,
  cellTone,
  eventPayload,
  firstTablePage,
  formatCell,
  formatRange,
  guardShown,
  mergeTablePage,
  tableColumns,
  tablePageInput,
  tableRows,
  type StateTone,
  type TableColumn,
} from "./model";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

interface CellView {
  readonly text: string;
  readonly below: string;
  readonly tone?: StateTone;
}

function rowKey(row: Record<string, unknown>, index: number): string {
  const id = row["id"];
  return typeof id === "string" || typeof id === "number" ? `id:${id}` : `at:${index}`;
}

export function createXlargeTable(
  options: ResolvedXlargeOptions,
): A2uiComponentRenderer {
  return function XlargeTable(props: A2uiComponentProps): JSX.Element {
    const rowsProp = props.bridge.prop("rows");
    const cardsProp = props.bridge.prop("cards");
    const boardProp = props.bridge.prop("board");
    const buildProp = props.bridge.prop("build");
    const columnsProp = props.bridge.prop("columns");
    const titleProp = props.bridge.prop("title");
    const rowActionProp = props.bridge.prop("rowAction");
    const rowOpensProp = props.bridge.prop("rowOpens");
    const searchProp = props.bridge.prop("search");
    const searchActionProp = props.bridge.prop("searchAction");
    const searchInputProp = props.bridge.prop("searchInput");
    const searchTextProp = props.bridge.prop("searchText");
    const listActionProp = props.bridge.prop("listAction");
    const listInputProp = props.bridge.prop("listInput");
    const boardFirstProp = props.bridge.prop("boardFirst");
    const cardProp = props.bridge.prop("card");
    const groupProp = props.bridge.prop("group");
    const groupOptionsProp = props.bridge.prop("groupOptions");
    const groupColumnsProp = props.bridge.prop("groupColumns");
    const groupColumnValueProp = props.bridge.prop("groupColumnValue");
    const groupColumnLabelProp = props.bridge.prop("groupColumnLabel");
    const groupPrefixProp = props.bridge.prop("groupPrefix");
    const moveProp = props.bridge.prop("move");
    const moveFieldProp = props.bridge.prop("moveField");
    const whenProp = props.bridge.prop("when");
    const unlessProp = props.bridge.prop("unless");

    const shown = computed(() => guardShown(readGuard(whenProp()), readGuard(unlessProp())));
    const dashboard = computed(() => cardsProp() instanceof ResolvedBinding);
    const columns = computed(() => tableColumns(columnsProp()));
    const rows = computed(() => tableRows(unwrapBinding(rowsProp())));
    const title = computed(() => {
      const code = unwrapOptionalString(titleProp());
      return code !== undefined ? options.translate(code) : undefined;
    });
    const rowAction = computed(
      () => unwrapOptionalString(rowActionProp()) ?? unwrapOptionalString(rowOpensProp()),
    );
    const searchAction = computed(() =>
      searchProp() === true ? unwrapOptionalString(searchActionProp()) : undefined,
    );
    const query = signal(unwrapOptionalString(searchTextProp()) ?? "");
    let queryEdited = false;
    effect(() => {
      const text = unwrapOptionalString(searchTextProp()) ?? "";
      if (!queryEdited) {
        query.set(text);
      }
    });
    const listAction = computed(() => {
      const action = unwrapOptionalString(listActionProp());
      return action !== undefined && action.length > 0 ? action : undefined;
    });
    const rawAnswer = computed(() => options.answer?.());
    const loaded = signal<readonly Record<string, unknown>[] | undefined>(undefined);
    const page = signal(firstTablePage());
    const fetching = signal(false);
    let waiting:
      | {
          readonly before: Readonly<Record<string, unknown>> | null | undefined;
          readonly rows: readonly Record<string, unknown>[];
        }
      | undefined;
    const drawnRows = computed(() => loaded() ?? rows());
    const group = computed(() => unwrapOptionalString(groupProp()));
    const move = computed(() => unwrapOptionalString(moveProp()));
    const boardSelected = signal(group() !== undefined && boardFirstProp() === true);
    const boardShown = computed(() => group() !== undefined && boardSelected());

    effect(() => {
      const answer = rawAnswer();
      const requested = waiting;
      if (requested === undefined || answer == null || answer === requested.before) {
        return;
      }
      waiting = undefined;
      const merged = mergeTablePage(requested.rows, answer);
      loaded.set(merged.rows);
      page.set(merged.state);
      fetching.set(false);
      options.announce(`${merged.added} rows added`);
    });

    const dispatch = (name: string, context: Record<string, unknown>): void => {
      void props.store.resolver
        .dispatchNodeAction(props.node, eventPayload(name, context), {
          userActivation: true,
        })
        .catch(() => undefined);
    };

    const openRow = (row: Record<string, unknown>): void => {
      const action = rowAction();
      if (action !== undefined && row["id"] !== undefined) {
        dispatch(action, { id: row["id"] });
      }
    };

    const moveRow = (row: Record<string, unknown>, column: string): void => {
      const action = move();
      const body = boardMoveBody(row, group(), action, unwrapOptionalString(moveFieldProp()), column);
      if (action !== undefined && body !== undefined) {
        void sendXlargeActionWithAfter(props, action, body, () => props.store.surfaceId);
      }
    };

    const search = (text: string): void => {
      const action = searchAction();
      if (action === undefined) {
        return;
      }
      waiting = undefined;
      fetching.set(false);
      loaded.set(undefined);
      page.set(firstTablePage());
      const asked: Record<string, unknown> = isObject(searchInputProp())
        ? { ...(searchInputProp() as Record<string, unknown>) }
        : {};
      if (text.trim().length > 0) {
        asked["query"] = text.trim();
      }
      dispatch(action, asked);
    };

    const more = async (): Promise<void> => {
      const action = listAction();
      if (action === undefined || waiting !== undefined || !page().hasMore) {
        return;
      }
      const requested = { before: rawAnswer(), rows: drawnRows() };
      const input = tablePageInput(listInputProp(), page());
      waiting = requested;
      fetching.set(true);
      const sent = await sendXlargeAction(props, action, input);
      if (!sent && waiting === requested) {
        waiting = undefined;
        fetching.set(false);
      }
    };

    const cellClass = (grow: boolean): string =>
      grow ? "min-w-48 flex-1 px-3 py-2" : "w-32 px-3 py-2";

    // One cell as xlarge's client draws it: the range or formatted value with
    // its unit, the muted second line, and the tone word for its colour.
    const cellOf = (row: Record<string, unknown>, column: TableColumn): CellView => {
      const value = row[column.field];
      const text =
        column.format === "range"
          ? formatRange(value, column.until !== undefined ? row[column.until] : undefined)
          : formatCell(value, column, options.translate, options.localInstant);
      const shown = appendUnit(
        text,
        column.unitField !== undefined ? row[column.unitField] : undefined,
      );
      const tone = cellTone(value, shown, column, row);
      return {
        text: shown,
        below:
          column.below !== undefined
            ? formatCell(row[column.below], {}, options.translate, options.localInstant)
            : "",
        ...(tone !== undefined ? { tone } : {}),
      };
    };

    const cellStyle = (tone: StateTone | undefined) =>
      tone !== undefined ? { color: toneColor(tone) } : undefined;

    // A row that opens something is named by its first column, as a link is.
    const rowLabel = (row: Record<string, unknown>): string | undefined => {
      const first = columns()[0];
      return rowAction() !== undefined && first !== undefined ? cellOf(row, first).text : undefined;
    };

    return (
      <If when={shown()}>
      <View testID={`${props.testId}:container`} class="gap-2">
        <If when={buildProp() === "dashboards.save"}>
          <XlargeDashboardBuild table={props} options={options} />
        </If>
        <If when={dashboard()}>
          <XlargeDashboard
            table={props}
            options={options}
            cards={() => cardsProp()}
            board={() => boardProp()}
          />
        </If>
        <If when={!dashboard()}>
        <If when={title() !== undefined}>
          <Text testID={`${props.testId}:title`} role="header" class="text-base font-semibold text-foreground">
            {title() ?? ""}
          </Text>
        </If>
        <If when={searchAction() !== undefined}>
          <Input
            testID={`${props.testId}:search`}
            value={query()}
            placeholder={options.searchPlaceholder}
            accessibilityLabel={options.searchPlaceholder}
            class="min-h-[44px] w-full rounded-(--radius) border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-primary"
            onChange={(event) => {
              queryEdited = true;
              query.set(event.value);
            }}
            onSubmit={(event) => search(event.text)}
          />
        </If>
        <If when={group() !== undefined}>
          <Button
            testID={`${props.testId}:toggle`}
            accessibilityLabel={options.translate(boardShown() ? "list.list" : "list.board")}
            class={BUTTON_CLASS.secondary}
            onPress={() => boardSelected.set(!boardSelected())}
          >
            <Text class={BUTTON_TEXT_CLASS.secondary}>
              {options.translate(boardShown() ? "list.list" : "list.board")}
            </Text>
          </Button>
        </If>
        <If when={!boardShown()}>
        <Table
          testID={props.testId}
          accessibilityLabel={title()}
          class="rounded-(--radius) border border-border"
        >
          <TableHeader class="border-b border-border bg-muted">
            <TableRow>
              <View class="w-full flex-row">
                <Each of={columns()} key={(column) => column.field}>
                  {(column) => (
                    <TableHead class={cellClass(column().grow)}>
                      <Text class="text-xs font-semibold text-muted-foreground">
                        {options.translate(column().label)}
                      </Text>
                    </TableHead>
                  )}
                </Each>
              </View>
            </TableRow>
          </TableHeader>
          <TableBody>
            <Each of={drawnRows().map((row, index) => ({ row, key: rowKey(row, index) }))} key={(entry) => entry.key}>
              {(entry) => (
                <TableRow class={`border-b border-border ${rowAction() !== undefined ? "hover:bg-muted" : ""}`}>
                  <View
                    testID={`${props.testId}:row:${entry().key}`}
                    class="w-full flex-row"
                    role={rowAction() !== undefined ? "button" : undefined}
                    accessibilityLabel={rowLabel(entry().row)}
                    onPress={rowAction() !== undefined ? () => openRow(entry().row) : undefined}
                  >
                    <Each of={columns()} key={(column) => column.field}>
                      {(column) => {
                        // Read each time: a row kept by its place or its id may hold new values.
                        const cell = () => cellOf(entry().row, column());
                        return (
                          <TableCell class={cellClass(column().grow)}>
                            <View class="gap-1">
                              <Text
                                testID={props.testId + ":cell:" + entry().key + ":" + column().field}
                                class="line-clamp-1 text-sm text-foreground"
                                style={cellStyle(cell().tone)}
                              >
                                {cell().text}
                              </Text>
                              <If when={cell().below !== ""}>
                                <Text
                                  testID={props.testId + ":below:" + entry().key + ":" + column().field}
                                  class="line-clamp-1 text-xs text-muted-foreground"
                                >
                                  {cell().below}
                                </Text>
                              </If>
                            </View>
                          </TableCell>
                        );
                      }}
                    </Each>
                  </View>
                </TableRow>
              )}
            </Each>
          </TableBody>
        </Table>
        </If>
        <If when={boardShown()}>
          <XlargeBoard
            testId={props.testId}
            rows={() => drawnRows()}
            group={() => group() ?? ""}
            card={() => unwrapOptionalString(cardProp())}
            groupOptions={() => unwrapBinding(groupOptionsProp())}
            groupColumns={() => unwrapBinding(groupColumnsProp())}
            groupColumnValue={() => unwrapOptionalString(groupColumnValueProp())}
            groupColumnLabel={() => unwrapOptionalString(groupColumnLabelProp())}
            groupPrefix={() => {
              const prefix = unwrapBinding(groupPrefixProp());
              return typeof prefix === "string" ? prefix : undefined;
            }}
            move={() => move()}
            moveField={() => unwrapOptionalString(moveFieldProp())}
            translate={options.translate}
            opens={() => rowAction() !== undefined}
            onOpen={openRow}
            onMove={moveRow}
          />
        </If>
        <If when={listAction() !== undefined && page().hasMore}>
          <Button
            testID={`${props.testId}:more`}
            accessibilityLabel={options.moreLabel}
            disabled={fetching()}
            class={BUTTON_CLASS.secondary}
            onPress={() => void more()}
          >
            <Text class={BUTTON_TEXT_CLASS.secondary}>{options.moreLabel}</Text>
          </Button>
        </If>
        <If when={drawnRows().length === 0}>
          <Text testID={`${props.testId}:empty`} class="px-3 py-2 text-sm text-muted-foreground">
            {options.emptyMessage}
          </Text>
        </If>
        </If>
      </View>
      </If>
    );
  };
}
