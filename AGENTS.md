# Exhibit: guide for AI agents

Caido plugin. Users right-click a request in HTTP History, Search or Replay, choose **Plugins → Exhibit → Take a screenshot**, and get a report-ready PNG of the request and its response. **Exhibit** is the display name only (set by `caido.config.ts` `name`, which drives the Plugins table and the right-click submenu, plus the `commands.ts` `group`); the plugin **id** stays `betterscreenshot` and must never change — installs, updates, the `sdk.storage` namespace, the `*_FORMAT` profile tags, and the repo and store entry all key off it. The plugin was named BetterScreenshot before 0.8.0. Read `README.md` for what users see. The layout follows the matched-panes reference design; shared design rules for the maintainer's plugins live in the `caido-plugin-design` repo (`DESIGN.md`). The specification and its decisions are in the maintainer's spec document; the README and this file are the source of truth for the code.

## Rules

- **Users are not experts.** Keep the README a step-by-step guide with current pictures. If you change visible text or layout, retake the images that show it.
- **This repo is public.** No real hosts, tokens, client data or private addresses in code, tests or images. Use `shop.test` and made-up values.
- **Caido store policy:** no telemetry, no network calls, no self-update, no loading assets from the internet, no obfuscation. Nothing may suggest that Caido made the plugin.
- **Do not push a version tag without the maintainer's approval.** It publishes a release that cannot be changed.
- Independent of Tagvertor on purpose. Code taken from it is copied, not imported.

## Commands

Node 22 or later and pnpm 10.20.0 (`mise install` provides both).

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm build   # same checks as CI
```

The build writes `dist/plugin_package.zip`.

## Layout

| Path | Role |
|---|---|
| `packages/shared/src/http.ts` | Splits a message into head and body, decodes UTF-8 (`\xNN` for bad bytes), decompresses gzip/deflate, replaces binary bodies by a note |
| `packages/backend/src/index.ts` | `getExchange(id)`: reads a stored request and response with `sdk.requests.get` |
| `packages/frontend/src/commands.ts` | The two commands (a request/response screenshot and an Automate-results screenshot), their command-palette entries and the right-click menus |
| `packages/frontend/src/automate.ts` | Reads an Automate run through `sdk.graphql`: its sessions and entries, the row count, and a range of result rows mapped to `AutomateRow` |
| `packages/frontend/src/automateTable.ts` | Pure table model: the columns, content-width sizing, `[+N chars]` truncation, `decodePayload`, status colours and the summary line |
| `packages/frontend/src/profiles.ts`, `useProfiles.ts`, `automateProfiles.ts` | Named presets. `profiles.ts` is the generic model (and the request/response settings); `useProfiles.ts` is the one list-management composable (select/new/rename/delete/import/export); `automateProfiles.ts` is the Automate display-style settings with their own format tag |
| `packages/frontend/src/load.ts` | Turns the right-click context into an `Exchange`, with notes for the user |
| `packages/frontend/src/focus.ts` | `render()`: what Focus, Parts and Trim hide, as pieces with grey markers. Pieces carry the line breaks of the original they stand for, so `toRows()` can number lines as in the original |
| `packages/frontend/src/pretty.ts` | Pretty: reformats JSON (GraphQL query included), HTML and XML by changing white space only. Never parse and re-print values: big numbers and escapes must stay as sent |
| `packages/frontend/src/records.ts` | Records: finds every JSON array in a body (`scanArraySpans`/`jsonValueEnd`, moved here from focus) and slices chosen arrays, each to a union of from–to windows, every dropped run becoming a `[+N records]` marker. Addresses arrays by document-order **index**, not a path, so two keys that render to the same path stay distinct. Slices the text by element span — never reparses values |
| `packages/frontend/src/highlight.ts` | Colours: gives each piece a role, drawn with Caido's `--color-syntax-<role>` |
| `packages/frontend/src/components/ShotWindow.vue` | The window: settings panel on the left (Show, Bodies, Hide and redact, Image; Parts opens over it), preview on the right, Copy and Save at the bottom. Settings in `sdk.storage`, hidden panes |
| `packages/frontend/src/components/Switch.vue` | The one switch style used for every choice: buttons in a row, one chosen |
| `packages/frontend/src/screenshot.ts` | Measures the text of the hidden panes and draws the PNG. Copied from Tagvertor. `tableSnapshot()` lays an Automate table out as the same generic snapshot `draw()` paints |
| `caido.config.ts` | Plugin ID, version, author, bundling |

The backend and frontend import the **built** `packages/shared/dist`. Run `pnpm build:shared` after changing shared code.

## How the image is made

The window renders the panes as real HTML in a hidden box teleported to `<body>`, at the chosen width. `screenshot.ts` reads where each character is with DOM ranges and paints the same characters on a canvas at 2×. The preview is that PNG, so the preview is the file. Pixel checks found the letters at the same positions as the browser draws them.

- Pane size: the hidden panes are always as wide as their text, up to Columns. `capture(…, { match })` then evens them out: the widest width when stacked, the tallest height side by side. The response size/time footer is `self-end` (`data-info`), so it right-aligns to the pane's natural DOM width; when match widens a stacked pane, `capture()` nudges that run right by `pane.width - size.width` so it tracks the painted right edge instead of floating mid-pane.
- Columns: the text of each line is `calc(N + 0.5ch)` wide. Never use a percentage as a limit inside a `fit-content` box: the browser ignores it when sizing, and boxes become as wide as the unwrapped text.
- `definitionOf` in `screenshot.ts` reads Caido's style sheet to get the colours of the scheme not on screen. After a Caido upgrade, check both schemes.
- Images over 8,000 CSS pixels high are refused with a message.
- Parts are keyed by name: `request:header:x`, `request:cookie:x`, `response:header:x`, `response:cookie:x`, and `param:x` for query, form and JSON names, which applies to both messages. Only choices that differ from the automatic one are stored. Version 0.1.0 stored `true`/`false`; `upgrade()` in `ShotWindow.vue` reads both.
- Colours: `highlight()` runs on the pieces after Focus, on the text as shown, so markers never break it. A span carries `data-role`, `capture()` reads it, and `palette()` reads `--color-syntax-<role>` for the scheme drawn. Roles follow what Caido's own editor colours: check them after a Caido upgrade.
- Redact is the only choice that applies with Focus off: it is for safety, Focus is for room. `isSecret()` guesses from the words of a name; keep its tests up to date when you change the word lists. The marker never says the length.
- Pretty runs in `render()` before Parts, Focus and Trim, separately for each part (`prettyRequest`, `prettyResponse`). Its note is a marker, so it has no line number. HTML: tags inside text stay on the text's line, so a reflected payload is never split across lines.
- Records runs in `render()` on the **response** only (never Automate), after Pretty and before Parts/Focus/Trim: `subsetRecords(body, slices)` takes a list of `{ index, ranges: { from, to }[] }` and slices each named array (by document-order `index`) to the union of its windows, every dropped run becoming a `marker:true` piece whose `lines` count keeps numbering correct. Kept pieces are verbatim substrings, so values survive byte-for-byte. A dropped run nested inside another dropped run (a sliced array inside a collapsed record of its parent) is swallowed, so there is one marker, not two. The Records controls live in the **Parts** panel of `ShotWindow.vue` and show only when `detectArrays(response.body)` is non-empty; the selection (`records` in `sdk.storage`, migrated from the pre-0.7.0 `recordsIndex`/`recordsFrom`/`recordsTo`) lives there, not in a profile. Per sliced array a **Preview | List** switch edits a `kept[]` (derived from the array's windows by `rangesToKept`, written back as the minimal merged windows by `keptToRanges`, so the stored `RecordSlice[]` shape is unchanged): Preview drops records in place and restores a collapsed run from its marker (Shift-click selects a run); List ticks records by a generic one-line `recordSummaries` label, with All / First 5 / Last 5. At least one record is always kept, since an empty window list reads as "keep all". The per-array view choice is ephemeral (not stored). With Pretty off the markers are correct but inline (one line) — steer users to Pretty.
- Line numbers: any piece that hides or adds line breaks must say how many original breaks it stands for (`lines`), or the numbers after it are wrong. `Builder.skip()` and `Builder.added()` exist for that.
- Annotations: rectangles the user drags on the preview, in image (CSS) pixels from the top-left, painted last in `draw()` so they are baked into the PNG. Their colour is a Caido token name resolved per scheme by `colourToken()`, not a literal. `ShotWindow.vue` clears them when the image reflows, since the pixels would no longer line up; they are transient (not in `sdk.storage`, not in a profile). A box can carry an optional `label`, drawn as a chip at its top-left in `draw()` (accent fill, text in the scheme's base colour via `palette().paper` — so it reads on either theme with no raw colour); the **Label** field in the Annotate panel shows only while a box is selected.
- Move and resize: one `pointerdown` on the `<img>` picks the gesture by hit-test — a handle of the selected box resizes, a box under the pointer selects and moves, empty space draws a new box. The box being edited is lifted out of `annotations` into `draft` (so `draw()` stops baking it and there is no double image) and dropped back on pointer-up; a cancelled edit (pointercancel, Annotate off, Parts) puts it back untouched, a reflow drops everything. The eight handles and the draft are positioned in **percent** of the image, so they track a shrunk preview without reading the DOM; only pointer input is mapped through `getBoundingClientRect`. The geometry is pure and tested in `test/annotate.test.ts` (`boxAt`, `handleAt`, `resizeBox`, `moveBox` in `screenshot.ts`). Delete/Backspace removes the selected box (ignored while a field has focus). The clear watch leaves out `scheme` and `colours` on purpose: they only repaint, so a box keeps its place and its token follows the scheme. That holds only while both schemes and colour-on/off keep the same text metrics (monospace, colour-only syntax roles) — re-check after a Caido upgrade, with both schemes.

## Automate results

- `automate.ts` fetches a row range with `sdk.graphql.automateEntryRequestsByOffset`, ordered by `POSITION` so the rows match Caido's grid. `automateTable.ts` builds a column model as wide as its values, and `tableSnapshot()` turns it into the generic snapshot `draw()` paints — so frame, theme, colours and annotate come for free (`Run` gained a concrete `color` for status codes).
- The window opens in Automate mode from `ShotWindow.vue` with `automate: true` and an empty exchange it never reads (`rendered` returns `[]` then). The request/response controls are hidden; Session/Attack, Rows range, Truncate, Columns and Summary take their place.
- A payload's `raw` is a `Blob`, but the host SDK hands it over already decoded, so it is used as text. `truncate()` still turns control characters into spaces and slices by code point.
- There is no Automate right-click menu type, so the command palette and the request menus (`RequestRow`/`Request`/`Response`) are the entry points. Verify on a VM whether the entry also fires on Automate's own rows.
- The summary breakdown is of the shown rows; the footer says "showing N" whenever fewer rows are drawn than the run holds, so the numbers never look wrong.
- **Decode payloads** (on by default) maps each payload through `decodePayload` (a guarded `decodeURIComponent`) before the table is built, so a URL-encoded dirbust reads as `/admin`; status counts and the shown/total tally stay on the raw rows. Off shows the value exactly as Caido sent it.
- **Profiles** work in Automate mode: `automateProfiles.ts` is a separate store of the display style only (truncation, summary, decode, columns, colours, scheme, frame — never the session/attack/range). Both modes drive the same panel through `useProfiles`; the window owns the one `useTemplateRef("importFile")` and passes a `pickFile` callback in, because calling `useTemplateRef` twice with one name throws.

## Caido behaviour to know

Seen on Caido 0.60.1 with SDK 0.57.

- Right-click items from plugins sit under **Plugins → <plugin name>**, three levels deep.
- Menu types: `RequestRow` (History and Search rows, gives IDs), `Request` (the request pane, raw text, an ID only once sent), `Response` (raw response and the request's ID).
- In Replay, the request pane's context has no ID; `load.ts` reads the session's active entry (`activeReplayEntryBySession`) to find the last sent request.
- Caido stores responses already decompressed and de-chunked. `http.ts` still handles both, for safety.
- Reinstalling the same version through GraphQL fails with `PERMISSION_DENIED`: uninstall first.
- Copying an image needs a secure page: `localhost`, HTTPS or the desktop app. Over plain HTTP, the browser's own **Copy image** on the preview works.

## Test in a real Caido

1. Install `dist/plugin_package.zip`.
2. Run a local server that returns: a redirect with `Set-Cookie`, JSON, a gzip page, a chunked gzip page, an image, a 120-line page and a 3,000-line page.
3. Check from HTTP History, Search, both Replay panes (before and after sending, and with unsent edits) and the command palette. Check every control, the "too long" message, and that settings survive a restart.

Tested on Linux only so far.

## README pictures

Retake them with `scripts/pictures/` (see its README): `prepare.mjs` fills a fresh test Caido with four made-up requests, `pictures.mjs` takes every picture or the steps you name, `pnpm check` checks Caido's limits (WebP quality falls until each image fits in 100 KiB; a GIF over 40 million pixels or a README over 2 MiB fails the build). The engine comes from the shared `caido-pictures` package (`git.breakme.ca/reparationlanglois/Caido-pictures`), imported by name — fix it there, then bump its version in `scripts/pictures/package.json`. `server.mjs` stays here: it serves fixed made-up responses (not the shared echo server), so screenshots always show the same content.

## Release

Forgejo (`git.breakme.ca/reparationlanglois/BetterScreenshot`) is the source. It mirrors to GitHub (`novakele/BetterScreenshot`), where the Caido store reads releases. **Never commit, merge or tag on GitHub:** the mirror overwrites it.

1. Set the same version in `caido.config.ts` and `package.json`.
2. Add a `## [x.y.z]` section to `CHANGELOG.md`. It becomes the release notes.
3. Push `main` to Forgejo and wait for **Validate** on GitHub.
4. With approval, push the tag `x.y.z` (no `v`) to Forgejo.

GitHub's `release.yml` builds, signs with the `PRIVATE_KEY` secret and publishes `plugin_package.zip` and its `.sig`. Releases are immutable. The plugin ID `betterscreenshot` and the signing key must never change.
