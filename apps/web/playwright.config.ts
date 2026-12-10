import { defineConfig, devices } from "@playwright/test";

const PORT = 3101;

/** E2E runs against the real static export (`out/`), the same files the web and Tauri builds ship. */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { browserName: "chromium", viewport: { width: 1280, height: 800 } }, grepInvert: /@mobile/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, grep: /@mobile/ },
    // Browser matrix (Phase 8): the same desktop suite in Safari's and Firefox's engines.
    { name: "webkit", use: { browserName: "webkit", viewport: { width: 1280, height: 800 } }, grepInvert: /@mobile/ },
    { name: "firefox", use: { browserName: "firefox", viewport: { width: 1280, height: 800 } }, grepInvert: /@mobile/ },
    { name: "mobile-safari", use: { ...devices["iPhone 15"] }, grep: /@mobile/ },
  ],
  webServer: {
    command: "npm run build && npm run serve",
    port: PORT,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
