import { defineConfig } from "@playwright/test";

// The app's own tests, which start it with Playwright's Electron support and add made-up sites to it,
// each test with a folder of its own for the app's sites. They drive the built app: `pnpm test:app`
// builds it first.

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  globalSetup: "./global-setup.ts",
  // Starting the app takes a few seconds, and some tests start it twice.
  timeout: 60_000,
  // One at a time: a computer's focus is on one app, so another test's would take it, as its windows show,
  // from a test that waits for a window of its own to be in front.
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["github"], ["list"]] : [["list"]],
});
