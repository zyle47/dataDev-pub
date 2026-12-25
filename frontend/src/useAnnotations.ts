import { useCallback, useEffect, useRef, useState } from "react"
import { store } from "./store"
import type { Annotation } from "./types"

export type Status = "loading" | "saved" | "saving" | "failed"
type History = { past: Annotation[][]; now: Annotation[]; future: Annotation[][] }
const EMPTY: History = { past: [], now: [], future: [] }

/**
 * The annotations of one picture. Every change is saved at once, so there is nothing to forget and
 * nothing for another window to overwrite; undo takes the place of "are you sure?".
 */
export function useAnnotations(id: number | undefined) {
  const [history, setHistory] = useState(EMPTY)
  const [status, setStatus] = useState<Status>("loading")
  const [loaded, setLoaded] = useState<number>()
  const current = useRef({ id, history: EMPTY })
  // What still has to be written, by picture: switching to another one must not drop it.
  const waiting = useRef(new Map<number, Annotation[]>())
  const writing = useRef(false)
  const changes = useRef(0)

  const show = useCallback((next: History) => {
    current.current.history = next
    setHistory(next)
  }, [])

  const write = useCallback(async () => {
    if (writing.current) return
    writing.current = true
    let failed = false
    while (waiting.current.size && !failed) {
      const [target, annotations] = waiting.current.entries().next().value!
      setStatus("saving")
      try {
        await store.save(target, annotations)
        // Unless something newer came in while this was on its way.
        if (waiting.current.get(target) === annotations) waiting.current.delete(target)
      } catch {
        failed = true
      }
    }
    writing.current = false
    setStatus(failed ? "failed" : "saved")
  }, [])

  const load = useCallback(async (target: number) => {
    const pending = waiting.current.get(target)
    const before = changes.current
    try {
      const now = pending ?? (await store.annotations(target))
      // Somebody drew in the meantime: what is on the screen is newer than this answer.
      if (current.current.id !== target || changes.current !== before) return
      show({ past: [], now, future: [] })
      setLoaded(target)
      if (!waiting.current.size) setStatus("saved")
    } catch {
      if (current.current.id === target) setStatus("failed")
    }
  }, [show])

  useEffect(() => {
    current.current.id = id
    show(EMPTY)
    setLoaded(undefined)
    if (id === undefined) return
    setStatus("loading")
    void load(id)
  }, [id, load, show])

  useEffect(
    () => store.subscribe((change) => {
      const { id } = current.current
      if (change.type === "annotations" && change.id === id && !waiting.current.has(id)) void load(id)
    }),
    [load],
  )

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (waiting.current.size) event.preventDefault()
    }
    addEventListener("beforeunload", warn)
    return () => removeEventListener("beforeunload", warn)
  }, [])

  const apply = useCallback((next: History) => {
    const { id } = current.current
    if (id === undefined) return
    changes.current++
    show(next)
    waiting.current.set(id, next.now)
    void write()
  }, [show, write])

  const change = useCallback((now: Annotation[]) => {
    const { history } = current.current
    apply({ past: [...history.past.slice(-99), history.now], now, future: [] })
  }, [apply])

  const undo = useCallback(() => {
    const { past, now, future } = current.current.history
    if (past.length) apply({ past: past.slice(0, -1), now: past.at(-1)!, future: [now, ...future] })
  }, [apply])

  const redo = useCallback(() => {
    const { past, now, future } = current.current.history
    if (future.length) apply({ past: [...past, now], now: future[0], future: future.slice(1) })
  }, [apply])

  /** The picture is gone, so nothing about it needs saving any more. */
  const forget = useCallback((id: number) => void waiting.current.delete(id), [])

  const retry = useCallback(() => {
    const { id } = current.current
    if (waiting.current.size) void write()
    else if (id !== undefined) void load(id)
  }, [load, write])

  return {
    annotations: history.now,
    /** Until then nobody may draw, or the first line would replace everything already there. */
    ready: loaded !== undefined && loaded === id,
    status,
    change,
    undo: history.past.length ? undo : undefined,
    redo: history.future.length ? redo : undefined,
    retry,
    forget,
  }
}
