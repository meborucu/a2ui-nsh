# Conformance & Compatibility

`a2ui-nsh` validates its protocol core and TSX adapter directly against upstream [`google/A2UI`](https://github.com/google/A2UI) language-agnostic YAML conformance suites (`conformance/core/*.yaml`, `conformance/adapter/markdown_subset.yaml`, `conformance/e2e/*.yaml`) at the commit pinned by `a2ui_conformance_pin` in the Justfile (Apache-2.0).

No upstream YAML suite files are copied into this repository; `just conformance` reads them from `A2UI_CONFORMANCE_ROOT` (default `target/refs/google-A2UI`) with the `nsh test` VM's own `fs/promises` (`tests/conformance/harness.ts`, no bridge app) and a zero-dependency TypeScript YAML parser (`tests/conformance/yaml.ts`). The runner `nsh.json` the recipe writes under `target/conformance-run/` grants reads of the suite root and `target/`, writes to `target/` (the manifest), and the `A2UI_CONFORMANCE_ROOT`, `A2UI_CONFORMANCE_MANIFEST`, and `PWD` environment names, nothing more.

## Running Conformance Locally

Fetch the upstream `google/A2UI` repository into `target/refs/google-A2UI` (the default path expected by the `conformance` recipe), then run `just conformance`:

```bash
# Fetch the upstream google/A2UI conformance suites
git clone https://github.com/google/A2UI target/refs/google-A2UI

# Requires the checkout at the commit pinned by a2ui_conformance_pin
just conformance

# Or point at another checkout of google/A2UI
just conformance /path/to/google-A2UI
```

`just conformance` checks that the checkout HEAD equals `a2ui_conformance_pin` (Justfile). On a mismatch it refuses with the HEAD, the pin, and the `git fetch`/`git checkout` command that fixes it. From a git worktree with an empty `target/`, it falls back to the main checkout's `target/refs/google-A2UI`. An explicit argument or `A2UI_CONFORMANCE_ROOT` always wins over that fallback.

`just conformance` writes an executed-case manifest in JSON Lines format to `target/conformance-manifest.jsonl` matching upstream `executed_case_manifest.schema.json`. Every skip list is strictly enforced: any stale skip entry fails the suite.

## Stage Coverage (C1–C6)

Last measured on `nsh 0.11.1 (9b9260c)` against `google/A2UI` `36725ee` (2026-12-26), with the C5 harness's `invoke` step marked as a press ([why, and the result without it](#nsh-0111-upgrade-2026-12-26)) and the same counts as on `nsh 0.7.2` (2026-11-27): **28/28 test suites pass** (`715` upstream cases passed, `0` failed, `51` documented skips across 30 YAML files, `0` adapter conformance skips, plus capability-sandbox denial tests). Following `MessageProcessor.addCatalog` added `core/add_catalog.yaml` (3 cases) to the run, which passed 27/27 suites and `712` cases before. Against the previous pin `496df0e` the same run passed `705` cases; the 7 new ones are in `core/rpc_functions.yaml` (33 → 40). See [`google/A2UI` `36725ee`](#googlea2ui-36725ee-measured-2026-11-27).

## `nsh 0.11.1` upgrade (2026-12-26)

The pin moves from `nsh 0.11.0` (`02c8f4f`) to `nsh 0.11.1` (`9b9260c`), a release of fixes and speed only: its notes name no breaking change and no new API, and nothing in this repository needed a code or test change. The breaking changes since 0.10.1 are those of 0.11.0, listed in the next section.

| Check (Linux x86_64) | `nsh 0.11.1` |
|---|---|
| `just check` | Pass: 5 projects |
| `just test` | Pass: 137 test files, 1988 tests plus 6 conformance-root checks |
| `just conformance` (`google/A2UI` `36725ee`), `invoke` step not marked as a press | 27/28 suites: `function_action_without_event` in `core/node_resolution.yaml` fails |
| `just conformance`, `invoke` step marked as a press | Pass: 28/28 suites, 715 cases passed, 51 documented skips |
| `just build` | Pass |
| `just test-tui` | Pass: 23/23 |
| `just test-web` | Pass: 21/21 (headless Chrome 159) |
| `just package-tui`, `just package-web`, `just walk-macos`, `--target ios` / `--target android` | Not run |

The one failing suite does not come from `nsh`: 0.11.0 gives the same 27/28 on `820d579`. Since #20 (`6e1479d`) `userActivation` is `false` when a caller leaves it out, and the C5 harness (`tests/conformance/c5_resolver_scaling.suite.ts`) did not say that its `invoke` step is a press, so `openUrl` was refused.

## `nsh 0.11.0` upgrade (2026-12-26)

The pin moves from `nsh 0.10.1` (`b799cb0`) to `nsh 0.11.0` (`02c8f4f`). The release notes were reviewed against every breaking change; none required a code or test change. Each version ran the same checks in its own worktree, with its own generated `.nsh/types`.

### `nsh 0.11.0` changes

| Breaking change | a2ui-nsh |
|---|---|
| Folder and save dialogs move to `FileDialog` | Not used: no `Picker`, `pickFolder` or `pickSavePath`; the host owns file picking through the `upload` option. |
| `DataTable` follows the key order of `columns`, and its rows stay live while `loading` | Not used: xlarge `Table` is built from views, not `DataTable`. |
| Shared elements morph by default | Not used: no shared element props. |
| `NavStack` changes pages at once on desktop | Not used: no `nsh` navigation. |
| `Select` and `Combobox` popups on desktop grow to fit their widest item; lists take the width their style gives | Reaches the `Select` of xlarge `Field`: its `popupClass` sets no width, so by the release notes a long option now widens the popup instead of wrapping. The new default is kept. Its headless tests pass; the popup was not looked at on a desktop. No `Combobox`. |
| Windows inputs correct misspelled words while `autoCorrect` is on (the default) | Reaches every `Input` that leaves `autoCorrect` unset, among them Basic `TextField` and xlarge `Field` text. Masked, e-mail, password and link-address fields already set `autoCorrect={false}`. Not changed and not measured on Windows. |
| `Menu` opened with the pointer takes typed letters | Not used: no `Menu` or `ContextMenu`. |
| Text selection stays while a button, control or link outside the text is pressed | Reviewed: no code reads or clears a text selection. |
| Packaged apps ignore `NSH_APP_DIR` | Not used: no code, recipe or workflow sets it. |
| Android targets API 36 by default | Reaches `just run-android`: `examples/xl-phones/nsh.json` sets no `android.targetSdk`. Not run here. |
| macOS launch links, `nsh-extra` / `nsh-icon`, helper program signing | Not used: no `UrlScheme`, no such module and no `assets`. |
| `DiffView` annotations, GPU views, Rust API changes | Not used: no `DiffView`, GPU view or Rust crate. |

## Results on `nsh 0.11.0` (2026-12-26, Linux x86_64)

Measured on `07baee9`, before #20.

| Check | `nsh 0.10.1` | `nsh 0.11.0` |
|---|---|---|
| `just check` | Pass: 5 projects | Pass: 5 projects |
| `just test` | Pass: 134 test files, 1954 tests plus 6 conformance-root checks | Pass: the same counts |
| `just conformance` | Pass: 28/28 suites | Pass: 28/28 suites, 715 cases passed, 51 documented skips (`google/A2UI` `36725ee`) |
| `just build` | Pass | Pass |
| `just test-tui` | Pass: 23/23 | Pass: 23/23 |
| `just test-web` | Pass: 21/21 | Pass: 21/21 (headless Chrome 159) |
| `just package-web`, `just walk-macos`, `--target ios` / `--target android` | Not run | Not run |

## `nsh 0.10.0` upgrade (2026-12-17)

The pin moves from `nsh 0.9.0` (`24aaed6`) to `nsh 0.10.0` (`138a434`). The release notes were reviewed against every breaking change; none required a behavior change, but the narrower prop types in 0.10.0 made `nsh check` fail with 22 TS2769 errors (17 `AccessibilityRole`, 4 `flexDirection`, 1 `ViewStyle`). They are fixed with the nsh exported types and typed mappers (`mapAccessibilityRole`, `mapFlexDirection`) plus unit tests. The installed `nsh` reports `nsh 0.10.0 (138a434)`, and the headless suites and bundle build were re-run on it after the pin and comment updates, with `.nsh/types` regenerated and every cited `nsh` type line re-checked: `just lint` passes with the cached TypeScript 7.0.2 compiler (`NSH_TSC` pointing at `@typescript/typescript-darwin-arm64` 7.0.2; the plain download is still refused with `Operation not permitted`), `just test` passes (134 test files, 1917 tests at the time; 1918 nsh tests plus 6 conformance-root checks after the Slider fix below), and `just build` passes (its type check is skipped when the download is refused). The measured probes (`host_a11y`, `press_innermost`, `horizontal_list`, `date_values`) pass unchanged on 0.10.0; no expected value was changed.

### `nsh 0.10.0` changes

| Breaking change | a2ui-nsh |
|---|---|
| `Combobox` and `Slider` refs are component refs (`ComboboxRef` / `SliderRef` with `focus()`; use `.node` for the host view) | Not used: no `Combobox`; `BasicSlider` and `BasicAudioPlayer` pass no `ref` to `Slider`. The refs used are `ViewRef` callbacks on `View` (`ValidationFeedback`, `Modal` trigger). |
| `nsh package --target macos` signs only with `--sign` | Not used: no macOS package command; `just package-web` runs `nsh package --target web`. |
| wgpu 30 | Not used: no Rust crates or `nsh-gpu`. |
| Updater and package Rust APIs (`check_package`/`check_extension` host profile, `Contents::new`, `verify_package`/`load_package`) | Not used: no Rust crates. |
| Rust enums and structs gain members (`ScreenAnimation::Shared`, new `EventKind`s, `Key::PrintScreen`, `Op::CreateTemplate`, `VerticalAlign`, `WindowLevel`, `Environment`, `ui_scale`, `fadingEdge`, `ResolvedTextStyle`, `Op::Draw`, canvas decode) | Not used: no Rust code or nshm. |
| Theme tokens drive Tailwind steps (`radius-<step>`, `text-<step>`, `text-<step>--line-height`, numeric `font-weight-*`) | Not used: the manifests define no `theme`; the generated default tokens contain shadcn color tokens and numeric `radius` only, not step or weight tokens. Classes use `rounded-(--radius)` and Tailwind defaults. |
| Selection colors (translucent `selectionColor` keeps its alpha, opaque is a tint, touch handles use the opaque color) | Not used: no `selectionColor` is set on any view or editor. |
| Event and focus order (effects run once after an event handler returns; focus exits before entries; shortcut focus ring and `inputModality`) | Reviewed: components use `effect()` for derived side effects and reporting, and no event handler depends on intermediate effect flushes (reads inside a handler still see each write). No `onFocusIn`/`onFocusOut` listeners or shortcut focus-ring/modality checks exist. |
| `nav.pop()` at the root no longer fires `onChange` | Not used: no `nsh` navigation; the phone demo keeps its own screen signal. |
| `LayoutAnimation.configureNext` callback waits for delays and durations | Not used: no `LayoutAnimation`. |
| Blocking JS responder stops pans around it | Not used: no custom responder or pan code; scrolling uses `Scroll`, `List`, and `ScrollView`. |
| `Carousel` slide order on direction flip; `Slider` follows its own subtree direction | Not used: no `Carousel`; sliders run in the default left-to-right subtree. |
| Enabled `Resizable` dividers are Tab stops on Windows, Linux and web | Not used: no `Resizable`. |
| Fit-content text keeps its longest word whole | Reviewed: `BasicText` keeps its `numberOfLines`/`textOverflow` style and existing layout checks pass. |
| macOS popups are non-activating panels | Not used directly: `Select` and `DatePicker` popups are `nsh/base` components; headless tests are unchanged. |
| iOS system menus keep their order when opening upward | Not used: no iOS system menus. |
| `nsh run --target ios` installs the development host under the app id/name/icon with its own keychain and data container | Not used: no `nsh run --target ios` command in this repository; phone checks run through `nsh test`. |
| JavaScript engine quickjs-jit 0.15.0 (OOM/internal errors not catchable; earlier bytecode rebuilt) | Not used: no code catches engine OOM/internal errors; `just build` rebuilds bytecode from source. |
| Stricter checks (invalid style values, unreadable `nsh.json`, two linked `nsh-core`, overlapping/gapped package files) | Reviewed: every style literal is valid positive/finite (and `weightStyle` accepts only finite non-negative weights), all manifests are valid JSON, there are no Rust crates, and only `nsh package --target web` is used. |
| Tests: `app.type`, `app.clear`, `app.submit` keep input modality; send a hardware key where a test relied on them for it | Reviewed: no test reads `inputModality`; the table search tests pass a line break inside `app.type`, which remains the single-line return key. |
| Tests: `app.layout` on macOS reports layout before visual transforms inside scroll views | Reviewed: the macOS layout probe (`measured/horizontal_list.test.tsx`) reads a horizontal `Scroll` at offset 0; other layout checks are not inside a scrolled macOS view. |

### `Slider` on the `nsh 0.10.0` web runtime

Not in the release notes, measured on `nsh 0.10.0` (`138a434`) with `--target web`: a drag on an `nsh/base` `Slider` reaches its `onChangeEnd` with the released value but never its `onChange` (headless, both fire). A bare `Slider` with no a2ui-nsh code behaves the same, so the accessibility-role, `flexDirection` and `Divider` type mappers are not involved. `BasicSlider` wrote its binding only from `onChange`, so on the web the bound value never moved and the catalog suite's "Discounts above 40% require approval." check never showed. `BasicSlider` now writes from both handlers (`sliderValueHandlers`) and skips a write that would not change the bound value.

## Results on `nsh 0.10.0` (2026-12-17, macOS arm64)

| Check | Result |
|---|---|
| `just lint` (`just check`) | Pass with cached TypeScript 7.0.2 (`nsh check --tsc` / `NSH_TSC`): library, `tests/conformance`, `tests/targets`, `examples/erp-customers`, and `examples/xl-phones` type-check clean; the plain download is still refused (`Operation not permitted`), and `just build` warns it skipped its own type check for the same reason |
| `just test` | Pass: 134 test files, 1918 nsh tests plus 6 conformance-root checks, 0 failed |
| `just conformance` | Not run: the pinned `google/A2UI` checkout (`target/refs/google-A2UI`) is absent |
| `just build` | Pass: library and `examples/erp-customers/` bytecode bundles (type check skipped) |
| `just test-tui` | Not run: the 0.10.0 `tui` runtime is not installed (`nsh component list`); `nsh component add tui` needs the network |
| `just test-web` | Pass (headless browser, `--target web`): 18-component catalog suite 3/3, xlarge `Arrange` 1/1, SVG probe 1/1, ERP walk 16/16 |
| `just package-web` | Pass: `target/erp-web/` built and its bundle and CSP checks pass |
| `just walk-macos` | Not run: it opens the native AppKit host; this run stayed headless |
| `nsh test ... --target ios` / `--target android` | Not run: no phone runtime or emulator in this environment |

## Results on `nsh 0.9.0` (2026-12-16, macOS arm64)

| Check | Result |
|---|---|
| `just lint` (`just check`) | Not run: `nsh check` downloads TypeScript 7.0.2 from the npm registry, and the download was refused in this environment (no local compiler is installed) |
| `just test` | Pass: 134 test files, 1914 tests (1914 passed, 0 failed) |
| `just conformance` | Not run: the pinned `google/A2UI` checkout (`target/refs/google-A2UI`) is absent and network access was refused |
| `just build` | Pass: library and `examples/erp-customers/` bytecode bundles |
| `just test-tui` | Not run: the 0.9.0 `tui` runtime is not installed (`nsh component add tui` needs the network) |
| `just test-web`, `just package-web` | Not run: this run stayed headless (the `web` runtime is installed, but no browser was started) |
| `just walk-macos` | Not run: it opens the native AppKit host; this run stayed headless |
| `nsh test ... --target ios` / `--target android` | Not run: no phone runtime or emulator in this environment |

Headless `just test` and `just build` are green on the new pin. `just check` and `just conformance` could not run for the reasons above, and the target/phone checks stayed out of scope here.

## Results on `nsh 0.7.2` (2026-11-27, macOS arm64)

| Check | Result |
|---|---|
| `just lint` (`just check`) | Pass (re-run with `MessageProcessor.addCatalog`) |
| `just test` | Pass: 117 test files, 1632 tests (1629 passed, 0 failed, 3 skipped), including the `examples/xl-phones/phone_walk.test.tsx` headless walk |
| `just conformance` | Pass: 28/28 suites, 715 cases passed, 51 documented skips, 30 YAML files (`google/A2UI` `36725ee`); before `MessageProcessor.addCatalog`, 27/27 suites and 712 cases on the same run |
| `just build` | Pass: library and `examples/erp-customers/` bytecode bundles |
| `just test-tui` | Not run: the 0.7.2 `tui` runtime is not installed (adding it needs the network) |
| `just test-web`, `just package-web` | Not run: the 0.7.2 `web` runtime is not installed (adding it needs the network) |
| `just walk-macos` | Not run: it opens the native AppKit host; this run stayed headless |
| `nsh test examples/xl-phones --target ios` / `--target android` | Pass: 3/3 on iPhone 17 Pro (iOS 26.5) and 3/3 on a Pixel 8 Android 15 emulator (emulator-5554), 2026-11-27; screenshots in `docs/assets/phones/` |

`just lint`, `just test`, and `just conformance` are green on the new pin; every check that was not run is listed with why.

## Results on `nsh 0.7.1` (2026-11-26, macOS arm64)

| Check | Result |
|---|---|
| `just lint` (`just check`) | Pass |
| `just test` | Pass: 104 test files, 1191 tests (1186 passed, 0 failed, 5 skipped), re-run 2026-11-27 |
| `just conformance` | Pass: 27/27 suites, 712 cases passed, 51 documented skips, 29 YAML files (`google/A2UI` `36725ee`, 2026-11-27) |
| `just build` | Pass: library and `examples/erp-customers/` bytecode bundles |
| `just walk-macos` | Pass: 16/16 tests, 24 screenshots in `target/walk-macos/` |
| `just test-tui` | Not run: the 0.7.1 `tui` runtime is not installed (`nsh component add tui`) |
| `just test-web`, `just package-web` | Not run: the 0.7.1 `web` runtime is not installed (`nsh component add web`) |

On `nsh 0.7.0` (2026-11-25) the same checks passed with 86 test files and 759 tests; the TUI and Web runs were not run either.

`just conformance` runs `nsh test --jobs 1`: `nsh` 0.7 runs test files in parallel by default (#2809), and every suite rewrites the one executed-case manifest, so parallel suites dropped each other's records.

### `google/A2UI` `36725ee` (measured 2026-11-27)

The pin moved from `496df0e` to `36725ee` (upstream `main` on 2026-11-26, 40 commits). Seven of them touch the v1.0 specification, `catalogs/basic/v1/`, or the conformance suites; `catalogs/basic/v1/` itself does not change.

| `just conformance` | `496df0e` | `36725ee`, before the fixes | `36725ee`, after |
|---|---|---|---|
| Suites | 27/27 | 25/27 | 27/27 |
| Cases passed | 705 | 701 (11 failed) | 712 |
| Documented skips | 51 | 51 | 51 |
| `core/validator_v1_0.yaml` | 50/50 | 47/50 | 50/50 |
| `core/rpc_functions.yaml` | 33/33 | 32/40 | 40/40 |

| Upstream change | a2ui-nsh |
|---|---|
| Nested function calls no longer have a depth limit of 5; only the global depth limit (50, counted from the message) bounds them (#4296) | Followed: `ValidationConfig.maxFunctionCallDepth` is gone, and a component's JSON depth counts from its message root (the component sits at depth 3). Tests: `src/core/validator.test.ts`. |
| `callRendererFunction` checks every nested `@call` and `${...}` template call against the agent's caller boundary: `rendererOnly`, or `requiresUserActivation` without a gesture, rejects the call with `INVALID_FUNCTION_CALL`; `agentOnly` is allowed; static `@call`s are checked before any argument runs (#4336) | Followed in `src/core/rpc.ts` and `src/core/functions/evaluator.ts`. A boundary error wins over another error in the same template. A template call made for the agent finds a function by its registered implementation, as the agent's own call does. Tests: `src/core/rpc_agent_boundary.test.ts`, `src/core/functions/evaluator.test.ts`. |
| `core/rpc_functions.yaml` names new test doubles (`renderTemplate`, `tagValue`, `secretRendererOnly`, `agentSecret`) and a per-function `catalogId` | Followed in the harness (`tests/conformance/c4_actions_rpc.suite.ts`), with the behavior upstream's harnesses give them. |
| `MessageProcessor.addCatalog` and `core/add_catalog.yaml` (#3304) | Followed in `src/core/processor.ts`: `addCatalog(catalog)` adds a catalog after the processor is built; `createSurface`, renderer function calls, and `getRendererCapabilities` see it from then on, and a surface created before the call keeps the catalogs it was created with (a component on it naming the added catalog fails with `CATALOG_NOT_FOUND`). A catalog whose ID the processor already holds is refused with `A2uiCatalogError` (`CATALOG_ERROR`, `Catalog already registered: <id>`). The harness (`tests/conformance/c3_processor.suite.ts`) loads each step's `addCatalogPaths` with `Catalog.fromJson` and passes it to `addCatalog`; `core/add_catalog.yaml` passes 3/3 with no skip. Tests: `src/core/processor_add_catalog.test.ts`. |
| The global depth limit counts from the message root for every value | Followed in `src/core/validator.ts`: a component sits at depth 3; a `createSurface` `dataModel`, an `updateDataModel` `value`, a `createSurface` `metadata`, and an `agentFunctionResponse` `value` sit at depth 2; `callRendererFunction` `callFunction.args` sit at depth 3. The deepest container any of them may hold is at 50; one deeper is refused with `RECURSION_LIMIT_EXCEEDED` at `/dataModel`, `/value`, `/metadata`, or `/callFunction/args`. Scalars are never refused; the limit counts containers. Each nested `@call` in `args` adds two levels, so a message holds at most 23 nested calls with `args` and the JSON limit refuses them before the RPC call depth (32) is reached; that RPC limit stays for calls made through `RpcManager` without a message. No upstream case pins this yet. Tests: `src/core/validator_data_depth.test.ts`, `src/core/validator_message_depth.test.ts`, `src/core/validator.test.ts`. |
| Agent-side suites (`conformance/agent/*`, Express and Direct JSON), `core/validator_v0_9.yaml`, v0.9.1 schema `$id`s (#3975), and doc wording | Not applicable: `a2ui-nsh` is a v1.0 renderer; the harness reads none of them. |

### `nsh 0.9.0` changes

The v0.8.1 and v0.9.0 release notes could not be fetched here (`gh` could not read its configuration and network access was refused), so this move uses the supplied v0.8.0 notes, the installed 0.9.0 (`24aaed6`) types and the headless suites. Changes that can reach a2ui-nsh:

| Change | a2ui-nsh |
|---|---|
| Rust element names match TSX (`Stack`/`Screen`/`Modal` become `NavStack`/`NavPage`/`Dialog`; the old names are gone, and `ops::Dialog` becomes `AlertDialogRequest`) | Not touched: no Rust code or nshm. |
| `nsh update` and `nsh upgrade` swapped (update updates nshm, upgrade upgrades nsh) | Not touched: no code or docs call either command. |
| Build checks stricter: the bundler fails on an unresolved import (#3425), `assets!` fails without an assets directory (#3666), and a UI set file without a build path fails (#3873) | Checked: `just build` and `just test` pass on 0.9.0; no `assets!`, UI set file, or unresolved import is used. |
| `RichEditor` `listMarker` split into `bulletMarker` and `orderedMarker` classes and styles | Not touched: `src/catalog/xlarge/FieldHtml.tsx` uses `RichEditor` without list classes or styles; `FieldHtml.test.tsx` passes. |
| `ios:` classes no longer apply on desktops | Not touched: no `ios:` class is used in the repository. |
| Sign-in sessions moved to `nsh-oauth2`; `SegmentedControl`, `Switch` and `DateTimePicker` left `nsh/mobile`; `Share` moved to `nsh-extra` | Not touched: no `auth_session`, `open_auth_session`, `Command::AuthSession`, `nsh/mobile` controls, or `Share` are used. |
| An app without `<Window>` scenes quits when its window closes on macOS unless `application.quitMode` is set | Not touched by the headless suites; no `<Window>` or `quitMode` is used. `just walk-macos` was not run. |
| Leaner feature gates: the native global `WebSocket` needs the `websocket` feature and Rust-only builds drop `nsh-updater` | Not touched: no `WebSocket` or native updater module is used. |
| `ComponentHostProps` now includes the view accessibility props, and `ButtonProps` takes them directly (#3408) | Touched: `src/catalog/basic/measured/host_a11y.test.tsx` now asserts a host keeps `accessibilityDescription` and respects `accessibilityElementsHidden`; the transparent `<View>` wrapper stays because removing it is not forced by 0.9.0. |
| `Video` has a `poster` prop (`VideoHostProps`, #3398) | Not adopted: `BasicVideo` keeps its `<Image>` poster overlay in this move to avoid a behavior change; see architecture gap 13. |
| `Select` with zero items opens an empty listbox whose popup covers the triggers until Escape closes it | Test-driver difference, not an application bug: xlarge `Field` still passes empty `items`; `Field.test.tsx` closes each empty popup with Escape so both the empty and missing `optionsAt` triggers are still pressed and checked for no options and no errors. |
| New 0.9 features (`ReadonlyListSource` lists, `TextView` Markdown streaming, `keymap`) | Not adopted in this move; each is left for a separate change. |

### `nsh 0.7.2` changes

The v0.7.1 to v0.7.2 commit list could not be read in this environment: `gh` and the local upstream checkout were unavailable and network access was refused. The two changes this move looked for are **not** in the installed v0.7.2 build (`0c29b5e`):

| Change looked for | What the build shows |
|---|---|
| `video: Add a poster shown while the video loads` (#3398) | Absent: `grep -rn poster .nsh/types` finds nothing, and `VideoProps` (`.nsh/types/nsh/index.d.ts:1128`) still has only `src`. No `poster` prop is added to `BasicVideo`; A2UI v1.0 defines `posterUrl`, and the `<Image>` overlay stays. |
| `core: Let component hosts take a view accessibility props` (#3408) | Absent: `ComponentHostProps` (`.nsh/types/nsh/types.d.ts:187`) still omits them, and `src/catalog/basic/measured/host_a11y.test.tsx` shows a host keeps its label but drops the description and ignores `accessibilityElementsHidden`, while a plain `Text` keeps both. The transparent `View` wrapper stays. |

No other change that alters what `a2ui-nsh` draws was identified from the installed build. `just test` (1241 tests) and `just build` pass unchanged; the `tui` and `web` suites could not run here. The upstream conformance run was measured later the same day (see the table above).

### `nsh 0.7.1` changes

0.7.1 is a patch release (23 commits after v0.7.0). Each commit that can reach `a2ui-nsh`:

| Change | a2ui-nsh |
|---|---|
| `List` and `DataTable` rows kept under `display: none` (#3193) | Not touched: no `List` or table is ever kept mounted under `display: none`. `BasicList` renders `<List viewport="parent">` (graphical) or a plain column (TUI); `Tabs` mounts only the active panel; every `when`/`If` guard unmounts what it hides; the `display: none` placeholders in `A2uiSurface` have no children. xlarge `Table` uses `nsh/base` `Table`/`TableBody`/`TableRow` views, not `DataTable`. `List.test.tsx`, `Table.test.tsx`, and `tests/targets/` pass unchanged. |
| Web runtime drops unused `nsh/base` part gates (#3238) | Not touched: it applies only to a Rust-root app that calls JS through wasm-bindgen; `a2ui-nsh` is a TSX app on the prebuilt runtime. |
| nshm build error names the nshm built for another `nsh` (#3225); nshm inherited version and `nsh-core` requirement (#3232) | Not touched: no `nsh.json` names an nshm and the repository has no Rust code. |
| macOS scroll-view indicator placed again on a size change (#3192) | Not asserted: it places the indicator of a `Scroll` or `List` whose frame changes size (a layout animation or a live resize). `a2ui-nsh` sets no layout animation, no test reads the indicator, and `just walk-macos` passes. |
| macOS: no batch applied from a frame inside a nested run loop (#3191) | Not touched: the reported path is a window zoom (`SetMode(Maximized)`); `a2ui-nsh` sets no window mode. `just walk-macos` passes. |
| Linux, Windows, canvas, media-linking, docs, and skills commits | Not touched: no API `a2ui-nsh` calls changes (`git diff --stat v0.7.0..v0.7.1` changes no `.d.ts` file). |

### `nsh 0.7.0` breaking changes

| Change | a2ui-nsh |
|---|---|
| Desktop windows close independently; `quitMode` (#2307) | Not touched: one window, no `Window` or quit API. Every root now gets an implicit main window, which logs an `"application"` warning on macOS and Windows under host-only capabilities (harmless). |
| Pointer press no longer moves focus on macOS and iOS (#2783); Escape order with `Popover`/`Sheet` (#2794) | Not touched: `Modal` uses `Dialog` and restores the trigger's focus with `ref.focus()`; no `Popover`, `Sheet`, or `captureKeys`. Modal, Tabs, and keyboard tests pass. |
| `clickCount: 0` for keyboard presses (#2509) | Not touched: no handler reads `clickCount`. |
| `Clipboard.writeText` results, `Storage.setItem` rejection | Not touched: neither API is used. |
| RichEditor / Tiptap changes | Not touched: not used. |
| 1024 view depth limit (#2614) | Checked: `src/renderer/depth.test.tsx` renders the deepest tree the validator allows (50) for six containers. |
| Rust struct literals need `..Default::default()` | Not touched: no Rust code. |
| `Bundle.links`, Speech moved to `nsh-extra` (#2947) | Not touched: neither is used. |
| `LiveRegion` type removed; `accessibilityLiveRegion` on every platform (#2816) | Touched and fixed: `just check` failed (TS2305); see [architecture gap 2](architecture.md#measured-nsh-072-gaps--mitigations). |

| Stage | Runner file | Upstream suites |
|---|---|---|
| C1 — Foundations | `tests/conformance/c1_data_model.suite.ts`, `c1_expressions.suite.ts` | `core/data_model.yaml`, `core/data_model_pointers.yaml`, `core/data_deletion.yaml`, `core/data_context.yaml`, `core/expressions.yaml`, `core/reserved_keys.yaml` |
| C2 — Catalogs & schemas | `tests/conformance/c2_catalog.suite.ts` | `core/catalog.yaml`, `core/common_types.yaml`, `core/agent_to_renderer.yaml`, `core/composition_constraints.yaml` |
| C3 — Validation & processor | `tests/conformance/c3_processor.suite.ts` | `core/validator_v1_0.yaml`, `core/message_processor_v1_0.yaml`, `core/error_responses.yaml`, `core/multi_catalog.yaml`, `core/add_catalog.yaml` |
| C4 — Functions, actions & RPC | `tests/conformance/c4_functions.suite.ts`, `c4_actions_rpc.suite.ts` | `core/functions.yaml`, `core/index_function.yaml`, `core/validation_result.yaml`, `core/actions.yaml`, `core/rpc_functions.yaml`, `core/agent_function_routing.yaml` |
| C5 — Node resolution & scaling | `tests/conformance/c5_resolver_scaling.suite.ts` | `core/node_resolution.yaml`, `core/message_processor_scaling.yaml` |
| C6 — Adapter, a11y, markdown, e2e & sandbox | `tests/conformance/c6_adapter_a11y_e2e.suite.ts`, `c6_sandbox.suite.ts` | `core/adapter_conformance.yaml`, `core/accessibility.yaml`, `adapter/markdown_subset.yaml`, `e2e/*.yaml` (4 v1.0 scenarios), plus `ERR_ACCESS_DENIED` sandbox checks |

## Documented Skip List (51 Cases)

- **50 pre-1.0 protocol cases (`v0.8`, `v0.9`, `v0.9.1`):** Out of scope; `a2ui-nsh` targets A2UI v1.0 only (Spec 001 §Not doing).
- **1 equal-value rewrite case in `core/agent_function_routing.yaml`:** `DataModel` suppresses no-op equal-value notifications (matching `google/A2UI` Swift's documented divergence); unrelated-change re-dispatch is verified in core tests.
- **0 adapter conformance skips:** All 18/18 Basic Catalog v1 components (including `Slider`, `Video`, and `AudioPlayer`) pass `22/22` cases in `core/adapter_conformance.yaml`.

## Real-Target Verification (TUI & Web/WASM)

Beyond headless C1–C6 conformance, Spec 002 adds target-compatible suites (omitting `host.handlers`, which `nsh test --target tui|web` rejects with `ERR_NSH_TEST_UNSUPPORTED`) to verify all 18 Basic Catalog v1 components and `examples/erp-customers/` on real `nsh` targets:

| Target & recipe | Test / build scope | Prerequisites & notes |
|---|---|---|
| 18-component target suite (`tests/targets/catalog.target.test.tsx`) | Exercises all 18 Basic Catalog v1 components without `host.handlers` | Runs identically headless, on `--target tui`, and on `--target web` |
| xlarge target check (`tests/targets/xlarge.target.test.tsx`) | Reorders and hides xlarge's `Arrange` items with Tab, Enter and Space alone, then saves them under `field` with `version` | Runs on `--target tui` and `--target web` (part of `just test-tui` and `just test-web`) |
| SVG data URI probe (`tests/targets/svg.target.test.tsx`, app `SvgProbe.tsx`) | Whether `<Image>` draws the `data:image/svg+xml` URI xlarge's `QrCode` makes, with a PNG data URI as the control | Headless (part of `just test`), `--target tui` and `--target web`; Web loads it, headless and TUI load no picture at all |
| Root app check (`tests/targets/root.target.test.tsx`) | The root `App.tsx` mounts and draws `a2ui-nsh 1.0`, the app `nsh run .` opens | Headless (part of `just test`), `--target tui` and `--target web` |
| TUI (`just test-tui`, `just run-tui`) | Runs `tests/targets/catalog.target.test.tsx` + `tests/targets/xlarge.target.test.tsx` + `tests/targets/svg.target.test.tsx` + `tests/targets/root.target.test.tsx` + `examples/erp-customers/tui.test.tsx` at `120×40` (`desktop`) and `80×24` (`compact`) cells; writes `nsh-tui-cells` JSON and `*.txt` renders to `target/walk-tui/` | Requires `nsh component add tui` and `jq`; runs headless on Linux/macOS via in-memory ratatui terminal |
| TUI packaging (`just package-tui`) | Runs `nsh package examples/erp-customers --target tui --out target/erp-tui` and verifies the executable, `nsh/bundle.nshc`, `nsh/capabilities.json` and the `.tar.gz` | Requires `nsh component add tui`; packages for the OS and processor it runs on (measured on Linux x86_64, `nsh` 0.10.1) |
| Web/WASM tests (`just test-web`, `just run-web`) | Runs `tests/targets/catalog.target.test.tsx` + `tests/targets/xlarge.target.test.tsx` + `tests/targets/svg.target.test.tsx` + `tests/targets/root.target.test.tsx` + `examples/erp-customers/web.test.tsx` in headless Chrome/Edge/Chromium at `1280×800` (`desktop`) and `390×844` (`compact`); writes PNGs to `target/walk-web/` | Requires `nsh component add web` and a Chrome, Edge, or Chromium binary; supported browsers: Safari 16.4+, Chrome/Edge 97+, Firefox 108+ |
| Web/WASM packaging (`just package-web`) | Runs `nsh package examples/erp-customers --target web --out target/erp-web` and verifies `target/erp-web/ERP Customers/index.html`, `manifest.webmanifest`, and strict `connect-src 'self'` CSP meta tag | Requires `nsh component add web` (no browser required); packages the in-app local A2UI agent without a `web.host` backend bridge |

**Documented Web target limitations (Spec 002 T6):**
- Automated `--target web` tests require Chrome, Edge, or Chromium on the host; runners without a compatible browser skip `just test-web` while still running `just package-web`.
- Packaged static sites enforce strict CSP (`connect-src 'self'`, compatible with `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' blob: data:; base-uri 'none'`); under default `"capabilities": { "host": ["a2ui.*"] }`, outbound network and media requests fail closed and `Video` / `AudioPlayer` degrade gracefully.
- Browser autoplay policies block unmuted `<video>` autoplay and reject `AudioPlayer.play()` with `"not-allowed"` before a user gesture (`BasicVideo` starts paused; `BasicAudioPlayer` plays only on press).

## Weekly `nsh` Latest-Release Compatibility Check

Because `nsh` is pre-1.0 (`0.7.x`), `.github/workflows/nsh-weekly.yml` runs every Thursday at `06:00 UTC` (and on `workflow_dispatch`) on `ubuntu-24.04` with `permissions: contents: read` and no secrets:

1. Checks out `a2ui-nsh` and the pinned `google/A2UI` conformance suites (`actions/checkout` pinned by commit SHA).
2. Installs `just` via pinned `astral-sh/setup-uv` and downloads the latest `longbridge/nsh` Linux x86_64 release with SHA-256 verification.
3. Runs `just check`, `just test`, `just conformance`, and `just build` (both the library and `examples/erp-customers/`).
4. Installs the matching `tui` and `web` runtimes (`nsh component add tui`, `nsh component add web`) and runs target checks supported on `ubuntu-24.04`:
   - `just test-tui` (always runs via `nsh-tui-host`'s in-memory ratatui terminal and `jq`).
   - `just package-web` (always runs; verifies static site output and strict `connect-src 'self'` CSP without needing a browser).
   - `just test-web` (runs when Chrome, Edge, or Chromium is detected on the runner; explicitly skipped with a reason if no browser binary is installed).
   - `just walk-macos` (`--target macos`) is explicitly skipped in this workflow because AppKit requires a macOS runner.
5. Publishes a Markdown summary (including per-target outcomes and skip reasons) to `$GITHUB_STEP_SUMMARY`, uploads logs (`target/nsh-weekly/`), `target/conformance-manifest.jsonl`, and target walk snapshots (`target/walk-tui/`, `target/walk-web/`) as an artifact, and fails the run if any supported check regressed.

To run the headless check locally against the latest published `nsh` release without modifying your global `nsh` installation:

```bash
just nsh-check-latest
```
