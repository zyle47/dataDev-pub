import AxeBuilder from "@axe-core/playwright"
import { expect, test } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { drag, drawBox, labels, openPicture, openSamples, saved, spot } from "./app"

let problems: string[]
test.beforeEach(async ({ page }) => {
  problems = []
  page.on("pageerror", (error) => problems.push(error.message))
  page.on("console", (message) => message.type() === "error" && problems.push(message.text()))
  await openSamples(page)
})
test.afterEach(() => expect(problems).toEqual([]))

test("a box is saved without a save button", async ({ page }) => {
  await drawBox(page, [0.02, 0.36], [0.12, 0.7], "tree")
  await expect(labels(page)).toHaveCount(7)
  await saved(page)
  await page.reload()
  await openPicture(page, "street.webp")
  await expect(labels(page).last()).toHaveText("tree")
})

// In the first version the number of new annotations stayed 0, so this could not be saved.
test("deleting one and drawing another are both saved", async ({ page }) => {
  await page.getByRole("button", { name: "Delete dog" }).click()
  await drawBox(page, [0.77, 0.3], [0.94, 0.72], "tree")
  await saved(page)
  await page.reload()
  await openPicture(page, "street.webp")
  await expect(labels(page)).toHaveText(["car", "car", "person", "bicycle", "building", "tree"])
})

// In the first version any save in another window threw away what was drawn here.
test("two windows do not lose each other's work", async ({ page, context }) => {
  const other = await context.newPage()
  await other.goto("./")
  await openPicture(other, "harbour.webp")
  await drawBox(page, [0.02, 0.36], [0.12, 0.7], "tree")
  await drawBox(other, [0.2, 0.25], [0.26, 0.29], "gull")
  await saved(other)
  await expect(labels(page).last()).toHaveText("tree")

  await openPicture(other, "street.webp")
  await expect(labels(other).last()).toHaveText("tree")
  await drawBox(other, [0.77, 0.3], [0.94, 0.72], "second tree")
  await expect(labels(page)).toHaveCount(8)
  await expect(labels(page).last()).toHaveText("second tree")
})

test("a polygon closes on its first point", async ({ page }) => {
  await page.keyboard.press("p")
  for (const [x, y] of [[0.79, 0.15], [0.85, 0.08], [0.9, 0.18], [0.79, 0.15]]) {
    await page.mouse.click(...(await spot(page, x, y)))
  }
  await page.getByRole("textbox", { name: "What is this?" }).fill("cloud")
  await page.keyboard.press("Enter")
  await expect(labels(page).last()).toHaveText("cloud")
  await expect(page.locator(".shape.selected circle")).toHaveCount(3)
})

test("shapes can be moved, renamed and brought back", async ({ page }) => {
  const dog = page.locator(".shape").nth(3).locator("polygon")
  const before = await dog.getAttribute("points")
  await drag(page, [0.75, 0.7], [0.65, 0.9])
  await expect(dog).not.toHaveAttribute("points", before!)
  await page.keyboard.press("ControlOrMeta+z")
  await expect(dog).toHaveAttribute("points", before!)

  await page.getByRole("button", { name: "Rename: dog" }).click()
  await page.keyboard.type("puppy")
  await page.keyboard.press("Enter")
  await expect(labels(page).nth(3)).toHaveText("puppy")
  await page.keyboard.press("ControlOrMeta+z")
  await expect(labels(page).nth(3)).toHaveText("dog")

  await page.getByRole("button", { name: "Clear all" }).click()
  await expect(labels(page)).toHaveCount(0)
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(labels(page)).toHaveCount(6)
})

test("zoom keeps the shapes on the picture", async ({ page }) => {
  const picture = page.locator(".stage canvas")
  const car = page.locator(".shape polygon").first()
  const place = async () => {
    const [a, b] = [(await picture.boundingBox())!, (await car.boundingBox())!]
    return [(b.x - a.x) / a.width, (b.y - a.y) / a.height, b.width / a.width]
  }
  const before = await place()
  const width = (await picture.boundingBox())!.width
  await page.mouse.move(...(await spot(page, 0.3, 0.8)))
  await page.mouse.wheel(0, -600)
  await expect.poll(async () => (await picture.boundingBox())!.width).toBeGreaterThan(width * 1.5)
  for (const [i, value] of (await place()).entries()) expect(value).toBeCloseTo(before[i], 1)
})

test("only real pictures are accepted", async ({ page }) => {
  await page.locator("input[type=file]").setInputFiles([
    { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") },
    { name: "fake.png", mimeType: "image/png", buffer: Buffer.from("<script>alert(1)</script>") },
    { name: "huge.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(10 * 1024 * 1024 + 1) },
  ])
  await expect(page.getByRole("alert")).toContainText("notes.txt is not a JPG, PNG or WebP picture.")
  await expect(page.getByRole("alert")).toContainText("fake.png is not a JPG, PNG or WebP picture.")
  await expect(page.getByRole("alert")).toContainText("huge.jpg is larger than 10 MB.")
  await expect(page.locator(".thumb")).toHaveCount(3)
  problems = problems.filter((problem) => !problem.includes("400")) // the browser logs the refused request
})

test("the export opens in other tools", async ({ page }) => {
  await page.getByRole("button", { name: "Export" }).click()
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "COCO JSON" }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe("street.coco.json")
  const coco = JSON.parse(await readFile(await file.path(), "utf8"))
  expect(coco.images).toEqual([{ id: 1, file_name: "street.webp", width: 1920, height: 1200 }])
  expect(coco.annotations).toHaveLength(6)
})

for (const theme of ["light", "dark"] as const) {
  test(`the ${theme} theme is readable and stays`, async ({ page }) => {
    const root = page.locator("html")
    if ((await root.getAttribute("data-theme")) !== theme) await page.getByRole("button", { name: "Switch between light and dark" }).click()
    await page.reload()
    await expect(root).toHaveAttribute("data-theme", theme)
    await openPicture(page, "street.webp")
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([])
  })
}
