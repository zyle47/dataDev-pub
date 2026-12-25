import type { Annotation } from "../types"
import { checkFile, RefusedFile, type Picture, type Store } from "./types"

const API = import.meta.env.VITE_API_URL ?? "/api"
const CLIENT_ID = Math.random().toString(36).slice(2) // so this window can ignore its own events

async function call(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers)
  headers.set("X-Client-Id", CLIENT_ID)
  const response = await fetch(API + path, { ...options, headers })
  if (!response.ok) throw new Error(`${response.status} ${path}`)
  return response
}

type ServerImage = { image_id: number; url: string; name: string | null; thumbnail: string }

let urls = new Map<number, string>()

export const serverStore: Store = {
  local: false,

  async pictures() {
    const images: ServerImage[] = await (await call("/images/")).json()
    urls = new Map(images.map(({ image_id: id, url }) => [id, url]))
    return images.map(({ image_id: id, name, thumbnail }): Picture => ({
      id,
      name: name ?? `#${id}`,
      thumbnail: API + thumbnail,
    }))
  },

  file: async (id) => (await call(urls.get(id)!)).blob(),

  async add(file, annotations = []) {
    checkFile(file)
    const body = new FormData()
    body.append("file", file)
    const response = await fetch(`${API}/images/`, { method: "POST", body })
    if (response.status === 400) throw new RefusedFile("type")
    if (response.status === 413) throw new RefusedFile("size")
    if (!response.ok) throw new RefusedFile("failed")
    const { image_id: id } = await response.json()
    if (annotations.length) await this.save(id, annotations)
  },

  remove: async (id) => void (await call(`/images/${id}`, { method: "DELETE" })),

  annotations: async (id) => (await call(`/images/${id}/annotations`)).json() as Promise<Annotation[]>,

  save: async (id, annotations) =>
    void (await call(`/images/${id}/annotations`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(annotations),
    })),

  subscribe(listener) {
    const url = new URL(`${API}/ws`, location.href)
    url.protocol = url.protocol.replace("http", "ws")
    let socket: WebSocket
    let timer = 0
    let stopped = false
    let lost = false

    const connect = () => {
      socket = new WebSocket(url)
      socket.onopen = () => {
        // Anything could have changed while we were not listening.
        if (lost) listener({ type: "pictures" })
        lost = false
      }
      socket.onmessage = ({ data }) => {
        const event = JSON.parse(data)
        if (event.type === "images.updated") listener({ type: "pictures" })
        if (event.type === "annotations.updated" && event.client_id !== CLIENT_ID)
          listener({ type: "annotations", id: event.image_id })
      }
      socket.onclose = () => {
        lost = true
        if (!stopped) timer = window.setTimeout(connect, 3000)
      }
    }
    // A tick later, so React's double mount in development does not open two.
    timer = window.setTimeout(connect)

    return () => {
      stopped = true
      clearTimeout(timer)
      socket?.close()
    }
  },
}
