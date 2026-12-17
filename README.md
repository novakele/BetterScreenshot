# BetterScreenshot

Report-ready images of a request and its response, for [Caido](https://caido.io). Right-click a request, hide what does not matter, wrap at 120 columns, and copy or save a clean image.

- [Install](#install)
- [Take your first screenshot](#take-your-first-screenshot)
- [The Screenshot window](#the-screenshot-window)
- [Focus: what is hidden](#focus-what-is-hidden)
- [Something is not working](#something-is-not-working)
- [Build from source](#build-from-source)

## Install

You need Caido. BetterScreenshot was tested on version 0.60.1.

1. [Download `plugin_package.zip`](https://github.com/novakele/BetterScreenshot/releases/latest/download/plugin_package.zip), always the latest version ([what's new](https://github.com/novakele/BetterScreenshot/releases/latest)). **Do not unzip it.**
2. In Caido, open **Plugins** in the left sidebar, then click **Install Package** and choose the zip.
3. Open the **Installed** tab. BetterScreenshot should be listed.

BetterScreenshot has no page of its own. It adds **Take a screenshot** to the right-click menus.

## Take your first screenshot

1. Right-click a request in **HTTP History** or **Search**. In **Replay**, right-click inside the request or the response.
2. Choose **Plugins** → **BetterScreenshot** → **Take a screenshot**.

   ![The right-click menu in HTTP History, open on Plugins, BetterScreenshot, Take a screenshot](docs/images/menu.png)

3. The **Screenshot** window shows the image. Change what you need, described below.
4. Click **Copy** to paste it in your report, or **Save** for a PNG file.

![The Screenshot window with its controls and the preview of the image](docs/images/window.png)

This is the saved image:

![A request and its response, with line numbers, hidden headers and a shortened ViewState marked in grey](docs/images/example.png)

You can also open the command palette (<kbd>Ctrl</kbd>+<kbd>K</kbd>) in Replay and run **Take a screenshot**.

> [!WARNING]
> Check the image for session tokens, passwords and client data before you share it. BetterScreenshot redacts the secrets it recognises by name, but it can miss one with an unusual name, and it cannot recognise client data.

## The Screenshot window

| Control | What it does |
|---|---|
| **Both**, **Request**, **Response** | What the image shows |
| **Stacked**, **Side by side** | Request above the response, or next to it |
| **Focus** | Hides headers and cookies that a finding rarely needs, and shortens long values in the request and the response. On by default |
| **Parts** | Lists every header, cookie, parameter and JSON key. Choose **Show**, **Shorten**, **Redact** or **Hide** for each one. Choices are remembered by name for the next screenshots: set `__VIEWSTATE` to Hide once and it is hidden everywhere, even when the response repeats it. **Filter** finds a part by name, **Reset** goes back to the defaults |
| **Columns** | Wraps the text after this many characters: 120 by default. Empty: no wrapping. The text size never changes |
| **Trim response to N lines** | Keeps the first lines of the response body (30 by default) and says how many were left out |
| **Dark**, **Light** | Caido's dark colours, or dark text on white, which saves ink when printing |
| **Line numbers** | Numbers each line as it is in the original. When lines are hidden, the numbers jump, so readers can see that something is missing. On by default |
| **Colours** | Colours the request and response like Caido's own editor: method, header names, cookies, parameters, JSON and HTML. The colours follow Dark and Light, and turn to shades of grey on a black-and-white printer. Turn it off for plain text. On by default |
| **Frame** | A window frame and margin around the image. Turn it off if your report adds its own border |

Caido remembers your choices, except the colours, which start like Caido every time.

**Copy** only works when Caido is opened on `localhost`, over HTTPS, or in the desktop app: browsers do not allow pages to copy images otherwise. On a plain-HTTP address, right-click the preview and choose your browser's **Copy image**, or use **Save**.

Everything happens inside Caido. BetterScreenshot sends nothing anywhere and loads nothing from the internet.

## Focus: what is hidden

Each hidden part leaves a marker in grey italics, such as `[13 headers hidden]` or `[4,252 characters hidden]`, so readers know something was left out. With line numbers on, the numbers skip the hidden lines.

| Part | Kept by default | Hidden by default |
|---|---|---|
| Request | First line, `Host`, `Content-Type` | Other headers and every cookie |
| Response | Status line, `Location`, `Content-Type`, `Content-Length` | Other headers, including `Set-Cookie` |
| Both | Short parameter and JSON values | Values over 64 characters, such as a ViewState or a token, are shortened |
| Request values | Short values | Values over 64 characters in the query and the body, such as `__VIEWSTATE`, are shortened |

### Secrets are redacted

Some values are replaced by `[redacted]`, which keeps the name but not the value or its length:

- `Authorization`, `Proxy-Authorization` and `X-Api-Key`. The scheme stays: `Authorization: Bearer [redacted]`
- Headers, cookies, parameters and JSON keys whose names say they hold a secret, such as `password`, `access_token`, `apiKey`, `ASP.NET_SessionId` or `PHPSESSID`. Names such as `token_type` are not redacted
- `Set-Cookie` keeps its attributes, because `Secure` and `HttpOnly` are often the finding: `Set-Cookie: sess=[redacted]; Path=/; HttpOnly`

Redaction works **with Focus off too**: turning Focus off shows everything else, never the secrets. If a finding needs one, such as a token signed with `alg: none`, set it to **Show** in **Parts**. You can also set any part to **Redact** yourself.

The image is drawn from the text, so a redacted value is never in the file. It cannot be recovered the way a blurred or covered screenshot sometimes can.

Use **Parts** to show a hidden header or a cookie such as your session, to hide one that is kept, or to shorten a value: for example, keep the name of a session cookie and hide its value.

Bodies are made readable when they can be:

- Caido usually stores responses already decompressed. If a body is still compressed with `gzip` or `deflate`, it is shown decompressed, with a note. Brotli (`br`) cannot be decompressed yet: the image says so.
- Images, fonts and other binary bodies are replaced by `[binary body, N bytes]`.
- Invalid UTF-8 bytes are shown as `\xNN`.

## Something is not working

| What you see | What to do |
|---|---|
| **Take a screenshot** is not in the menu | It is under **Plugins** → **BetterScreenshot**. If it is not there, check that the plugin is installed and turned on in **Plugins**. Then reload Caido with <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> |
| "This is too long for one image" | Turn on **Trim** or **Focus**, lower the number of lines, or show only the request or the response |
| "The request was edited after it was sent" | The image shows the request as it was sent, to match its response. Send it again to capture your edits |
| "This request was not sent yet" | Send it in Replay first to get a response |
| **Copy** is greyed out | See [the Screenshot window](#the-screenshot-window): use the browser's **Copy image** or **Save** |

## Build from source

Node 22 or later and pnpm 10.20.0 (`mise install` provides both).

```bash
pnpm install
pnpm build    # writes dist/plugin_package.zip
```

## License

[MIT](LICENSE). Not made by or affiliated with Caido Labs.
