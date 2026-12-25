import { expect, test } from "@playwright/test"
import { labels, openSamples, saved, spot } from "./app"

test("a polygon can be drawn with a finger", async ({ page }) => {
  await openSamples(page)
  await page.getByRole("button", { name: "Polygon" }).tap()
  for (const [x, y] of [[0.79, 0.15], [0.85, 0.06], [0.92, 0.2]]) {
    await page.touchscreen.tap(...(await spot(page, x, y)))
  }
  await page.getByRole("button", { name: "Finish" }).tap()
  await page.getByRole("textbox", { name: "What is this?" }).fill("cloud")
  await page.getByRole("button", { name: "Save name" }).tap()
  await expect(labels(page).last()).toHaveText("cloud")
  await saved(page)
})

test("nothing sticks out of the screen", async ({ page }) => {
  await openSamples(page)
  for (const [width, lang] of [320, 360, 430, 700].flatMap((width) => ["en", "sr", "de"].map((lang) => [width, lang] as const))) {
    await page.setViewportSize({ width, height: 700 })
    await page.goto(`./?lang=${lang}`)
    await expect(page.locator(".status.saved")).toBeAttached()
    const out = await page.evaluate(() =>
      [...document.querySelectorAll("header > *, .toolbar, .annotations .tool")]
        .filter((element) => element.getBoundingClientRect().right > innerWidth + 0.5 || element.getBoundingClientRect().left < -0.5)
        .map((element) => element.className))
    expect(out, `${width}px ${lang}`).toEqual([])
  }
})
