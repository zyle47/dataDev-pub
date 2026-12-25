import { useState } from "react"
import { t } from "../i18n"
import { colorOf } from "../labels"
import { Icon } from "./Icon"

type Props = { value?: string; known: string[]; onSave: (label: string) => void; onCancel: () => void }

/** Asks for the name of a shape and offers the names that are already in use. */
export function NameForm({ value = "", known, onSave, onCancel }: Props) {
  const [label, setLabel] = useState(value)
  const save = (name: string) => name.trim() && onSave(name.trim())

  return (
    <form className="name-form"
      onSubmit={(event) => { event.preventDefault(); save(label) }}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === "Escape") onCancel()
      }}>
      <div className="row">
        <input autoFocus aria-label={t.name} placeholder={t.namePlaceholder} maxLength={100} value={label}
          onFocus={(event) => event.target.select()} onChange={(event) => setLabel(event.target.value)} />
        <button className="tool solid" title={t.nameSave} aria-label={t.nameSave} disabled={!label.trim()}><Icon name="check" /></button>
        <button type="button" className="tool" title={t.cancel} aria-label={t.cancel} onClick={onCancel}><Icon name="close" /></button>
      </div>
      {known.length > 0 && (
        <div className="known">
          {known.map((name) => (
            <button key={name} type="button" onClick={() => save(name)}>
              <i style={{ background: colorOf(name) }} />{name}
            </button>
          ))}
        </div>
      )}
    </form>
  )
}
