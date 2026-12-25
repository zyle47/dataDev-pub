import { describe, expect, it } from "vitest"
import { toCoco } from "./export"
import { areaOf, boxBetween, contains, move, moveCorner, shapeAt, toPixel } from "./geometry"
import type { Annotation, Shape } from "./types"

const size = { width: 100, height: 80 }
const box = (x: number, y: number, w: number, h: number) => ({ type: "box", x, y, w, h }) as const
const triangle: Shape = { type: "polygon", points: [[0, 0], [10, 0], [0, 10]] }

describe("shapes", () => {
  it("makes the same box whichever corner the drag starts from", () => {
    expect(boxBetween([5, 6], [1, 2])).toEqual(box(1, 2, 4, 4))
    expect(boxBetween([1, 6], [5, 2])).toEqual(box(1, 2, 4, 4))
  })

  it("keeps points inside the picture, in whole pixels", () => {
    expect(toPixel([-3, 90], size)).toEqual([0, 80])
    expect(toPixel([10.4, 10.6], size)).toEqual([10, 11])
  })

  it("knows what is inside a polygon and how big it is", () => {
    expect(contains(triangle, [2, 2])).toBe(true)
    expect(contains(triangle, [8, 8])).toBe(false)
    expect(areaOf(triangle)).toBe(50)
  })

  it("picks the smallest shape under the mouse", () => {
    expect(shapeAt([box(20, 20, 5, 5), box(0, 0, 60, 60)], [22, 22])).toBe(0)
    expect(shapeAt([box(0, 0, 60, 60)], [70, 70])).toBe(-1)
  })

  it("stops at the edge when a shape is moved", () => {
    expect(move(box(90, 10, 10, 10), 50, -50, size)).toEqual(box(90, 0, 10, 10))
    expect(move(triangle, -5, 3, size)).toEqual({ type: "polygon", points: [[0, 3], [10, 3], [0, 13]] })
  })

  it("keeps the opposite corner when one is dragged, even past it", () => {
    expect(moveCorner(box(10, 10, 20, 20), 0, [15, 12], size)).toEqual(box(15, 12, 15, 18))
    expect(moveCorner(box(10, 10, 20, 20), 0, [40, 40], size)).toEqual(box(30, 30, 10, 10))
    expect(moveCorner(box(10, 10, 20, 20), 2, [10, 10], size)).toMatchObject({ w: 1, h: 1 })
  })
})

it("exports COCO", () => {
  const annotations: Annotation[] = [
    { ...box(1, 2, 3, 4), label: "dog" },
    { type: "polygon", points: [[0, 0], [10, 0], [0, 10]], label: "car" },
    { ...box(5, 5, 2, 2), label: "dog" },
  ]
  const coco = toCoco("a.png", size, annotations)
  expect(coco.categories).toEqual([{ id: 1, name: "car" }, { id: 2, name: "dog" }])
  expect(coco.annotations.map((one) => one.category_id)).toEqual([2, 1, 2])
  expect(coco.annotations[0]).toMatchObject({ bbox: [1, 2, 3, 4], area: 12, segmentation: [[1, 2, 4, 2, 4, 6, 1, 6]] })
  expect(coco.annotations[1]).toMatchObject({ bbox: [0, 0, 10, 10], area: 50 })
})
