import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type PointerEvent, type Ref } from "react"
import { boundsOf, boxBetween, cornersOf, move, moveCorner, shapeAt, toPixel } from "../geometry"
import { t } from "../i18n"
import { colorOf } from "../labels"
import type { Annotation, Point, Shape, Size, Tool } from "../types"
import { NameForm } from "./NameForm"

const MIN_DRAG = 6 // screen pixels
const CLOSE = 14 // how near the first point of a polygon a click must be
const MAX_PIXELS = 16_000_000 // iPhones refuse a larger canvas
const FORM_HEIGHT = 136 // of the small window that asks for a name
const ROOM = { sides: 24, top: 46, bottom: 78 } // for the hint and the toolbar

type View = { scale: number; x: number; y: number }
type Drag =
  | { kind: "pan"; from: Point; view: View }
  | { kind: "box"; from: Point }
  | { kind: "move" | "corner"; index: number; corner: number; from: Point; shape: Annotation; started: boolean }
  | { kind: "pinch"; distance: number; middle: Point; view: View }

export type CanvasHandle = { zoom: (by: number) => void; fit: () => void; finish: () => void }

type Props = {
  ref: Ref<CanvasHandle>
  file: Blob
  annotations: Annotation[]
  known: string[]
  tool: Tool
  ready: boolean
  selected: number
  onSelect: (index: number) => void
  onTool: (tool: Tool) => void
  onChange: (annotations: Annotation[]) => void
  onSize: (size: Size) => void
  onPoints: (count: number) => void
  onTooSmall: () => void
}

const distance = ([ax, ay]: Point, [bx, by]: Point) => Math.hypot(ax - bx, ay - by)

export function Canvas(props: Props) {
  const { ref, file, annotations, known, tool, ready, selected, onSelect, onTool, onChange, onSize, onPoints, onTooSmall } = props
  const stage = useRef<HTMLDivElement>(null)
  const picture = useRef<HTMLCanvasElement>(null)
  const [room, setRoom] = useState<Size>({ width: 0, height: 0 })
  const [size, setSize] = useState<Size>()
  const [view, setView] = useState<View>()
  const [draft, setDraft] = useState<Shape>() // the box being dragged
  const [points, setPoints] = useState<Point[]>([]) // the polygon so far
  const [cursor, setCursor] = useState<Point>()
  const [unnamed, setUnnamed] = useState<Shape>()
  const [moving, setMoving] = useState<{ index: number; shape: Annotation }>()
  const drag = useRef<Drag>(undefined)
  const pointers = useRef(new Map<number, Point>())

  const fitted = (size: Size): View => {
    const width = room.width - 2 * ROOM.sides
    const height = room.height - ROOM.top - ROOM.bottom
    const scale = Math.max(Math.min(width / size.width, height / size.height, 4), 0.01)
    return { scale, x: (room.width - size.width * scale) / 2, y: ROOM.top + (height - size.height * scale) / 2 }
  }

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => setRoom({ width, height }))
    observer.observe(stage.current!)
    return () => observer.disconnect()
  }, [])

  // The picture is painted once; everything on top is SVG, so drawing stays quick on huge pictures too.
  useEffect(() => {
    let gone = false
    void createImageBitmap(file).then((bitmap) => {
      const canvas = picture.current
      if (!gone && canvas) {
        const { width, height } = bitmap
        const shrink = Math.min(1, Math.sqrt(MAX_PIXELS / (width * height)))
        canvas.width = Math.floor(width * shrink)
        canvas.height = Math.floor(height * shrink)
        canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
        setSize({ width, height })
        onSize({ width, height })
      }
      bitmap.close()
    })
    return () => { gone = true }
  }, [file, onSize])

  // Fits a new picture, and again when the window changes; the user's own zoom lasts until then.
  useEffect(() => {
    if (size && room.width) setView(fitted(size))
  }, [size, room.width, room.height])

  const cancel = () => {
    setDraft(undefined)
    setPoints([])
    setUnnamed(undefined)
    setMoving(undefined)
    drag.current = undefined
  }
  useEffect(cancel, [tool])
  useEffect(() => onPoints(points.length), [points.length, onPoints])

  const zoomAt = ([x, y]: Point, by: number, from = view) => {
    if (!from || !size) return
    const smallest = Math.min(fitted(size).scale, 1) / 2
    const scale = Math.min(Math.max(from.scale * by, smallest), 16)
    const ratio = scale / from.scale
    setView({ scale, x: x - (x - from.x) * ratio, y: y - (y - from.y) * ratio })
  }

  const closePolygon = (all = points) => {
    if (all.length < 3) return
    setUnnamed({ type: "polygon", points: all })
    setPoints([])
  }

  useImperativeHandle(ref, () => ({
    zoom: (by) => zoomAt([room.width / 2, room.height / 2], by),
    fit: () => size && setView(fitted(size)),
    finish: () => closePolygon(),
  }))

  // React listens to the wheel passively, and then the page can't be kept from scrolling.
  const wheel = useRef<(event: WheelEvent) => void>(undefined)
  wheel.current = (event) => {
    event.preventDefault()
    zoomAt(here(event), Math.exp(-event.deltaY * (event.deltaMode ? 0.05 : 0.0015)))
  }
  useEffect(() => {
    const element = stage.current!
    const listen = (event: WheelEvent) => wheel.current!(event)
    element.addEventListener("wheel", listen, { passive: false })
    return () => element.removeEventListener("wheel", listen)
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement) return
      if (event.key === "Escape") points.length || unnamed || draft ? cancel() : onSelect(-1)
      if (event.key === "Enter" && points.length) { event.preventDefault(); closePolygon() }
      if (event.key === "Backspace" && points.length) setPoints(points.slice(0, -1))
    }
    addEventListener("keydown", onKey)
    return () => removeEventListener("keydown", onKey)
  })

  const here = (event: { clientX: number; clientY: number }): Point => {
    const { left, top } = stage.current!.getBoundingClientRect()
    return [event.clientX - left, event.clientY - top]
  }
  const toPicture = ([x, y]: Point): Point => [(x - view!.x) / view!.scale, (y - view!.y) / view!.scale]
  const toScreen = ([x, y]: Point): Point => [x * view!.scale + view!.x, y * view!.scale + view!.y]

  const startPinch = () => {
    const [a, b] = [...pointers.current.values()]
    setDraft(undefined)
    setMoving(undefined)
    drag.current = { kind: "pinch", distance: distance(a, b), middle: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], view: view! }
  }

  const onDown = (event: PointerEvent) => {
    if (!view || !size || !ready || unnamed || event.button > 1) return
    const at = here(event)
    pointers.current.set(event.pointerId, at)
    stage.current!.setPointerCapture(event.pointerId)
    if (pointers.current.size === 2) return startPinch()
    if (event.button === 1) {
      event.preventDefault()
      drag.current = { kind: "pan", from: at, view }
    } else if (tool === "box") {
      drag.current = { kind: "box", from: at }
    } else if (tool === "select") {
      const near = event.pointerType === "touch" ? 20 : 10
      const corner = selected < 0 ? -1 : cornersOf(annotations[selected]).findIndex((c) => distance(toScreen(c), at) < near)
      const index = corner >= 0 ? selected : shapeAt(annotations, toPicture(at))
      onSelect(index)
      drag.current = index < 0
        ? { kind: "pan", from: at, view }
        : { kind: corner >= 0 ? "corner" : "move", index, corner, from: at, shape: annotations[index], started: false }
    }
  }

  const changed = (d: Drag, at: Point) => {
    if (d.kind === "corner") return moveCorner(d.shape, d.corner, toPicture(at), size!)
    if (d.kind === "move") return move(d.shape, (at[0] - d.from[0]) / view!.scale, (at[1] - d.from[1]) / view!.scale, size!)
  }

  const onMove = (event: PointerEvent) => {
    if (!view || !size) return
    const at = here(event)
    if (points.length) setCursor(at)
    if (!pointers.current.has(event.pointerId)) return
    pointers.current.set(event.pointerId, at)
    const d = drag.current
    if (d?.kind === "pan") setView({ ...d.view, x: d.view.x + at[0] - d.from[0], y: d.view.y + at[1] - d.from[1] })
    if (d?.kind === "box") setDraft(boxBetween(toPixel(toPicture(d.from), size), toPixel(toPicture(at), size)))
    if (d?.kind === "move" || d?.kind === "corner") {
      d.started ||= distance(d.from, at) > 3
      if (d.started) setMoving({ index: d.index, shape: changed(d, at)! })
    }
    if (d?.kind === "pinch" && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      const middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      const shifted = { ...d.view, x: d.view.x + middle[0] - d.middle[0], y: d.view.y + middle[1] - d.middle[1] }
      zoomAt(middle, distance(a, b) / d.distance, shifted)
    }
  }

  const onUp = (event: PointerEvent) => {
    if (!pointers.current.delete(event.pointerId) || !view || !size) return
    const at = here(event)
    const d = drag.current
    // After a pinch, the finger that is still down must not start drawing.
    if (d?.kind === "pinch") {
      if (!pointers.current.size) drag.current = undefined
      return
    }
    drag.current = undefined
    if (event.type === "pointercancel") {
      setDraft(undefined)
      return setMoving(undefined)
    }

    if (d?.kind === "box") {
      const box = boxBetween(toPixel(toPicture(d.from), size), toPixel(toPicture(at), size))
      const { w, h } = boundsOf(box)
      setDraft(undefined)
      if (Math.min(w, h) * view.scale < MIN_DRAG || Math.min(w, h) < 1) onTooSmall()
      else setUnnamed(box)
    }
    if ((d?.kind === "move" || d?.kind === "corner") && d.started) {
      setMoving(undefined)
      onChange(annotations.with(d.index, changed(d, at)!))
    }
    if (tool === "polygon" && !d && event.button === 0) {
      if (points.length > 2 && distance(toScreen(points[0]), at) < CLOSE) return closePolygon()
      const point = toPixel(toPicture(at), size)
      // The second click of a double click lands on the same spot and closes the shape.
      if (points.length && distance(toScreen(points.at(-1)!), at) < 4) return closePolygon()
      setPoints([...points, point])
      setCursor(at)
    }
  }

  const name = (label: string) => {
    onChange([...annotations, { ...unnamed!, label } as Annotation])
    onSelect(annotations.length)
    setUnnamed(undefined)
    onTool("select")
  }

  const line = (shape: Shape) => cornersOf(shape).map((point) => toScreen(point).join()).join(" ")
  const formAt = () => {
    const { x, y, w, h } = boundsOf(unnamed!)
    const [left, bottom] = toScreen([x + w / 2, y + h])
    const above = toScreen([x, y])[1] - FORM_HEIGHT - 12
    const below = bottom + 12
    const lowest = Math.max(room.height - FORM_HEIGHT - 8, 8)
    return {
      left: Math.min(Math.max(left, 150), Math.max(room.width - 150, 150)),
      top: Math.max(below <= lowest || above < 8 ? Math.min(below, lowest) : above, 8),
    }
  }

  return (
    <div ref={stage} className={`stage ${tool}`} onPointerDown={onDown} onPointerMove={onMove}
      onPointerUp={onUp} onPointerCancel={onUp} onContextMenu={(event) => event.preventDefault()}>
      <canvas ref={picture} style={view && size && {
        width: size.width, height: size.height,
        transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
      }} />
      {view && ready && (
        <svg>
          {annotations.map((annotation, i) => {
            const shape = moving?.index === i ? moving.shape : annotation
            return (
              <g key={i} className={i === selected ? "shape selected" : "shape"} style={{ color: colorOf(shape.label) }}>
                <polygon points={line(shape)} />
                {i === selected && cornersOf(shape).map((corner, n) => {
                  const [cx, cy] = toScreen(corner)
                  return <circle key={n} cx={cx} cy={cy} r={5} />
                })}
              </g>
            )
          })}
          {/* After all shapes, so no line runs through a name. */}
          <g className="labels">
            {annotations.map((annotation, i) => {
              const shape = moving?.index === i ? moving.shape : annotation
              const [x, y] = toScreen(cornersOf(shape).reduce((top, corner) => (corner[1] < top[1] ? corner : top)))
              return <text key={i} x={x + 1} y={Math.max(y - 7, 14)} style={{ color: colorOf(shape.label) }}>{shape.label}</text>
            })}
          </g>
          {(draft ?? unnamed) && <polygon className="draft" points={line((draft ?? unnamed)!)} />}
          {points.length > 0 && (
            <g className="draft">
              <polyline points={[...points.map(toScreen), ...(cursor ? [cursor] : [])].map((p) => p.join()).join(" ")} />
              {points.map((point, i) => {
                const [cx, cy] = toScreen(point)
                return <circle key={i} cx={cx} cy={cy} r={i === 0 && points.length > 2 ? 8 : 4} />
              })}
            </g>
          )}
        </svg>
      )}
      {!size && <p className="wait">{t.loading}</p>}
      {unnamed && view && (
        <div className="popup" style={formAt()} onPointerDown={(event) => event.stopPropagation()}>
          <NameForm known={known} onSave={name} onCancel={cancel} />
        </div>
      )}
    </div>
  )
}
