import { areaOf, boundsOf, cornersOf } from "./geometry"
import type { Annotation, Size } from "./types"

/** https://cocodataset.org/#format-data */
export function toCoco(fileName: string, { width, height }: Size, annotations: Annotation[]) {
  const labels = [...new Set(annotations.map(({ label }) => label))].sort()
  return {
    images: [{ id: 1, file_name: fileName, width, height }],
    categories: labels.map((name, i) => ({ id: i + 1, name })),
    annotations: annotations.map((annotation, i) => {
      const { x, y, w, h } = boundsOf(annotation)
      return {
        id: i + 1,
        image_id: 1,
        category_id: labels.indexOf(annotation.label) + 1,
        bbox: [x, y, w, h],
        area: areaOf(annotation),
        segmentation: [cornersOf(annotation).flat()],
        iscrowd: 0,
      }
    }),
  }
}

export function downloadJson(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }))
  const link = Object.assign(document.createElement("a"), { href: url, download: name })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
