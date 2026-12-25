export type Point = [number, number]

export type Box = { type: "box"; x: number; y: number; w: number; h: number; label: string }
export type Polygon = { type: "polygon"; points: Point[]; label: string }
export type Annotation = Box | Polygon

/** A shape that has no name yet. */
export type Shape = Omit<Box, "label"> | Omit<Polygon, "label">

export type Tool = "select" | "box" | "polygon"
export type Size = { width: number; height: number }
