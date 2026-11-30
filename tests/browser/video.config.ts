/**
 * Records the demo video, outside the test suite (bun run video):
 *   bun run video   # against the dev stack at http://afreact.localhost
 */
import { defineConfig, devices } from "@playwright/test";
import { AUTH } from "./harness";

const size = { width: 1280, height: 800 };

export default defineConfig({
  testDir: ".",
  outputDir: "../../test-results/video",
  timeout: 180_000,
  workers: 1,
  reporter: [["list"], ["html", { open: "never", outputFolder: "../../playwright-report" }]],
  use: {
    baseURL: process.env.CIVICRM_BASE_URL ?? "http://afreact.localhost",
  },
  projects: [
    { name: "setup", testMatch: /.*\.setup\.ts/ },
    {
      name: "video",
      testMatch: /.*\.video\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        storageState: AUTH,
        viewport: size,
      },
      dependencies: ["setup"],
    },
  ],
});
