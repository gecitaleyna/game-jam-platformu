import { changePasswordAction } from '@/modules/auth/actions'
import { ActionForm, Field, Submit } from './form'

export const PasswordForm = () => (
  <ActionForm action={changePasswordAction}>
    <Field name="mevcutParola" label="Mevcut parola" type="password" autoComplete="current-password" />
    <Field name="parola" label="Yeni parola" type="password" autoComplete="new-password" help="En az 12 karakter." />
    <Field name="parolaTekrar" label="Yeni parola (tekrar)" type="password" autoComplete="new-password" />
    <Submit>Parolayı değiştir</Submit>
  </ActionForm>
)
