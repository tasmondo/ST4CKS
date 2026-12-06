import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.STANDALONE_PORT ?? 3300);

/** Standalone demo build: run `npm run demo:standalone` first. Serves dist/standalone as plain static files. */
export default defineConfig({
  testDir: "./tests/e2e-standalone",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: [["list"]],
  outputDir: "test-results/standalone",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "off",
    launchOptions: { args: ["--autoplay-policy=no-user-gesture-required", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } } }],
  webServer: {
    command: `python3 -m http.server ${PORT} --bind 127.0.0.1 --directory dist/standalone`,
    url: `http://127.0.0.1:${PORT}/index.html`,
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
