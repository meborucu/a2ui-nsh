/**
 * The pure part of the xlarge `Form` matrix (xlarge spec 187).
 *
 * `matrix` names an action the form asks with `{ product }`; its answer draws a
 * grid for a product and its two attributes, quantities typed at once. This
 * module reads that answer (`{ rows, columns }`, each
 * `{ name, values: [{ id, label }] }`) and turns the typed quantities into the
 * `cells` list the submit context carries (`{ values: [rowId, columnId], qty }`),
 * row then column order, quantities as trimmed text, never a float.
 */

/** One value of a matrix axis: its id and the label a person sees. */
export interface MatrixAxisValue {
  readonly id: string;
  readonly label: string;
}

/** One matrix axis: its name and values in display order. */
export interface MatrixAxis {
  readonly name: string;
  readonly values: readonly MatrixAxisValue[];
}

/** The two axes an answer draws: rows and columns. */
export interface MatrixGrid {
  readonly rows: MatrixAxis;
  readonly columns: MatrixAxis;
}

/** Typed quantities, keyed by row id and then by column id. */
export type MatrixQuantities = Readonly<
  Record<string, Readonly<Record<string, unknown>>>
>;

/** One filled cell the submit context sends. */
export interface MatrixCell {
  readonly values: readonly [string, string];
  readonly qty: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  return typeof value === "string" ? value : String(value);
}

function axisOf(raw: unknown): MatrixAxis | undefined {
  if (!isRecord(raw) || !Array.isArray(raw["values"])) {
    return undefined;
  }
  const values: MatrixAxisValue[] = [];
  for (const entry of raw["values"]) {
    if (!isRecord(entry)) {
      continue;
    }
    const id = entry["id"];
    const label = entry["label"];
    if (typeof id !== "string" || id.length === 0 || typeof label !== "string") {
      continue;
    }
    values.push({ id, label });
  }
  if (values.length === 0) {
    return undefined;
  }
  return { name: text(raw["name"]), values };
}

/**
 * The grid an answer draws, or `undefined` when it draws none: a missing or
 * malformed axis, or an axis with no usable value, means no grid. An entry
 * without a non-empty text `id` or a text `label` is dropped.
 */
export function matrixGrid(answer: unknown): MatrixGrid | undefined {
  if (!isRecord(answer)) {
    return undefined;
  }
  const rows = axisOf(answer["rows"]);
  const columns = axisOf(answer["columns"]);
  if (rows === undefined || columns === undefined) {
    return undefined;
  }
  return { rows, columns };
}

/**
 * The non-empty cells of `grid`, in row then column order: each trimmed
 * quantity that is neither empty nor `"0"`, as typed text. A missing grid has
 * no cells.
 */
export function matrixCells(
  grid: MatrixGrid | undefined,
  quantities: MatrixQuantities,
  read?: (row: MatrixAxisValue, column: MatrixAxisValue, value: unknown) => unknown,
): readonly MatrixCell[] {
  if (grid === undefined) {
    return [];
  }
  const cells: MatrixCell[] = [];
  for (const row of grid.rows.values) {
    const rowValues = quantities[row.id];
    if (rowValues === undefined) {
      continue;
    }
    for (const column of grid.columns.values) {
      const value = rowValues[column.id];
      const qty = text(read ? read(row, column, value) : value).trim();
      if (qty === "" || qty === "0") {
        continue;
      }
      cells.push({ values: [row.id, column.id], qty });
    }
  }
  return cells;
}
