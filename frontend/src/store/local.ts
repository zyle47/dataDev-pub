import type { Annotation } from "../types"
import { checkFile, RefusedFile, type Change, type Store } from "./types"

// The bytes and not the file itself: Safari refuses to store files in a private window.
type Row = { id: number; name: string; thumbnail: string; type: string; bytes: ArrayBuffer; annotations: Annotation[] }

const THUMBNAIL = 320
const channel = "BroadcastChannel" in window ? new BroadcastChannel("annotation-tool") : undefined
const tell = (change: Change) => channel?.postMessage(change)

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

let opened: Promise<IDBDatabase> | undefined
const database = () =>
  (opened ??= (() => {
    const request = indexedDB.open("annotation-tool", 1)
    request.onupgradeneeded = () => request.result.createObjectStore("pictures", { keyPath: "id", autoIncrement: true })
    return done(request)
  })())

const table = async (mode: IDBTransactionMode = "readonly") =>
  (await database()).transaction("pictures", mode).objectStore("pictures")

async function row(id: number): Promise<Row> {
  const found = await done((await table()).get(id))
  if (!found) throw new Error(`No picture ${id}`)
  return found
}

/** Fails when the file is not really a picture. */
async function thumbnailOf(file: Blob) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, THUMBNAIL / Math.min(bitmap.width, bitmap.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL("image/jpeg", 0.8)
}

export const localStore: Store = {
  local: true,

  async pictures() {
    const rows: Row[] = await done((await table()).getAll())
    return rows.map(({ id, name, thumbnail }) => ({ id, name, thumbnail }))
  },

  async file(id) {
    const { bytes, type } = await row(id)
    return new Blob([bytes], { type })
  },

  async add(file, annotations = []) {
    checkFile(file)
    const thumbnail = await thumbnailOf(file).catch(() => {
      throw new RefusedFile("type")
    })
    const { name, type } = file
    const bytes = await file.arrayBuffer()
    await done((await table("readwrite")).add({ name, thumbnail, type, bytes, annotations }))
    tell({ type: "pictures" })
  },

  async remove(id) {
    await done((await table("readwrite")).delete(id))
    tell({ type: "pictures" })
  },

  annotations: async (id) => (await row(id)).annotations,

  async save(id, annotations) {
    // Read and write in one transaction, so nothing can slip in between.
    const pictures = await table("readwrite")
    const found = await done(pictures.get(id))
    if (!found) throw new Error(`No picture ${id}`)
    await done(pictures.put({ ...found, annotations }))
    tell({ type: "annotations", id })
  },

  subscribe(listener) {
    const onMessage = ({ data }: MessageEvent<Change>) => listener(data)
    channel?.addEventListener("message", onMessage)
    return () => channel?.removeEventListener("message", onMessage)
  },
}
