import { likeAction } from '@/modules/social/actions'
import { ActionForm, Submit } from '../form'

/** Beğeni bir çiçektir: basınca açar. */
export const LikeButton = ({ postId, on, count, disabled }: { postId: string; on: boolean; count: number; disabled?: boolean }) => (
  <ActionForm action={likeAction} className="like"><input type="hidden" name="postId" value={postId} />{!on && <input type="hidden" name="on" value="1" />}
    <Submit className={`likebtn ${on ? 'on' : ''}`} aria-pressed={on} aria-label={`Beğen, ${count} beğeni`} disabled={disabled || undefined}><svg viewBox="-12 -12 24 24" aria-hidden="true">{[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cy="-6.200" rx="3.400" ry="4.600" transform={`rotate(${a})`} />)}<circle r="2.800" /></svg><span className="num">{count}</span></Submit></ActionForm>
)
