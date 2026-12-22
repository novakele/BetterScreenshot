import type { CommandContext } from "@caido/sdk-frontend";
import type { Exchange } from "shared";

import ShotWindow from "./components/ShotWindow.vue";
import { load } from "./load";
import type { FrontendSDK } from "./types";

const ID = "betterscreenshot:take";
const AUTOMATE_ID = "betterscreenshot:automate";

// Automate mode draws its own table, but the window is built around an
// exchange, so give it an empty one it never reads.
const NO_EXCHANGE: Exchange = {
  id: "",
  host: "",
  request: { head: "", separator: "", body: "" },
};

export function registerCommands(sdk: FrontendSDK) {
  const run = async (context: CommandContext) => {
    try {
      const loaded = await load(sdk, context);
      if (!loaded) {
        sdk.window.showToast(
          "Right-click a request in HTTP History, Search or Replay first",
          { variant: "warning" },
        );
        return;
      }
      sdk.window.showDialog(
        { component: ShotWindow, props: { sdk, ...loaded } },
        { title: "Screenshot", modal: true },
      );
    } catch (err) {
      sdk.window.showToast(`Could not load the request: ${err}`, {
        variant: "error",
      });
    }
  };

  const runAutomate = () => {
    if (sdk.automate.getSessions().length === 0) {
      sdk.window.showToast("Run an Automate session first", {
        variant: "warning",
      });
      return;
    }
    sdk.window.showDialog(
      {
        component: ShotWindow,
        props: { sdk, automate: true, exchange: NO_EXCHANGE, notes: [] },
      },
      { title: "Screenshot · Automate", modal: true },
    );
  };

  sdk.commands.register(ID, {
    name: "Take a screenshot",
    group: "BetterScreenshot",
    run,
  });
  sdk.commands.register(AUTOMATE_ID, {
    name: "Screenshot Automate results",
    group: "BetterScreenshot",
    run: runAutomate,
  });
  sdk.commandPalette.register(ID);
  sdk.commandPalette.register(AUTOMATE_ID);
  for (const type of ["RequestRow", "Request", "Response"] as const) {
    sdk.menu.registerItem({
      type,
      commandId: ID,
      leadingIcon: "fas fa-camera",
    });
    sdk.menu.registerItem({
      type,
      commandId: AUTOMATE_ID,
      leadingIcon: "fas fa-table-list",
    });
  }
}
