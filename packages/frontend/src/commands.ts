import type { CommandContext } from "@caido/sdk-frontend";

import ShotWindow from "./components/ShotWindow.vue";
import { load } from "./load";
import type { FrontendSDK } from "./types";

const ID = "betterscreenshot:take";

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

  sdk.commands.register(ID, {
    name: "Take a screenshot",
    group: "BetterScreenshot",
    run,
  });
  sdk.commandPalette.register(ID);
  for (const type of ["RequestRow", "Request", "Response"] as const)
    sdk.menu.registerItem({
      type,
      commandId: ID,
      leadingIcon: "fas fa-camera",
    });
}
