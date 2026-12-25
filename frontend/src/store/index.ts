import { t } from "../i18n"
import type { Annotation } from "../types"
import { localStore } from "./local"
import { serverStore } from "./server"

export * from "./types"

/** Built with VITE_STORAGE=local, the app runs without the backend and keeps everything in the browser. */
export const store = import.meta.env.VITE_STORAGE === "local" ? localStore : serverStore

export async function addSamples() {
  const folder = `${import.meta.env.BASE_URL}samples/`
  const samples: { file: string; annotations: Annotation[] }[] = await (await fetch(`${folder}samples.json`)).json()
  for (const { file, annotations } of samples) {
    const blob = await (await fetch(folder + file)).blob()
    const named = annotations.map((one) => ({ ...one, label: t.things[one.label] ?? one.label }))
    await store.add(new File([blob], file, { type: "image/webp" }), named)
  }
}
