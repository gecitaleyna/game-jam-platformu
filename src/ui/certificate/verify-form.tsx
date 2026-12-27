import { verifyAction } from '@/modules/certificate/actions'
import { ActionForm, Field, Submit } from '../form'

export const VerifyForm = () => (
  <ActionForm action={verifyAction}><Field name="numara" label="Belge numarası" placeholder="GJ26-ABCDE-12345" autoComplete="off" spellCheck={false} maxLength={60} /><div><Submit>Belgeyi doğrula</Submit></div></ActionForm>
)
