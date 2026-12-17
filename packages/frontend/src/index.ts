import { registerCommands } from "./commands";
import "./styles/index.css";
import type { FrontendSDK } from "./types";

export const init = (sdk: FrontendSDK) => {
  registerCommands(sdk);
};
