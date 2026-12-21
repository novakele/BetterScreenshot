import { defineConfig } from "@caido-community/dev";
import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import path from "path";

export default defineConfig({
  id: "betterscreenshot",
  name: "BetterScreenshot",
  description:
    "Report-ready images of a request and its response: right-click any request, trim the noise, wrap at 120 columns, copy or save.",
  version: "0.1.2",
  author: {
    name: "novakele",
    email: "novakele@pm.me",
    url: "https://github.com/novakele/BetterScreenshot",
  },
  plugins: [
    {
      kind: "backend",
      id: "backend",
      root: "packages/backend",
    },
    {
      kind: "frontend",
      id: "frontend",
      root: "packages/frontend",
      backend: {
        id: "backend",
      },
      vite: {
        plugins: [vue(), tailwindcss()],
        build: {
          rollupOptions: {
            external: ["@caido/frontend-sdk", "vue"],
          },
        },
        resolve: {
          alias: [
            {
              find: "@",
              replacement: path.resolve(__dirname, "packages/frontend/src"),
            },
          ],
        },
      },
    },
  ],
});
