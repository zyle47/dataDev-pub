import { useEffect, useRef } from "react"
import { t } from "../i18n"

type Props = { title: string; text: string; yes: string; onYes: () => void; onClose: () => void }

export function Dialog({ title, text, yes, onYes, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => dialog.current?.showModal(), [])

  return (
    <dialog ref={dialog} aria-labelledby="dialog-title" onClose={onClose}
      onClick={(event) => event.target === dialog.current && onClose()}>
      <div className="dialog">
        <h2 id="dialog-title">{title}</h2>
        <p>{text}</p>
        <div className="row end">
          <button className="button" onClick={onClose}>{t.cancel}</button>
          <button className="button danger" onClick={onYes}>{yes}</button>
        </div>
      </div>
    </dialog>
  )
}
