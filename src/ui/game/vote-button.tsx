import { voteAction } from '@/modules/jury/actions'
import { ActionForm, Submit } from '../form'

export const VoteButton = ({ gameId, mine, voted }: { gameId: string; mine: boolean; voted: boolean }) =>
  mine ? <span className="tag ok">Oyun burada</span> : <ActionForm action={voteAction}><input type="hidden" name="gameId" value={gameId} /><div><Submit className="btn sm">{voted ? 'Oyumu buna taşı' : 'Oy ver'}</Submit></div></ActionForm>
