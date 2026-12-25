import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react"
import { Canvas, type CanvasHandle } from "./components/Canvas"
import { Dialog } from "./components/Dialog"
import { Icon, type IconName } from "./components/Icon"
import { NameForm } from "./components/NameForm"
import { downloadJson, toCoco } from "./export"
import { lang, LANGS, t } from "./i18n"
import { colorOf } from "./labels"
import { addSamples, FILE_TYPES, RefusedFile, store, type Picture } from "./store"
import type { Size, Tool } from "./types"
import { useAnnotations } from "./useAnnotations"

const HOME = import.meta.env.VITE_HOME_URL
const TOOLS: [Tool, string][] = [["select", "V"], ["box", "B"], ["polygon", "P"]]

function toggleTheme() {
  const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark"
  document.documentElement.dataset.theme = theme
  try {
    localStorage.setItem("theme", theme)
  } catch {
    // Then it lasts until the page is closed.
  }
}

function remember(key: string) {
  try {
    if (localStorage.getItem(key)) return false
    localStorage.setItem(key, "1")
    return true
  } catch {
    return false
  }
}

export default function App() {
  const [pictures, setPictures] = useState<Picture[]>()
  const [broken, setBroken] = useState(false)
  const [current, setCurrent] = useState<number>()
  const [file, setFile] = useState<{ id: number; blob: Blob }>()
  const [size, setSize] = useState<Size>()
  const [tool, setTool] = useState<Tool>("select")
  const [selected, setSelected] = useState(-1)
  const [renaming, setRenaming] = useState(-1)
  const [removing, setRemoving] = useState<Picture>()
  const [adding, setAdding] = useState<[number, number]>()
  const [messages, setMessages] = useState<string[]>([])
  const [dropping, setDropping] = useState(false)
  const [polygonPoints, setPolygonPoints] = useState(0)
  const [exporting, setExporting] = useState(false)
  const canvas = useRef<CanvasHandle>(null)
  const input = useRef<HTMLInputElement>(null)

  const { annotations, ready, status, change, undo, redo, retry, forget } = useAnnotations(current)
  const picture = pictures?.find(({ id }) => id === current)
  const known = useMemo(() => [...new Set(annotations.map(({ label }) => label))], [annotations])

  const refresh = useCallback(async () => {
    try {
      const all = await store.pictures()
      setPictures(all)
      setBroken(false)
      // Stay on the same picture; if it was deleted in another window, take the first one.
      setCurrent((id) => (all.some((one) => one.id === id) ? id : all[0]?.id))
      return all
    } catch {
      setBroken(true)
    }
  }, [])

  useEffect(() => {
    void (async () => {
      const all = await refresh()
      // Visitors of the version without a server should have something to play with.
      if (store.local && all?.length === 0 && remember("samples")) {
        await addSamples().catch(() => setMessages([t.loadFailed]))
        await refresh()
      }
    })()
    return store.subscribe((change) => change.type === "pictures" && void refresh())
  }, [refresh])

  useEffect(() => {
    setSelected(-1)
    setRenaming(-1)
    setSize(undefined)
    if (current === undefined) return setFile(undefined)
    let gone = false
    store.file(current).then(
      (blob) => gone || setFile({ id: current, blob }),
      () => gone || setMessages([t.loadFailed]),
    )
    return () => { gone = true }
  }, [current])

  // After undo or a change from another window the old choice may point at something else.
  useEffect(() => {
    if (selected >= annotations.length) setSelected(-1)
    if (renaming >= annotations.length) setRenaming(-1)
  }, [annotations.length, selected, renaming])

  useEffect(() => {
    if (!messages.length) return
    const timer = setTimeout(() => setMessages([]), 6000)
    return () => clearTimeout(timer)
  }, [messages])

  const add = async (files: File[]) => {
    const refused: string[] = []
    const before = new Set(pictures?.map(({ id }) => id))
    // One by one: each file has its own size limit, and one bad file does not stop the rest.
    for (const [i, one] of files.entries()) {
      setAdding([i + 1, files.length])
      try {
        await store.add(one)
      } catch (error) {
        refused.push(t.refused[error instanceof RefusedFile ? error.reason : "failed"](one.name))
      }
    }
    setAdding(undefined)
    setMessages(refused)
    const added = (await refresh())?.find(({ id }) => !before.has(id))
    if (added) setCurrent(added.id)
  }

  const useSamples = async () => {
    setAdding([1, 1])
    await addSamples().catch(() => setMessages([t.loadFailed]))
    setAdding(undefined)
    await refresh()
  }

  const remove = async ({ id }: Picture) => {
    setRemoving(undefined)
    try {
      await store.remove(id)
      forget(id)
    } catch {
      setMessages([t.loadFailed])
    }
    await refresh()
  }

  const removeShape = (index: number) => {
    change(annotations.toSpliced(index, 1))
    setSelected(-1)
    setRenaming(-1)
  }

  const save = (kind: "json" | "coco") => {
    setExporting(false)
    if (!picture || !size) return
    const base = picture.name.replace(/\.\w+$/, "")
    downloadJson(`${base}.${kind}.json`, kind === "coco"
      ? toCoco(picture.name, size, annotations)
      : { image: picture.name, ...size, annotations })
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || removing) return
      const key = event.key.toLowerCase()
      if ((event.ctrlKey || event.metaKey) && (key === "z" || key === "y")) {
        event.preventDefault()
        return key === "y" || event.shiftKey ? redo?.() : undo?.()
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const chosen = TOOLS.find(([, shortcut]) => shortcut.toLowerCase() === key)
      if (chosen) setTool(chosen[0])
      if ((key === "delete" || key === "backspace") && selected >= 0 && !polygonPoints) removeShape(selected)
      if (key === "+" || key === "=") canvas.current?.zoom(1.25)
      if (key === "-") canvas.current?.zoom(0.8)
      if (key === "0") canvas.current?.fit()
    }
    addEventListener("keydown", onKey)
    return () => removeEventListener("keydown", onKey)
  })

  const button = (icon: IconName, label: string, onClick?: () => void) => (
    <button className="tool" title={label} aria-label={label} disabled={!onClick} onClick={onClick}><Icon name={icon} /></button>
  )

  const isFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files")

  return (
    <div className="app"
      onDragOver={(event) => { if (isFiles(event)) { event.preventDefault(); setDropping(true) } }}
      onDragLeave={(event) => event.currentTarget.contains(event.relatedTarget as Node) || setDropping(false)}
      onDrop={(event) => { event.preventDefault(); setDropping(false); void add([...event.dataTransfer.files]) }}>

      <header>
        {HOME && <a className="tool" href={lang === "en" ? HOME : HOME + lang} title={t.back} aria-label={t.back}><Icon name="back" /></a>}
        <h1>{t.title}</h1>
        {picture && <span className="file">{picture.name}</span>}
        {picture && (
          <span className={`status ${status}`} role="status">
            {status === "loading" ? "" : t[status]}
            {status === "failed" && <button className="link" onClick={retry}>{t.retry}</button>}
          </span>
        )}
        <span className="grow" />
        <nav className="languages" aria-label={t.language}>
          {LANGS.map((one) => <a key={one} href={`?lang=${one}`} aria-current={one === lang || undefined}>{one}</a>)}
        </nav>
        <button className="tool" title={t.theme} aria-label={t.theme} onClick={toggleTheme}><Icon name="sun" /><Icon name="moon" /></button>
        <div className="menu" onBlur={(event) => event.currentTarget.contains(event.relatedTarget) || setExporting(false)}
          onKeyDown={(event) => event.key === "Escape" && setExporting(false)}>
          <button className="button solid" aria-expanded={exporting} disabled={!annotations.length || !size}
            onClick={() => setExporting(!exporting)}><Icon name="download" /><span>{t.export}</span></button>
          {exporting && (
            <div className="options">
              <button onClick={() => save("json")}>JSON</button>
              <button onClick={() => save("coco")}>COCO JSON</button>
            </div>
          )}
        </div>
      </header>

      <aside className="pictures" aria-label={t.pictures}>
        <button className="add" title={t.add} aria-label={t.add} disabled={!!adding} onClick={() => input.current!.click()}>
          <Icon name="plus" />{adding && <small role="status">{t.adding(...adding)}</small>}
        </button>
        <input ref={input} type="file" hidden multiple accept={FILE_TYPES.join()}
          onChange={(event) => { void add([...event.target.files!]); event.target.value = "" }} />
        {pictures?.map((one) => (
          <div key={one.id} className="thumb">
            <button aria-label={one.name} title={one.name} aria-current={one.id === current || undefined} onClick={() => setCurrent(one.id)}>
              <img src={one.thumbnail} alt="" loading="lazy" draggable={false} />
            </button>
            <button className="remove" title={t.remove(one.name)} aria-label={t.remove(one.name)} onClick={() => setRemoving(one)}><Icon name="close" /></button>
          </div>
        ))}
      </aside>

      <main>
        {picture && file && file.id === current && (
          <Canvas key={file.id} ref={canvas} file={file.blob} annotations={annotations} known={known} tool={tool} ready={ready}
            selected={selected} onSelect={setSelected} onTool={setTool} onChange={change} onSize={setSize}
            onPoints={setPolygonPoints} onTooSmall={() => setMessages([t.tooSmall])} />
        )}
        {picture && (
          <>
            <p className="hint">{t.hints[tool]}</p>
            <div className="toolbar" role="toolbar">
              {TOOLS.map(([name, shortcut]) => (
                <button key={name} className="tool" aria-pressed={tool === name} aria-label={t.tools[name]}
                  title={`${t.tools[name]} (${shortcut})`} onClick={() => setTool(name)}><Icon name={name} /></button>
              ))}
              {polygonPoints > 2 && <button className="button solid" onClick={() => canvas.current!.finish()}>{t.finish}</button>}
              <hr />
              {button("undo", t.undo, undo)}
              {button("redo", t.redo, redo)}
              <hr className="wide" />
              <span className="wide">
                {button("minus", t.zoomOut, () => canvas.current?.zoom(0.8))}
                {button("plus", t.zoomIn, () => canvas.current?.zoom(1.25))}
              </span>
              {button("fit", t.fit, () => canvas.current?.fit())}
            </div>
          </>
        )}
        {(broken || (pictures && !pictures.length)) && (
          <div className="empty">
            <Icon name="pictures" />
            <h2>{broken ? t.loadFailed : t.empty}</h2>
            {broken
              ? <button className="button solid" onClick={() => void refresh()}>{t.retry}</button>
              : <>
                <p>{t.emptyText}</p>
                <div className="row">
                  <button className="button solid" disabled={!!adding} onClick={() => input.current!.click()}>{t.add}</button>
                  <button className="button" disabled={!!adding} onClick={() => void useSamples()}>{t.samples}</button>
                </div>
              </>}
          </div>
        )}
      </main>

      <aside className="annotations">
        <div className="row">
          <h2>{t.annotations}</h2>
          <span className="count">{annotations.length}</span>
          <span className="grow" />
          {annotations.length > 1 && <button className="link" onClick={() => { change([]); setSelected(-1) }}>{t.clear}</button>}
        </div>
        {annotations.length === 0 && <div className="none"><b>{t.none}</b><p>{t.noneText}</p></div>}
        <ul>
          {annotations.map((annotation, i) => (
            <li key={i} className={i === selected ? "selected" : undefined}>
              {renaming === i
                ? <NameForm value={annotation.label} known={known.filter((one) => one !== annotation.label)} onCancel={() => setRenaming(-1)}
                  onSave={(label) => { change(annotations.with(i, { ...annotation, label })); setRenaming(-1) }} />
                : <>
                  <button className="pick" aria-pressed={i === selected} onClick={() => { setTool("select"); setSelected(i === selected ? -1 : i) }}>
                    <i style={{ color: colorOf(annotation.label) }}><Icon name={annotation.type} /></i>
                    <span>{annotation.label}</span>
                  </button>
                  {button("pencil", `${t.rename}: ${annotation.label}`, () => setRenaming(i))}
                  {button("trash", t.removeShape(annotation.label), () => removeShape(i))}
                </>}
            </li>
          ))}
        </ul>
        {store.local && <p className="local">{t.local}</p>}
      </aside>

      {dropping && <div className="drop"><Icon name="plus" />{t.add}</div>}
      {messages.length > 0 && (
        <div className="messages" role="alert">
          <div>{messages.map((message) => <p key={message}>{message}</p>)}</div>
          {button("close", t.close, () => setMessages([]))}
        </div>
      )}
      {removing && (
        <Dialog title={t.removeTitle} text={t.removeText(removing.name)} yes={t.removeYes}
          onYes={() => void remove(removing)} onClose={() => setRemoving(undefined)} />
      )}
    </div>
  )
}
