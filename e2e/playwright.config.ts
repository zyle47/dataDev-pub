import { defineConfig, devices } from "@playwright/test"

// BASE_URL is a running app: http://localhost:3000 from Docker, or a build that keeps everything in the browser.
export default defineConfig({
  testDir: "tests",
  timeout: 30_000,
  workers: 1, // with the backend, all tests share one gallery
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
    locale: "en-US",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", testMatch: "app.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 860 } } },
    { name: "safari", testMatch: "app.spec.ts", use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 860 } } },
    { name: "phone", testMatch: "phone.spec.ts", use: devices["Pixel 7"] },
    { name: "iphone", testMatch: "phone.spec.ts", use: devices["iPhone 15"] },
  ],
})
