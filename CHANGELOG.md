# Changelog

## [0.9.1]

- **Profiles now remember the theme** — a profile saves its **Dark / Light** choice, so switching profiles switches the image theme and the theme is restored when you reopen the window. (Automate profiles already did this.)

## [0.9.0]

- **Pick records by pointing, not by counting** — the Records control in the **Parts** panel now has a **Preview** and a **List** view instead of typed from–to windows. In **Preview**, click a record to drop it (Shift-click for a run), and click a `[+N records]` marker to bring records back. In **List**, tick records by what's in them, with **All / First 5 / Last 5** shortcuts. Your saved selections carry over unchanged.

## [0.8.0]

- **Renamed to Exhibit** — the plugin is now called **Exhibit** in the Plugins table, the right-click menu (**Plugins → Exhibit → Take a screenshot**) and the command palette. Only the name changed: your saved settings and profiles carry over, and updates install as usual.

## [0.7.0]

- **Records moved into Parts** — the Records controls now live in the **Parts** panel (next to Response summary), beside the other response controls, instead of their own section in the settings list.
- **Several arrays, several windows** — slice more than one JSON array in a response at once, and keep more than one stretch of each. Turn on any detected array, set a **from–to** window, and press **Add window** for another. Each dropped run collapses to its own marker.
- **New marker** — the collapsed run now reads `[+N records]` (for example `[+128 records]`) instead of `… N more records …`.

## [0.6.0]

- **Request: Sent / As typed** — in **Replay**, when the request on screen differs from the one that was sent (for example Tagvertor tags that were converted on the way out), a **Request** switch appears in the **Show** panel. **Sent** (the default) shows the request as it went on the wire, to match the response; **As typed** shows it as it stands in the editor, tags and all. The response is unchanged either way.
- Also includes the 0.5.2 fix below (standalone text-label selection outline), which was not released on its own.

## [0.5.2]

- Fixed: a selected standalone text label's dashed outline in the preview ran past the label chip (a transparent overshoot) for most captions. It now measures the real chip width, so it hugs the label. The saved or copied image was never affected.

## [0.5.1]

- Fixed: the response **size and time** footer floated in the middle of the response pane — and shifted as response toggles changed — when **Match** widened a stacked response to the request's width. It now stays at the pane's bottom-right.

## [0.5.0]

- **Standalone text labels**: the Annotate panel gains a **Box / Text** tool switch. With **Text**, click the preview to drop a label on its own — move it, colour it and caption it like a box, but with no rectangle — for pointing at a spot without boxing it. Box labels still work, and like the boxes themselves, labels are not saved and clear when the image reflows.

## [0.4.0]

- **Records**: when a response body is JSON with a large array — a GraphQL query returning hundreds of records, say — screenshot only a slice of it. A **Records** panel appears with the detected array (the largest by default, with a dropdown to pick another) and a from–to range; the records outside the range collapse to a grey `… N more records …` marker, while the surrounding JSON and the kept records stay intact, byte for byte. Reads best with **Pretty** on.

## [0.3.0]

- **Labels on annotations**: select a box and a **Label** field appears; the caption is drawn on a chip at the box's top-left, in the box's colour, so a report can say *what* each box marks — for example a forged `alg:none` token. Like the boxes themselves, labels are not saved and clear when the image reflows.

## [0.2.1]

- The Automate screenshot's title is now just **Automate**, without the session number and attack timestamp — a cleaner heading that keeps a date out of the image.

## [0.2.0]

- **Decode payloads** in the Automate table: each payload is shown as the characters it stands for, so a dirbust's `/admin` reads as `/admin` instead of the `%2fadmin` Caido sent on the wire. On by default; turn it off to show the exact sent value (the encoding is sometimes the finding).
- **Profiles for Automate**: save, apply, rename, delete and import/export named presets of the Automate display style — truncation, summary, decode, columns, colours, theme and frame — the same way as for a request. Automate profiles are a separate set with their own file format, so the two never mix.

## [0.1.7]

- **Automate results**: screenshot an Automate run's results list — payloads, status, length and round-trip time — as the same report-ready image. Open it from the command palette (**Screenshot Automate results**) or the BetterScreenshot right-click menu. Pick the session and attack, show a **range of rows** to frame what matters (a few failures and the one that worked), **truncate** long payloads, turn **columns** on or off, and add a **summary** footer with the whole-run total and status breakdown. Theme, Frame, Colours, Annotate, Copy and Save work just as they do for a request, and status codes are coloured like Caido's editor.

## [0.1.6]

- The profile dropdown is hidden until you have saved a profile, so a new user does not see an empty one.
- Annotation boxes are now a plain outline with a see-through middle, instead of a faint tinted fill, so they never wash out the text they frame.

## [0.1.5]

- **Annotate**: turn on Annotate and drag on the preview to draw a rectangle over anything you want to put in evidence. Pick a colour and a line width, then **select a box to move it or drag its handles to resize it**, and remove the selected box with Delete. The boxes are painted onto the image, so Copy and Save include them. They are not saved and clear themselves when the image reflows (a layout, Parts or trim change), so a box never ends up on the wrong place.

## [0.1.4]

- **Profiles — Update**: a new **Update** button saves the current settings back into the selected profile; an "Unsaved changes" hint appears when the live settings differ from it.
- **Fixed — profile dropdown**: the first profile in the list could not be applied. Selecting any profile now applies it, and the window keeps your last-selected profile when it is reopened.
- **Response summary**: now shown at the bottom-right of the response pane, instead of under its title.
- Importing profiles now rejects an oversized file (by size or profile count) and caps profile names, so a malformed file can't misbehave.

## [0.1.3]

- **Profiles**: save the current settings as a named preset and apply it later from a dropdown; rename or delete a profile; export and import profiles as a JSON file. Per-request Parts choices are kept by name as before, not inside a profile.
- **Response summary in Parts**: two switches under Parts, **Response size** (the stored response's size in bytes) and **Response time** (its round-trip time in milliseconds), each off by default. When on, the value shows under the Response pane's title in the image.

## [0.1.2]

- **Fixed a black line on the right and bottom edges of a copied image.** The edges were a transparent strip that stayed invisible when you saved the PNG but turned black when the image was pasted from the clipboard. Saved images were never affected.

## [0.1.1]

- **New window layout**: the settings are in a panel on the left, in groups (Show, Bodies, Hide and redact, Image), each choice a switch. The Image settings fold into one summary line. **Parts…** opens over the panel. Copy and Save are at the bottom with the reminder to check the image. The preview shows the image at its real size. The window never grows taller than the screen: the settings and the preview scroll on their own
- **Pane size**: Match (default) gives both panes the same height side by side and the same width stacked. Fit keeps each pane its own size. Stacked images are now only as wide as their text, instead of always the full Columns width
- Trim: leave the number empty to keep the whole response
- **Pretty**: JSON indented, GraphQL queries one field per line, HTML and XML one tag per line, with a `[body formatted]` note. On by default, with a separate switch for the request and the response. Only white space changes, and tags inside text stay on their line, so a reflected payload is never split
- `.ASPXAUTH` and the ASP.NET Core sign-in cookies are redacted by default
- Fixed: a value set to **Redact** in Parts went back to automatic when the window was opened again

## [0.1.0]

First version.

- **Take a screenshot** in the right-click menus of HTTP History, Search and Replay, and in the command palette
- Request, response, or both, stacked or side by side
- **Focus** hides headers and cookies, and shortens long values in the request and the response
- **Parts**: Show, Shorten or Hide each header, cookie, parameter and JSON key, remembered by name
- **Redact** replaces secrets by `[redacted]`, without their length, even with Focus off. Authorization headers and names such as `password`, `access_token` or `ASP.NET_SessionId` are redacted by default
- **Colours**: syntax highlighting with the colours of Caido's HTTP editor, for the request line, headers, cookies, parameters, JSON and HTML
- **Line numbers** from the original, which jump over hidden lines
- The request is always drawn before the response
- **Columns** wraps at 120 characters, or any number you choose
- **Trim** keeps the first 30 lines of the response body
- Dark or light colours, with or without a window frame
- **Copy** and **Save** as PNG
- Compressed responses are shown decompressed, and binary bodies are replaced by a note
