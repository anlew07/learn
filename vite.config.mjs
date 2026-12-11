import { resolve } from "node:path";
import { defineConfig } from "vite";

// Keep the legacy entry, player-facing menu and isolated dungeon preview.
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        play: resolve(import.meta.dirname, "play/index.html"),
        dungeon: resolve(import.meta.dirname, "experiments/dungeon-space-combat/index.html"),
      },
    },
  },
});
