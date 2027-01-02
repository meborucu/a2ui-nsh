# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- xlarge hosts can give `numberEdit(input)` for `money`, `decimal` and `number` fields and `decimal` quantity cells. Each edit receives typed, cleared or scanned text through `change(text)`. Before a Form sends, a Wizard advances or sends, or Detail compares a correction, `read()` returns a value for submission or a message that blocks the action and is announced once at the field or below the grid with both cell labels. Defaults and stored values start no edit. Without the option the renderer behaves as before.
- xlarge `Table` reads `build`: only the literal `dashboards.save` draws a dashboard builder above the rows and cards, with a dashboard name and the next card title, kind (`number`, `chart`, `list`, `formula`, translated `dashboards.kind.<kind>`, default `number`), formula, action, measure (default `count`), by and comma-separated columns, every box named by `dashboards.field.<name>`; Add (`dashboards.action.add`) appends the card and clears title and formula only, and Save (`dashboards.action.save`) sends `dashboards.save` with `{ name, cards }` then follows `screen:shell.boards`, clearing the cards only after the host accepts. Any other value or none draws exactly as before.
- xlarge `Detail` in-place correction opens the row `edit` as the bare `Field` a Form would draw, so `input` (`text`, `note`, `number`/`decimal`/`money`/`kurus` as typed text, `date`, `choice`, `record` with `from`/`value`/`show`, `flag`, `records`) and the Field `checks` (`required` shows its error and sends nothing) and `example` work; a `record` sends the option `value`, a `flag` a boolean, a date `YYYY-MM-DD`, an emptied box `null`, an unchanged value nothing. A picker with no options keeps the text box.
- xlarge `Field` draws `input: "html"` as a `RichEditor` rich-text box named by the field label, with keyboard-reachable bold, italic and link buttons named by `fields.html.bold`, `fields.html.italic` and `fields.html.link`; the link button opens a small named address box (Apply and Cancel) and Apply links only an `https://` address with no space, while `javascript:`, `data:` and bare words link nothing. The draft holds the serialized HTML (`""` when the text is only whitespace, not a leftover `<br>`), a `default` HTML value opens in the box, a value written from outside replaces the document without moving the caret while typing, and required/empty shows the field error as other inputs do.
- xlarge `Field` reads `scan` when it is literally `true` and the host gives the new `scan({ signal })` option (the host owns the camera): a keyboard-reachable scan button named by `shell.action.scan` (Basic Catalog `search` icon) below the box calls it, shows the muted `shell.text.scan` line and a named Cancel button that aborts the signal while waiting, fills the draft with a non-empty answer exactly as typing would (checks and the Form submit see it, and a scan never submits), leaves the draft on `null` or an abort, ignores an answer that arrives after Cancel, and shows `shell.text.no_camera` in the destructive tone after a rejection until the next press. A field without `scan`, with any value but `true`, or without the host option draws as before.
- xlarge `Field` reads `article`: a non-empty string draws a keyboard-reachable info mark named by `shell.info` beside the label (a bare or label-less field draws none), pressing it asks `help.article` with `{ id }` (no language option exists, so no `lang`) and the host `answer()` supplies the article, whose first `paragraph` block spans joined are shown under its title in a panel named by `shell.info`; its `shell.info.more` button calls the new host `openArticle(id)` option when given and is absent without it, pressing the mark again or the panel close control closes it, and an unreadable, refused, missing or empty paragraph shows nothing.
- xlarge `Arrange` reads `fields` inside an item: for a shown item with at least one field, a fold button (closed by default, with `aria-expanded`) reads `arrange.inside` with `{count}` when every field is `kept`, else `arrange.fields` with `{name, shown, count}`; opened, the fields draw in order as their translated `label`, plain text when `kept` else a checkbox that toggles `shown`, each with move up / move down (`arrange.move_up` / `arrange.move_down`, disabled at the ends) announced with the same words as item moves. The changed fields stay in the item for `save` and come back from the data model on `reset`; an item without `fields`, or a hidden item, draws as before.
- xlarge `Field` reads `draft` when it is literally `true`: a keyboard-reachable button below the text box, named by `agents.action.draft` (`agents.drafting` while the ask waits, then disabled), asks `agents.draft` with `{ ask: the trimmed box text, purpose: the translated label, for: the enclosing Form submit or "" }`; an empty box asks nothing and says `agents.draft_needs_words`, an answered text `text` fills the draft and says `agents.drafted` so the Form sends it, a refusal says its translated `code` with `params`, and any other answer changes nothing. A field without `draft`, or with any value but `true`, draws as before.
- xlarge `Form` reads `variantChoices`, `variantField`, `variantLabel`, `variantPrompt` and `variantError` (xlarge spec 187): a non-empty `variantField` draft value (default `product`) asks the `variantChoices` action with `{ code }` after a 250 ms pause, a new code clears the pick and cancels the earlier ask, an answer that is not `direct: true` offers its `variants` rows under the translated `variantLabel` with `variantPrompt`, a refusal named by `variantError` opens the picker from `params.choices` (a list or JSON text), and submit sends the picked code under `variantField`; a dialog opener draws `icon` (a Basic Catalog icon name; another name draws none) before its label and `variant: "primary"` as the primary button. A form without these props draws and sends as before.
- xlarge `Field` reads `searchInput` for `record`/`records` pickers without `optionPrefix`: a list longer than 8 rows or carrying a `/_more/<from>` mark shows a named search box that asks the list action named by `from` after a 300 ms typing pause with `searchInput` plus the trimmed `query`, offers the answered rows, and keeps the chosen row first even when a search leaves it out; a named More button while the mark is set sends its cursor, appends the answered `nextCursor` page and announces the number added. A `choice` field, an `optionPrefix` picker and a list of 8 rows or fewer without a mark draw as before.
- xlarge `Form` reads `answer`: when the host's `answer()` holds a non-empty string under that key, it shows `action.answer_once` muted and the value once, below the fields, as a selectable read-only monospaced box named by the same words; a `/` path is made absolute with the new host option `serverOrigin` (documented beside `fileUrl`) and stays the path without it. A form with `answer` keeps its dialog open and its draft after an accepted send and follows no `after`, as xlarge's web client; a form without `answer` draws and sends as before.
- xlarge `Field` reads `links` for `input: "flag"`: the translated sentence labels the checkbox with each phrase as a keyboard-reachable, phrase-named link that calls the host `openUrl` (a `/` path passed as it came for the host to resolve; an unsafe scheme or no `openUrl` stays plain text), every occurrence links, a phrase missing from the sentence is appended, pressing a link does not toggle the flag, and a flag without `links` draws as before.
- The pure exported `xlargePageTitle(root, model, translate)` function gives hosts xlarge's web-client screen title: a non-empty root `heading` value with optional `headingPrefix`, then `title ?? pageTitle`, so navigation can title any xlarge root without changing component drawing.
- xlarge `Table` draws bound `board`/`cards` dashboards with number, chart, list and formula cards and a keyboard-reachable drop action that follows `screen:shell.boards`.
- xlarge `Columns` keeps a child with literal `sticky: true` 80pt from the top while the columns are side by side; compact stacked columns continue to scroll normally.
- xlarge `Table` draws grouped rows as an accessible card board with translated labels and counts, a rows/board toggle, card opening, and keyboard-reachable moves that send `move` before refreshing the current screen.
- xlarge `Card` translates non-empty headings with `headingPrefix` and draws the bound `state` as a visible, accessibly named badge translated with `enumPrefix` and coloured by `tones` through Chart's tone mapping.
- xlarge `Field` reads `labelParams`, data-bound `optionsAt` (winning over inline `options`), and debounced `suggest` asks with keyboard-reachable answers that fill the draft only when picked.
- xlarge `Field` draws `input: "file"` as a keyboard-reachable pick `Button`, named by the field's label, when the host gives the `upload` option: it calls `upload({ accept, retention })` with the surface's strings, shows `file.on_its_way` while sending with the button disabled, puts the answered attachment `id` in the draft and shows its `name` muted, treats `null` as a cancelled pick (the draft stays empty, nothing shows), and shows a rejection as that field's error (`file.failed`). Without `upload` the field draws the text box as before.
- xlarge `Table` reads `listAction` and `listInput` for cursor-paged More requests through the host's `answer()` seam, appends answer rows, announces the number added, and restarts paging on a new search.
- xlarge `Form` reads `matrix` and `matrixField`: a non-empty product draft (default `product`) asks the matrix action after 300 ms through the host answer seam, the answer rows and columns draw a decimal-keypad quantity grid whose accessible names use both axis labels, a product change clears it, and submit sends the non-empty, non-zero trimmed cells as `cells` in row then column order. A form without `matrix` sends exactly the context it did before.
- xlarge `Form` reads `confirm` (asks first; only yes sends and no keeps the draft) and `after` (a successful send follows `screen:<after>` with an empty context), matching captured xlarge forms.
- xlarge `Table` reads four column properties the 2026-11-24 captures send: `tones` (the cell's colour by raw value or `toneField`, in Chart's tone words, with the text still shown), `unitField` (the row's unit after a non-empty value), `below` (a muted second line from another row field) and `until` with `format: "range"` (`"low – high"`, `"≥ low"`, `"≤ high"` or nothing, each end through the decimal format from its text). `Detail` reads `unitField` and `tones` in `rows` through the same cell code; `Preview` lists named draft fields, not columns.
- xlarge `Field` draws `input: "flag"` as a checkbox and `input: "records"` as a checkbox per row under `/<from>`; the draft holds a boolean for a flag and the chosen `value` keys in row order, and a required flag is held only by `true` while a required records list needs a choice.
- `examples/xl-phones/` draws three fictional XL screens (the ERP Customers list and edit form, an xlarge registration `Form`, and an xlarge `Card` summary) on the iOS simulator and the Android emulator. `just run-ios` / `just run-android` boot a device when needed and shut it down after; `phone_walk.test.tsx` covers touch, typing, a single Save tap and a touch scroll, with small screenshots in `docs/assets/phones/`.
- `MessageProcessor.addCatalog(catalog)`, as A2UI 1.0 defines it
  (google/A2UI #3304): a catalog added after the processor is built serves
  later `createSurface` messages only; a surface keeps the catalogs it was
  created with, and an ID the processor already holds is refused with
  `A2uiCatalogError`. `just conformance` now runs `core/add_catalog.yaml`
  (28/28 suites, 715 cases passed).
- `just package-tui` packages the ERP Customers example as a terminal app (`nsh package --target tui`) into `target/erp-tui/` and checks its files; the README says how to run and package the terminal target, and gap 14 in `docs/architecture.md` records what was measured on Linux with `nsh` 0.10.1.

### Fixed
- An expression that cannot be evaluated on the device, such as a broken `formatString` template or a `regex` pattern the safety check refuses, is reported through `onError` with the `surfaceId` (`EXPRESSION_ERROR`, or `CATALOG_ERROR`, with `skipValidation`, for a catalog that is not loaded) when it stands in a binding, a check or an accessibility field. Before, the text stayed empty or the check failed with no word to the host. A failure is reported once while its component stays mounted, not at every data change or for every list row.
- xlarge `Table` draws the new values of a row it keeps. A row without an `id` is kept by its place and one with an `id` by that `id`, and its cells stayed as they were first drawn when another answer came, so a statement asked for another period showed the figures of the one before.
- An action is done only when the host took it: `onAction` may return a promise, and a pending one, a rejection or `false` keeps the form's draft and its retry key, the message being written, and a waiting step. A renderer with no `onAction` no longer shows a step as taken. What a person typed while an earlier save was on its way stays. A step that replaces another at the same place asks for its own confirmation.
- Only a press counts as user activation. A follow-up screen, a delayed search and a lookup by code no longer pass for one, and `userActivation` is `false` when a caller leaves it out.
- xlarge `Image` and `QrCode` ask the host before a picture comes from the network: the new `allowRemoteImage(url)` option decides, for the addresses `fileUrl` answers too. Without it an address written in the data itself is not fetched, and the placeholder or the code drawn on the device stands in; `fileUrl`, assets and image data work as before.
- The root `App.tsx` mounts its component, so `nsh run .` shows `a2ui-nsh 1.0` instead of an empty window, terminal or page.

- Basic Catalog controls carry their own accessibility fields where the `nsh/base` host takes them, instead of a role-less box around them that screen readers skip: the A2UI `description` of `Button`, `CheckBox`, `ChoicePicker`, `Tabs` and a date-and-time `DateTimeInput`, the text of a failed check on `CheckBox`, `Slider`, `DateTimeInput` and `ChoicePicker`, and the invalid state of `CheckBox` and `ChoicePicker`. A `ChoicePicker` with no visible option draws no group, so with `live: "assertive"` its description stays on the `alert` box around it. `hidden` and the live region still cover the whole component with its check messages (#1).
- Basic Catalog `Button` and `CheckBox` with `live: "assertive"` stay a button and a checkbox for screen readers: the `alert` role is on the box around them, beside the live region, and no longer replaces the role of the control, which on the web also cost the checkbox its checked state.
- `tests/conformance/root.test.sh` (the first step of `just test`) and `scripts/a2ui-conformance-root.sh` run on Windows Git Bash: the test passes its temp folder and repository root to native `git` and `just` as `cygpath -m` paths when `cygpath` exists, and the resolver reads the checkout HEAD from inside the folder, so a `/tmp` path or a non-ASCII user name no longer stops them. Linux and macOS run as before.
- Basic Catalog `DateTimeInput` reads every A2UI ISO 8601 form (date, `HH:MM[:SS[.fff]]`, date-time joined by `T`, `t` or a space, with `Z` or a `±HH:MM` / `±HHMM` / `±HH` offset) into `DatePicker` / `TimeField` and writes an edit back in the shape of the value it replaces: its zone and seconds stay, so editing `2026-10-15T10:30:00Z` no longer drops the `Z` and moves the instant; a value that is not one whole ISO form shows no date and `00:00` instead of a partly read one (#4).
- Basic Catalog `Slider` treats a `steps` that is not an integer >= 1 (such as `2.5`) as omitted, so the slider stays continuous, as for `0` or a negative; before, `2.5` became 2 divisions. The `steps` to `step` mapping and its edge cases (missing, `0`, negative, non-integer, non-integer range, `min == max`, `min > max`) are written down in `docs/catalog-parity.md` and tested.
- Basic Catalog `Slider` writes its value on the `nsh` 0.10.0 web target: that runtime reports a drag only through `nsh/base` `Slider`'s `onChangeEnd`, never `onChange`, so the bound value (and any `@checks` on it) never changed in a browser. `BasicSlider` now writes from both, skipping a write that would not change the bound value.
- xlarge `Table` follows `when`/`unless` for its rows, board, search box and More button, and opens search with `searchText`, following server updates until the person types.
- xlarge `Form` sends the record's `version` read at submit time (a literal as it is; absent or null adds nothing) and follows `when`/`unless` for the whole form, dialog opener included.
- xlarge `Button` and `Detail` follow `when`/`unless`, and `QrCode` follows `when`, so guarded components appear and disappear with their bound data and hidden buttons cannot be pressed.
- xlarge `Field` follows `when`, dropping a hidden field's draft value, and `Metric` draws a Basic Catalog `icon` decoratively beside its label.
- `sanitizeMediaUrl` accepts an upper- or mixed-case `asset:` scheme (`ASSET:`, `Asset:`) and returns the URL unchanged, since URL schemes are case-insensitive (RFC 3986 §3.1); other schemes and asset URLs without a `/` path stay refused.
- `resolveLocalRef` accepts an array index only as RFC 6901 `0` or `[1-9][0-9]*`, so `01` and an empty token no longer resolve.
- The phone app pads for the safe area (notch and home indicator), and the form `Scroll`s set `keyboardShouldPersistTaps="handled"` so the first Save tap after typing is not swallowed. xlarge `Detail` clamps a long value to one line with an ellipsis instead of breaking an address mid-word (`src/catalog/xlarge/Detail.tsx`).
- A `createSurface` `metadata`, `callRendererFunction` `callFunction.args`,
  and an `agentFunctionResponse` `value` are now held to the global depth
  limit (50) counted from the message root, as A2UI 1.0 does (metadata and
  the response value sit at depth 2, `args` at depth 3). One container past
  the limit is refused with `RECURSION_LIMIT_EXCEEDED`; scalars are never
  refused. Before, they carried no JSON depth check of their own. Nested
  `@call`s in `args` now meet this limit before the RPC call depth (32).
- A long list can be shortened, and its surface deleted, within the 2 s `nsh` gives one call: dropping a data subscription no longer searches all the others. With 10,000 rows the call was stopped halfway, so a deleted surface stayed in the store and a new one with its ID was never shown.

### Changed

- Runs on `nsh` 0.11.1 (was 0.10.1): the pins, install lines and CI workflow move. The breaking changes on the way are those of 0.11.0, and none needed a code change; 0.11.1 adds only fixes and speed. `docs/conformance.md` records the review and the results.
- Runs on `nsh` 0.10.0 (was 0.9.0): every pin, install line, CI workflow, docs, and source version comments move to 0.10.0, and `docs/upstream.toml` records it measured on `nsh` 0.10.0 (`138a434`), 2026-12-17. Every v0.10.0 breaking change was reviewed: no `Combobox`, no `ref` on `Slider`, no macOS `nsh package` command, no Rust crates or updater/package APIs, no custom theme tokens in the manifests, no `selectionColor`, no `nsh` navigation, no `LayoutAnimation`, custom pan responder, `Carousel`, or `Resizable`, no focus enter/exit listeners or `inputModality` checks, valid finite style values, readable manifests, no `nsh-core` linkage, and no packaging file overlap. The only test-driver changes (`app.type`/`app.clear`/`app.submit` keeping input modality and macOS `app.layout` before scroll-view transforms) do not affect the existing tests. `docs/conformance.md` records the full review and the 0.10.0 results. The narrower `nsh` 0.10.0 prop types failed `nsh check` with 22 TS2769 errors and are fixed with the nsh exported types: roles map through `mapAccessibilityRole`, List direction maps through `mapFlexDirection`, and the Divider style is typed as `ViewStyle`, with unit tests for the two mappers. The measured probes pass unchanged on `nsh` 0.10.0 (`138a434`), and the cited `nsh` type lines were re-checked against the regenerated `.nsh/types` and corrected (`ComponentHostProps` 188, `TimeFieldProps` min/max 5766-5768, `SliderProps.step` 5405, `VideoHostProps.poster` 1559, `open()` docs 560). `just lint` passes with cached TypeScript 7.0.2, `just test` passes (134 test files, 1917 tests; 1918 nsh tests plus 6 conformance-root checks after the `Slider` web fix), `just test-web` and `just package-web` pass on the 0.10.0 web runtime, `just build` passes (type check skipped), and `just conformance` needs the absent `google/A2UI` checkout.
- Runs on `nsh` 0.9.0 (was 0.7.2): every pin, install line, CI workflow,
  docs, and source version comments move to 0.9.0, and `docs/upstream.toml`
  records it measured on `nsh` 0.9.0 (24aaed6), 2026-12-16. The measured
  `nsh` gaps in `docs/architecture.md` are re-checked on 0.9.0:
  `ComponentHostProps` now carries the view accessibility props and the
  headless probe shows a host keeps description and hidden (the transparent
  wrapper stays unchanged); the host-only `application` startup warning is
  gone; `Video` has a `poster` prop (the `<Image>` overlay stays);
  `nsh package --target tui` now exists (not run); and the QuickJS `Intl`,
  `DatePicker`/`TimeField` ISO values, horizontal `List`, press-bubbling,
  `Slider` step, icons, `TextView` Markdown, TUI cells, web and phone gaps
  keep their recorded status. The two 0.9 test failures are fixed: the
  measured host accessibility probe expects the props kept, and the xlarge
  `Field` empty-`optionsAt` test closes each empty `Select` listbox with
  Escape (0.9 opens an empty listbox that covers the triggers); both keep
  their checks. README now lists all 22 registered xlarge components (13
  before). `just test` (134 test files, 1914 tests) and `just build` pass;
  `just check` (TypeScript 7 download), `just conformance` (absent
  `google/A2UI` checkout), and the TUI/Web/phone target suites could not run
  here, as recorded in `docs/conformance.md`.
- Runs on `nsh` 0.7.2 (was 0.7.1): every pin, the install line, and CI
  move to 0.7.2. The measured `nsh` gaps in `docs/architecture.md` are
  re-checked on 0.7.2; the two changes expected for this move (a `Video`
  `poster`, #3398, and component hosts taking the view accessibility props,
  #3408) are not in the installed v0.7.2 build, so `BasicVideo` keeps its
  `<Image>` poster overlay and the accessibility wrapper stays, now pinned
  by `src/catalog/basic/measured/host_a11y.test.tsx`. Headless `just test`
  (1241 tests) and `just build` pass; `just lint` (TypeScript 7 download),
  `just conformance` (absent `google/A2UI` checkout), and the `tui` / `web`
  suites (runtimes not installed) could not run in the measuring environment,
  as recorded in `docs/conformance.md`.
- The `tui` and `web` real-target suites run green on `nsh` 0.7.2
  (`just test-tui`, `just test-web`). Steps on a real target cost real
  display frames, so the catalog forms test and the ERP TUI walk steps take a
  90 s timeout instead of the 30 s default; no step or check changed. Gaps 10,
  11, 14, 15 and 16 in `docs/architecture.md` record what 0.7.2 shows on
  those targets.
- The conformance harness reads the upstream suites and writes the
  executed-case manifest from the `nsh test` VM itself, with its own
  `fs/promises` and `process.env`; the headless `platform: "macos"` bridge
  app (`tests/conformance/App.tsx`) and its `conformance.*` host grant are
  removed. `just conformance` passes the same cases and writes the same
  manifest records.
- The `nsh` notes measured only on 0.6.1 are re-measured headless on 0.7.1
  (2026-11-27). Presses still reach only the innermost pressable view,
  `DatePicker` / `TimeField` still drop `""` and timezone suffixes, and
  `<List horizontal>` still needs a fixed height; each now has a regression
  test under `src/catalog/basic/measured/`. The outer `nsh test` VM is no
  longer `Os::Web` (it reports `ios` and reads granted files itself); the
  conformance bridge app stays until a separate change removes it. The TUI
  `List` clipping note is not re-measured (no 0.7.1 `tui` runtime here).
- Follows `google/A2UI` `36725ee` (was `496df0e`, measured 2026-11-27):
  the pin, CI, and the clone line move; `just conformance` passes 712 cases
  (was 705), 51 documented skips. Nested function calls no longer have a
  depth limit of their own (`ValidationConfig.maxFunctionCallDepth` is
  removed); the global depth limit of 50 bounds them, counted from the
  message root for components. `callRendererFunction` now rejects, with
  `INVALID_FUNCTION_CALL`, a call whose nested `@call` or `${...}` template
  reaches a `rendererOnly` function or one that needs a user gesture, and
  checks static nested calls before any argument runs.
  `MessageProcessor.addCatalog` (`core/add_catalog.yaml`) is known and not
  yet followed (`docs/conformance.md`).

- Runs on `nsh` 0.7.1 (was 0.7.0): every pin, the install line, and CI move
  to 0.7.1. None of its 23 commits changes what `a2ui-nsh` draws: no `List`
  or table is kept under `display: none` (#3193), and the web part gates
  (#3238), nshm reading (#3225, #3232), and macOS scroll-indicator (#3192)
  and nested run-loop (#3191) fixes reach no code here. The measured `nsh`
  gaps in `docs/architecture.md` are re-checked on 0.7.1; none moves.
- Runs on `nsh` 0.7.0 (was 0.6.1): every pin, the install line, and CI move
  to 0.7.0, and the measured `nsh` gaps in `docs/architecture.md` are
  re-measured.
- Live regions use `nsh` 0.7's plain `accessibilityLiveRegion` prop, which
  the screen reader reads on Android, macOS, Windows, Linux, and the web;
  `useLiveRegionAnnouncement` announces only where the platform does not
  (iOS, the terminal), so nothing is heard twice. New exports
  `mapNativeLiveRegion`, `liveRegionReadingFor`, `NativeLiveRegion`, and
  `LiveRegionReading`; `mapAndroidLiveRegion` is deprecated.
- `just conformance` runs its suites one at a time (`nsh test --jobs 1`), so
  the executed-case manifest keeps every suite's records.

### Added

- Renderers for xlarge's own A2UI 1.0 catalog (`tech.yerly.xlarge/v1`):
  `Card`, `Field`, `Form`, and `Table`, enough to draw its `crm.deals` screen,
  with a `translate` seam for its i18n codes (spec 003).
- xlarge's `Text`, `Toast`, `Refusal`, `Image`, and `QrCode` (spec 003,
  round 2), with renderer options `toastMs`, `backLabel`, `dismissLabel`, and
  a pure QR encoder (`encodeQr`, no new dependency).
- xlarge's `Columns` (side by side when wide, stacked when narrow), `Detail`
  (its `update` sends the edit action), `Metric` (value and change formatted
  from text, coloured by `better`), and `ChequeLeaf` (states through
  `translate`) (spec 003, round 2), with the renderer option `editLabel`.
- xlarge's `Chart` (a sparkline, line, bars, or donut on a `Canvas`, values
  and an exact `sum` from text; a table in a terminal), `Calendar` (the month
  `calendar.month` answers, its items opening their own screens), and
  `Conversation` (a record's talk: write, tell, react, take back) (spec 003,
  round 2), read as xlarge's screens and server send them, with the renderer
  options `terminal`, `weekdayLabels`, and `monthLabels`.
- `NodeResolver.dispatchNodeAction` to send an action payload on behalf of a
  node (spec 003).
- `docs/catalog-parity.md`: components drawn per catalog.
- `just test` also runs `tests/fixtures/`.
- Tests for `nsh` 0.7: the deepest tree the validator allows stays under the
  1024 view limit, Modal's backdrop closes on a press at its corner, and Card's
  label and description read through `app.accessibility()`.

## [0.1.0] - 2026-11-23

First release.

### Added

- A2UI 1.0 protocol core in zero-dependency TypeScript: data model and RFC 6901
  pointers, expressions, catalog registry, message processor, validator, all 14
  Basic Catalog functions plus `@index`, actions, and renderer/agent function
  routing (spec 001).
- An `nsh` signal-store bridge, a TSX renderer, and all 18 Basic Catalog v1
  components, including `Slider`, `Video`, and `AudioPlayer` (specs 001 and 002).
- Upstream YAML conformance harness for the pinned `google/A2UI` C1-C6 suites,
  with an executed-case manifest and a documented skip list (specs 001 and 002).
- 18-component real-target suites for headless, macOS AppKit, TUI, and Web/WASM,
  plus a static Web package for the ERP example (spec 002).
- ERP Customers example driven by A2UI JSON, with search, tabbed edit form,
  validation, delete confirmation, and loading, empty, and error states
  (spec 001).
- Weekly compatibility build against the latest `nsh` release (spec 001).
- `MessageProcessor` seam for a future Rust core (specs 001 and 002).
