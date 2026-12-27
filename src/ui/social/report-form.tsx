'use client'

import { useRef } from 'react'
import { reportAction } from '@/modules/social/actions'
import { REPORT_LABEL } from '@/modules/social/schema'
import { ActionForm, Field, Submit } from '../form'

export function ReportForm({ postId, commentId, small }: { postId: string; commentId?: string; small?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button type="button" className={small ? 'linklike small' : 'btn ghost sm'} onClick={() => dialog.current?.showModal()}>Bildir</button>
      <dialog ref={dialog} aria-label="İçeriği bildir">
        <ActionForm action={reportAction} hideOnSuccess>
          <h2>{commentId ? 'Yorumu' : 'Paylaşımı'} bildir</h2>
          <input type="hidden" name="postId" value={postId} /><input type="hidden" name="commentId" value={commentId ?? ''} />
          <Field name="reason" label="Neden" options={Object.entries(REPORT_LABEL).filter(([k]) => !commentId || k !== 'PRIVACY').map(([value, label]) => ({ value, label }))} />
          <Field name="note" label="Açıklama" optional rows={3} />
          <p className="soft small">Kimin bildirdiğini yalnızca organizatör görür.</p>
          <div><Submit>Bildir</Submit></div>
        </ActionForm>
        <div style={{ marginTop: 12 }}><button type="button" className="btn ghost sm" onClick={() => dialog.current?.close()}>Kapat</button></div>
      </dialog>
    </>
  )
}
