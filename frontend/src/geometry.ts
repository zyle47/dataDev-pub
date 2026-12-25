import type { Point, Shape, Size } from "./types"

const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max)

/** Whole pixels, inside the picture. That is also what the server accepts. */
export const toPixel = ([x, y]: Point, { width, height }: Size): Point => [
  Math.round(clamp(x, width)),
  Math.round(clamp(y, height)),
]

export function boxBetween([ax, ay]: Point, [bx, by]: Point): Shape {
  return { type: "box", x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(ax - bx), h: Math.abs(ay - by) }
}

/** The corners of a box in drawing order, or the points of a polygon. */
export function cornersOf(shape: Shape): Point[] {
  if (shape.type === "polygon") return shape.points
  const { x, y, w, h } = shape
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
}

export function boundsOf(shape: Shape) {
  const xs = cornersOf(shape).map(([x]) => x)
  const ys = cornersOf(shape).map(([, y]) => y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

/** Shoelace formula. */
export function areaOf(shape: Shape) {
  const points = cornersOf(shape)
  return Math.abs(points.reduce((sum, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length]
    return sum + x * ny - nx * y
  }, 0)) / 2
}

export function contains(shape: Shape, [px, py]: Point) {
  const points = cornersOf(shape)
  let inside = false
  points.forEach(([x, y], i) => {
    const [ox, oy] = points[(i + points.length - 1) % points.length]
    if (y > py !== oy > py && px < ((ox - x) * (py - y)) / (oy - y) + x) inside = !inside
  })
  return inside
}

/** The smallest shape under the point, so a car in front of a house can still be picked. */
export function shapeAt(shapes: Shape[], point: Point) {
  let found = -1
  shapes.forEach((shape, i) => {
    if (contains(shape, point) && (found < 0 || areaOf(shape) <= areaOf(shapes[found]))) found = i
  })
  return found
}

/** Moves the whole shape, but never over the edge of the picture. */
export function move<T extends Shape>(shape: T, dx: number, dy: number, { width, height }: Size): T {
  const bounds = boundsOf(shape)
  const x = Math.round(Math.min(Math.max(dx, -bounds.x), width - bounds.x - bounds.w))
  const y = Math.round(Math.min(Math.max(dy, -bounds.y), height - bounds.y - bounds.h))
  return shape.type === "box"
    ? { ...shape, x: shape.x + x, y: shape.y + y }
    : { ...shape, points: shape.points.map(([px, py]) => [px + x, py + y]) }
}

/** Drags one corner. A box keeps the opposite corner where it is. */
export function moveCorner<T extends Shape>(shape: T, corner: number, to: Point, size: Size): T {
  const point = toPixel(to, size)
  if (shape.type === "polygon") return { ...shape, points: shape.points.with(corner, point) }
  const box = boxBetween(cornersOf(shape)[(corner + 2) % 4], point) as { w: number; h: number }
  return { ...shape, ...box, w: Math.max(box.w, 1), h: Math.max(box.h, 1) }
}
