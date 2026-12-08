import { resolve } from "node:path";
import { defineConfig } from "vite";

// Keep the old game entry and expose only the isolated dungeon preview.
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        dungeon: resolve(import.meta.dirname, "experiments/dungeon-space-combat/index.html"),
      },
    },
  },
});
