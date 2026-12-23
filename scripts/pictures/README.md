# README pictures

Retakes every picture and GIF in Exhibit's README from a real Caido, with made-up requests on `shop.test`. Retake them whenever visible text or layout changes.

The engine — Caido helpers, recording and the store-limit check — comes from the shared [`caido-pictures`](https://git.breakme.ca/reparationlanglois/Caido-pictures) package. Fix it there, then bump its version in `package.json`. The three files here are specific to Exhibit: `prepare.mjs` (the fixture), `pictures.mjs` (the steps), and `server.mjs` (a server that gives fixed, made-up responses, so the screenshots always show the same content — this is *not* the shared echo server).

## Once

```bash
cd scripts/pictures
pnpm install --ignore-workspace
pnpm exec playwright install chromium
```

## Every time

Start a fresh Caido on an empty folder, with guests allowed, never one with client data: `caido-cli --listen 127.0.0.1:8080 --allow-guests --no-open --data-path "$(mktemp -d)"`. A guest can only have one project, so start a fresh one for each full run; the scripts never delete projects.

From `scripts/pictures`, after `pnpm build` at the root of the repo:

```bash
node server.mjs &    # made-up responses, on 127.0.0.1:9081 (Exhibit's own)
node prepare.mjs     # new project, 4 requests in HTTP History, installs Exhibit
node pictures.mjs    # takes every picture
pnpm check           # checks the README images against Caido's limits
```

`node pictures.mjs take focus` retakes only those steps. The steps: `menu window take focus parts examples annotate automate profiles pretty records secrets astyped`. Each starts by setting the window back to the defaults.

Settings: `CAIDO` (default `http://127.0.0.1:8080`), `CAIDO_TOKEN` if guests are not allowed, `SHOP_IP` (where Caido sends `shop.test`, default `127.0.0.1`), `SHOP_PORT` (default 9081), `INSTALL=0` to keep the installed plugin, and `HOST` / `PORT` for `server.mjs`. If Caido runs on another machine, start the server with `HOST=0.0.0.0` and set `SHOP_IP` to this machine's address.

A Caido that is not linked to a Caido account shows a red **Offline** icon at the bottom left, which then appears in `menu.png` and `take.gif`. Use a linked test Caido for pictures you commit; there a guest cannot create projects, so sign in and set `CAIDO_TOKEN`.
