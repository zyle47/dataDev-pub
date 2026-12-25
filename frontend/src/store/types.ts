import type { Annotation } from "../types"

export type Picture = { id: number; name: string; thumbnail: string }
export type Change = { type: "pictures" } | { type: "annotations"; id: number }

/** Why a file was not accepted; the app has a text for each. */
export type Refusal = "type" | "size" | "failed"
export class RefusedFile extends Error {
  constructor(public reason: Refusal) {
    super(reason)
  }
}

/** Where the pictures live: on the server, or in this browser only. */
export interface Store {
  /** True when nothing ever leaves this browser. */
  local: boolean
  pictures(): Promise<Picture[]>
  /** The picture itself, in full size. */
  file(id: number): Promise<Blob>
  add(file: File, annotations?: Annotation[]): Promise<void>
  remove(id: number): Promise<void>
  annotations(id: number): Promise<Annotation[]>
  save(id: number, annotations: Annotation[]): Promise<void>
  /** Tells about changes made in other windows. Returns how to stop listening. */
  subscribe(listener: (change: Change) => void): () => void
}

export const MAX_FILE_SIZE = 10 * 1024 * 1024 // keep in step with backend/images.py
export const FILE_TYPES = ["image/jpeg", "image/png", "image/webp"]

export function checkFile(file: File) {
  if (!FILE_TYPES.includes(file.type)) throw new RefusedFile("type")
  if (file.size > MAX_FILE_SIZE) throw new RefusedFile("size")
}
