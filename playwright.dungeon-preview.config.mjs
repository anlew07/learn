import { defineConfig } from "@playwright/test";
import base from "./playwright.config.mjs";

export default defineConfig({
  ...base,
  testMatch: [
    "dungeon-session-14.pw.js",
    "dungeon-first-screen.pw.js",
    "dungeon-mark-preview.pw.js",
    "dungeon-lunge-feedback.pw.js",
  ],
  use: {
    ...base.use,
    baseURL: "http://127.0.0.1:4174/learn/",
  },
  webServer: {
    command: "npm run preview -- --host 127.0.0.1 --port 4174 --strictPort --base=/learn/",
    url: "http://127.0.0.1:4174/learn/experiments/dungeon-space-combat/",
    timeout: 60_000,
    reuseExistingServer: false,
  },
});
