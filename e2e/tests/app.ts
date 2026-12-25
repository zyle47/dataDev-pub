import { expect, type Page } from "@playwright/test"

/** Opens the app with exactly the three sample pictures and nothing left from other tests. */
export async function openSamples(page: Page) {
  await page.goto("./")
  const thumbs = page.locator(".thumb")
  const empty = page.getByRole("button", { name: "Use the sample pictures" })
  // The version without a server fills itself on the first visit.
  await expect(page.getByRole("heading", { name: "Annotations" })).toBeVisible()
  if (await page.getByText("Your pictures stay in this browser").isVisible()) await expect(thumbs).toHaveCount(3)
  else {
    await expect(thumbs.first().or(empty)).toBeVisible()
    while (await thumbs.count()) {
      const left = await thumbs.count()
      await thumbs.first().locator(".remove").click()
      await page.getByRole("button", { name: "Delete picture" }).click()
      await expect(thumbs).toHaveCount(left - 1)
    }
    await empty.click()
    await expect(thumbs).toHaveCount(3)
  }
  await openPicture(page, "street.webp")
}

export async function openPicture(page: Page, name: string) {
  await page.getByRole("button", { name, exact: true }).click()
  await expect(page.locator(".shape").first()).toBeVisible()
}

/** A place on the picture, in parts of its width and height. */
export async function spot(page: Page, x: number, y: number) {
  const box = (await page.locator(".stage canvas").boundingBox())!
  return [box.x + box.width * x, box.y + box.height * y] as const
}

export async function drag(page: Page, from: [number, number], to: [number, number]) {
  await page.mouse.move(...(await spot(page, ...from)))
  await page.mouse.down()
  await page.mouse.move(...(await spot(page, ...to)), { steps: 5 })
  await page.mouse.up()
}

export async function drawBox(page: Page, from: [number, number], to: [number, number], label: string) {
  await page.getByRole("button", { name: "Box", exact: true }).click()
  await drag(page, from, to)
  await page.getByRole("textbox", { name: "What is this?" }).fill(label)
  await page.keyboard.press("Enter")
}

export const labels = (page: Page) => page.locator(".annotations li .pick")
export const saved = (page: Page) => expect(page.locator(".status")).toHaveText("Saved")
