# Exhibit

Report-ready images of an HTTP request and its response, for [Caido](https://caido.io). Right-click a request, and Exhibit hides the noise, redacts secrets, adds line numbers and colours, and wraps the text at 120 columns. Copy the image into your report or save it as a PNG.

![Right-click a request in HTTP History, choose Take a screenshot, and save the image](docs/images/take.gif)

- [Take your first screenshot](#take-your-first-screenshot)
- [The Screenshot window](#the-screenshot-window)
- [Profiles: save your settings](#profiles-save-your-settings)
- [Annotate: box what matters](#annotate-box-what-matters)
- [Focus: keep what the finding needs](#focus-keep-what-the-finding-needs)
- [Parts: show, shorten, redact or hide anything](#parts-show-shorten-redact-or-hide-anything)
- [Secrets are redacted](#secrets-are-redacted)
- [Pretty: readable bodies](#pretty-readable-bodies)
- [Records: slice a long JSON array](#records-slice-a-long-json-array)
- [Layout, colours and printing](#layout-colours-and-printing)
- [Checklist before you share an image](#checklist-before-you-share-an-image)
- [Something is not working](#something-is-not-working)
- [Install](#install)

## Take your first screenshot

1. Find the request:
   - **HTTP History** or **Search**: right-click its row.
   - **Replay**: right-click inside the request or the response. You can also open the command palette (<kbd>Ctrl</kbd>+<kbd>K</kbd>) and run **Take a screenshot**.
2. Choose **Plugins** → **Exhibit** → **Take a screenshot**.

   ![The right-click menu in HTTP History, open on Plugins, Exhibit, Take a screenshot](docs/images/menu.png)

3. The **Screenshot** window opens with the image already made. The defaults suit most reports: you can often go straight to the next step.
4. Click **Copy** and paste the image into your report, or click **Save** for a PNG file.

This is the saved image. Secrets are redacted, headers that rarely matter are hidden, and grey notes say what was left out:

![A login request and its 302 response, with line numbers, colours, redacted session cookies and a shortened ViewState](docs/images/example.png)

In Replay, the image shows the request **as it was sent**, so that it matches its response. When what is on screen differs from what was sent — because you edited it after sending, or Tagvertor converted your tags on the way out — the **Show** panel adds a **Request** switch: **Sent** (the default) matches the response, and **As typed** shows the request as it stands in the editor, tags and all. The response is the same either way.

![The Request switch set to As typed, showing an unconverted Tagvertor tag that was not in the sent request](docs/images/astyped.png)

## The Screenshot window

![The Screenshot window with each control numbered](docs/images/window.png)

The settings are on the left, in four groups. The preview on the right **is** the image you get.

| # | Control | What it does |
|---|---|---|
| | **Profiles** | |
| 1 | **Profile** dropdown, **New**, **Update**, **Rename**, **Delete**, **Import**, **Export** | Save the current settings as a named preset and apply it later. [More](#profiles-save-your-settings) |
| | **Show** | |
| 2 | **Part**: Both, Request, Response | What the image shows |
| 3 | **Layout**: Stacked, Side by side | The request above the response, or next to it |
| 4 | **Pane size**: Fit, Match | **Match** (the default) gives both panes one size: the same width when stacked, the same height side by side. **Fit** makes each pane only as big as its text |
| | **Bodies** | |
| 5 | **Request**, **Response**: Raw, Pretty | Indents JSON and GraphQL, and puts HTML and XML one tag per line. One switch for the request, one for the response. [More](#pretty-readable-bodies) |
| 6 | **Trim response to N lines** | Keeps the first lines of the response body (30 by default) and says how many were left out. Leave it empty to keep them all |
| | **Hide and redact** | |
| 7 | **Focus**: Off, On | Hides headers and cookies that a finding rarely needs, and shortens long values. [More](#focus-keep-what-the-finding-needs) |
| 8 | **Parts…** | Opens the list of headers, cookies, parameters and JSON keys, to choose what happens to each, and the **Response summary** switches. It says how many you changed. [More](#parts-show-shorten-redact-or-hide-anything) |
| | **Image** (click to open; closed, it sums up the settings in one line) | |
| 9 | **Columns** | Wraps lines after this many characters: 120 by default. Leave it empty for no wrapping. The text size never changes, only where lines wrap |
| 10 | **Line numbers**: Off, On | Numbers each line as in the original. When lines are hidden, the numbers jump, so readers see that something is missing |
| 11 | **Colours**: Off, On | Colours the text like Caido's own editor |
| 12 | **Theme**: Dark, Light | Caido's dark colours, or dark text on white, which saves ink when printing |
| 13 | **Frame**: Off, On | A window frame and a margin around the image. Turn it off if your report adds its own border |
| | **Annotate** | |
| 14 | **Annotate**: Off, On | Draw boxes or drop text labels on the preview to mark evidence; move, resize and delete them. [More](#annotate-box-what-matters) |
| | **At the bottom** | |
| 15 | **Copy** | Copies the image, to paste in your report |
| 16 | **Save** | Saves a PNG file, named after the host, the method and the time |

What you see is what you copy or save.

Caido remembers your choices for the next screenshots. The first time you take one, **Dark** or **Light** follows Caido's own theme; after that it keeps whatever you last chose.

**Copy** only works when Caido is opened on `localhost`, over HTTPS, or in the desktop app: browsers do not let pages copy images otherwise. On a plain-HTTP address, right-click the image and choose your browser's **Copy image**, or use **Save**.

Everything happens inside Caido. Exhibit sends nothing anywhere and loads nothing from the internet.

## Automate: screenshot a results table

A single request is not the only thing worth a picture. When you run **Automate**, the results list — every payload, its status, length and round-trip time — is often the finding. Exhibit turns that list into the same report-ready image.

![An Automate password spray: rows 18 to 23, the one 200 among the 401s, with a summary of the whole run](docs/images/automate.png)

Open it in either of two ways:

- From the **command palette** (<kbd>Ctrl</kbd>+<kbd>K</kbd>): run **Screenshot Automate results**.
- Right-click any request and choose **Plugins** → **Exhibit** → **Screenshot Automate results**. (Automate's own rows have no plugin menu, so the entry lives on the request menus; it opens the same window wherever you start it.)

The window picks your most recent run. Its controls replace the request/response ones:

- **Session** and **Attack** choose which run and which of its attacks to show.
- **Rows** is a range — *from* one position *to* another — so you can frame what matters. In a password spray you might show a few failures and the one that worked, as above.
- **Truncate to N chars** shortens long payloads; the cut is marked `[+N chars]`.
- **Decode payloads** shows a percent-encoded payload as the characters it stands for — a dirbust's `/admin` instead of the `%2fadmin` Caido sent on the wire. On by default; turn it off to show exactly what was sent (sometimes the encoding is the finding).
- **Columns** turns ID, each payload, Status, Length and Roundtrip on or off. Each column is only as wide as its widest value.
- **Summary** adds the footer: the whole run's total, how many rows are shown, and the status breakdown of those rows.

**Theme**, **Frame**, **Colours**, **Annotate**, **Copy** and **Save** work exactly as they do for a request. Status codes are coloured like Caido's own: green for 2xx, amber for 4xx, red for 5xx and errors. **Profiles** work here too (see below): they save the Automate display style as a separate set from your request/response profiles.

## Profiles: save your settings

A profile is a named set of the window's settings — Show, Bodies, Focus, the Image settings (the theme included) and the rest. Set the window up the way a report wants it, then save it and bring it back in one click.

![The Profiles controls with a saved "Report (light)" profile](docs/images/profiles.png)

- **New** saves the current settings under a name you type.
- Pick a profile from the dropdown to apply it. **Update** saves your latest changes back into it, and an "Unsaved changes" hint shows when the live settings no longer match. **Rename** and **Delete** act on the chosen one.
- A profile saves the **theme** too, so you can keep a light profile for printing next to a dark one for the screen, and switch between them in one click.
- **Export** writes your profiles to a JSON file and **Import** adds profiles from one, so you can share a house style with your team.

A profile holds the window's settings only. What you hide or redact in **Parts** is remembered separately, by name, for every request.

## Annotate: box what matters

Turn **Annotate** on and pick a **tool**: **Box** draws a rectangle you drag around the part that makes the finding — a reflected payload, a telltale header, a token you left in on purpose — and **Text** drops a standalone label wherever you click.

![Boxing a value and captioning it, then dropping a standalone label with the Text tool](docs/images/annotate.gif)

- Pick a **colour** and a **line width** before you draw.
- **Box**: drag to draw a rectangle. **Click** a box to select it, then **drag it to move** or **drag a handle to resize** it.
- **Text**: click the preview to drop a standalone label, then type its caption in the **Label** field; **drag it to move**, and give it any colour. Clear its text to remove it.
- With a box selected, the **Label** field instead captions the box — drawn on a chip at its top-left, for calling out *what* the box marks, such as a forged `alg:none` token.
- **Delete** removes the selected annotation; **Undo** and **Clear** remove the last one or all of them.
- The boxes are painted onto the image, so **Copy** and **Save** include them. A box draws *over* the text, it does not hide what is under it: redact a secret in **Parts**, don't just cover it.

Boxes are not saved, and they clear themselves when the image changes shape (a layout, Parts, trim or wrap change), so a box never ends up pointing at the wrong place.

## Focus: keep what the finding needs

A real request has many headers, cookies and long values that hide the part your finding is about. **Focus** is on by default and keeps what a reader needs:

![Focus turns a long request, with every header and a long ViewState, into a short one with grey notes](docs/images/focus.gif)

| Part | Kept | Hidden or shortened |
|---|---|---|
| Request | First line, `Host`, `Content-Type` | Other headers and cookies, with a note such as `[6 headers hidden]` |
| Response | Status line, `Location`, `Content-Type`, `Content-Length` | Other headers, including `Set-Cookie` |
| Values in both | Short parameter and JSON values | Values over 64 characters, such as a ViewState: `[2,096 characters hidden]` |

Every hidden part leaves a note in grey italics, so readers know something was left out. With **Line numbers** on, the numbers jump over hidden lines (2, 6, 10…).

Focus only changes the image, never the request in Caido.

## Parts: show, shorten, redact or hide anything

Click **Parts…** to see every header, cookie, query or form parameter and JSON key of the request and the response. Choose one of four buttons for each:

| Button | Result | Example |
|---|---|---|
| **Show** | As it is | `"email": "alex.martin@shop.test"` |
| **Shorten** | The name, and how long the value was | `__VIEWSTATE=[2,096 characters hidden]` |
| **Redact** | The name, without the value or its length | `"email": "[redacted]"` |
| **Hide** | Nothing, but a note says it was there | `[1 parameter hidden]` |

![Parts: filter by name, redact the email of a JSON response, hide its items](docs/images/parts.gif)

- Type in **Filter** to find a part by name.
- Choices are **remembered by name** for the next screenshots. Hide `__VIEWSTATE` once and it stays hidden, in every request, and in responses that repeat it.
- A parameter choice applies to the request **and** the response. If a server echoes your payload or a token, it is handled in both.
- **Reset** goes back to the defaults.
- Show, Shorten and Hide only apply while Focus is on. Redact always applies.

At the top of the Parts panel, **Response summary** adds two optional lines to the image: **Response size** (the stored response's size in bytes) and **Response time** (its round-trip time in milliseconds). When on, they show at the bottom-right of the response pane.

## Secrets are redacted

Without you doing anything, these values are replaced by `[redacted]`:

- `Authorization`, `Proxy-Authorization` and `X-Api-Key`. The scheme stays: `Authorization: Bearer [redacted]`
- Headers, cookies, parameters and JSON keys whose names say they hold a secret, such as `password`, `pass`, `access_token`, `apiKey`, `client_secret`, `ASP.NET_SessionId`, `.ASPXAUTH` or `PHPSESSID`. Names that only describe a secret, such as `token_type`, are kept
- In `Set-Cookie`, only the value: the attributes stay, because `Secure` and `HttpOnly` are often the finding. `Set-Cookie: ASP.NET_SessionId=[redacted]; path=/; HttpOnly`

![A request with Focus off: the Authorization bearer token and the session cookie are redacted, everything else is shown](docs/images/secrets.png)

Redaction works **with Focus off too**: turning Focus off shows everything else, never the secrets. If your finding needs a secret, such as a token signed with `alg: none`, set it to **Show** in **Parts**.

The image is drawn from the text, so a redacted value is never in the file. It cannot be recovered the way a blurred or covered screenshot sometimes can.

## Pretty: readable bodies

Servers often send JSON and HTML on one long line. **Pretty** is on by default and lays the body out as an editor would:

![A JSON response on one line, then laid out one value per line when Pretty is on](docs/images/pretty.gif)

- **JSON** is indented, one value per line. The query of a **GraphQL** request is broken into one field per line, inside its string.
- **HTML and XML** get one tag per line, indented. Text stays on the line of its tag, and so do tags inside text: a reflected `<script>` stays on the line where it was reflected.
- Form bodies, headers and other text stay as they are.

There is one switch for the request and one for the response, so you can show a formatted request next to the raw response, or the other way around.

Only white space changes: numbers, escapes and the order of keys stay exactly as sent. A grey `[body formatted]` note tells readers the layout is not byte-for-byte what crossed the wire, and line numbers count the formatted lines. Focus, Parts, Redact and Trim work on the formatted text, so a long ViewState is still shortened and a password still redacted. If a body says it is JSON but is not valid, it stays raw with the note `[not formatted: invalid JSON]`.

## Records: slice a long JSON array

When a response body is JSON holding a large array — think a GraphQL query that returns hundreds of records — the **Records** controls in the **Parts** panel let you screenshot just the part that matters.

![Slicing a long orders array: dropping records in the Preview view, then keeping the first five in the List view](docs/images/records.gif)

- Open **Parts…**. Exhibit lists every JSON array it finds in the body, largest first.
- Turn on an array to slice it, then choose the records to keep in one of two views:
  - **Preview** shows the records in order. Click a record to drop it, **Shift-click** to drop a run, and click a grey `[+N records]` marker to bring those records back.
  - **List** shows each record's content. Tick the ones to keep, or use **All**, **First 5** or **Last 5**.
- Every dropped run collapses to a grey `[+N records]` marker, and the surrounding JSON — and the kept records, byte for byte — stay intact.
- It reads best with **Pretty** on (the default), so each record sits on its own lines.

The Records controls only appear when the response body is JSON with an array.

## Layout, colours and printing

**Side by side** puts the response next to the request. Each side keeps the Columns width, so the text never gets smaller.

**Pane size: Match**, the default, makes the two panes look like one block: side by side they have the same height, stacked they have the same width, the width of the wider one. The image is never wider than its text needs. Choose **Fit** to give each pane its own size:

![A reflected cross-site scripting request and its HTML response, side by side, with HTML colours](docs/images/example-side.png)

**Light** gives dark text on white, which saves ink when a client prints the report. Colours become shades of grey on a black-and-white printer:

![An API request with a redacted bearer token and its JSON response, in light colours, with the response size and time at the bottom right](docs/images/example-light.png)

**Colours** follow Caido's own editor: the method, header names, cookies, parameters, JSON and HTML each have their colour, in both Dark and Light. Other bodies stay plain. Turn **Colours** off for black-and-white text.

Bodies are made readable when they can be:

- Caido usually stores responses already decompressed. If a body is still compressed with `gzip` or `deflate`, it is shown decompressed, with a note. Brotli (`br`) cannot be decompressed yet: the image says so.
- Images, fonts and other binary bodies are replaced by `[binary body, N bytes]`.
- Invalid UTF-8 bytes are shown as `\xNN`.

## Checklist before you share an image

- [ ] The request and the response show what the finding is about: turn Focus off or use **Parts** if something is missing.
- [ ] No session, token or password is visible. Exhibit redacts what it recognises by name, but a secret with an unusual name, such as `X-Shop-Key`, can be missed: set it to **Redact** in **Parts**.
- [ ] No client data is visible, such as names, emails or addresses in a response. Exhibit cannot recognise those: use **Redact** or **Hide**.
- [ ] Light colours if the report will be printed.

## Something is not working

| What you see | What to do |
|---|---|
| **Take a screenshot** is not in the menu | It is under **Plugins** → **Exhibit**. If it is not there, check that the plugin is installed and turned on in **Plugins**. Then reload Caido with <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> |
| "This is too long for one image" | Turn on **Trim** or **Focus**, lower the number of lines, or show only the request or the response |
| "The request was edited after it was sent" | The image shows the request as it was sent, to match its response. Send it again to capture your edits |
| "This request was not sent yet" | Send it in Replay first to get a response |
| **Copy** is greyed out | See [the Screenshot window](#the-screenshot-window): use the browser's **Copy image** or **Save** |

## Install

You need Caido. Exhibit was tested on version 0.60.1.

1. [Download `plugin_package.zip`](https://github.com/novakele/BetterScreenshot/releases/latest/download/plugin_package.zip), always the latest version ([what's new](https://github.com/novakele/BetterScreenshot/releases/latest)). **Do not unzip it.**
2. In Caido, open **Plugins** in the left sidebar, then click **Install Package** and choose the zip.
3. Open the **Installed** tab. Exhibit should be listed.

Exhibit has no page or button of its own. It adds **Take a screenshot** to the right-click menus, and to the command palette.

## Build from source

Node 22 or later and pnpm 10.20.0 (`mise install` provides both).

```bash
pnpm install
pnpm build    # writes dist/plugin_package.zip
```

## License

[MIT](LICENSE). Not made by or affiliated with Caido Labs.
