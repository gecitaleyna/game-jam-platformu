import type { Invitation, Selection } from '@/generated/prisma/client'
import { respondAction } from '@/modules/selection/actions'
import { ActionForm, ConfirmButton, Submit } from './form'
import { day, dayTime } from './format'

type Props = { event: { name: string; campStarts: Date; location: string; selectionPublishedAt: Date | null }; selection: Selection | null; invitation: Invitation | null }

/** Adayın gördüğü sonuç. Sonuçlar açıklanmadan hiçbir bilgi gösterilmez. */
export function ResultCard({ event, selection, invitation }: Props) {
  if (!event.selectionPublishedAt || !selection) return null
  const now = new Date()
  const changeable = event.campStarts > now
  const live = invitation?.status === 'PENDING' && invitation.expiresAt > now
  const id = invitation && <input type="hidden" name="invitationId" value={invitation.id} />
  if (invitation && live) {
    return (
      <section className="card stack"><h2>Kabul edildin!</h2>
        <p>Yerini ayırdık. {dayTime(invitation.expiresAt)} tarihine kadar yanıt vermezsen sıradaki adaya geçer.</p>
        <ActionForm action={respondAction}>{id}<div className="row"><Submit name="answer" value="ACCEPT">Katılıyorum</Submit></div></ActionForm>
        <ActionForm action={respondAction}>{id}<input type="hidden" name="answer" value="DECLINE" /><div><ConfirmButton className="btn ghost sm" title="Yerini bırakıyor musun?" text="Yerin hemen sıradaki yedek adaya geçer. Bunu geri alamayabilirsin." confirm="Yerimi bırak">Katılamayacağım</ConfirmButton></div></ActionForm>
      </section>
    )
  }
  if (invitation?.status === 'ACCEPTED') {
    return (
      <section className="card stack"><h2>Katılımın onaylandı</h2><p>Kamp {day(event.campStarts)} tarihinde başlıyor: {event.location}</p>
        {changeable && <ActionForm action={respondAction}>{id}<input type="hidden" name="answer" value="DECLINE" /><div><ConfirmButton className="btn ghost sm" title="Katılımını iptal edelim mi?" text="Yerin hemen sıradaki yedek adaya geçer. Bunu geri alamayabilirsin." confirm="Katılımımı iptal et">Artık katılamıyorum</ConfirmButton></div></ActionForm>}
      </section>
    )
  }
  const [title, text] =
    invitation?.status === 'DECLINED' ? ['Katılmayacağını bildirdin', 'Yerin sıradaki adaya geçti. Bir yanlışlık varsa organizatöre yaz.']
    : invitation ? ['Davetinin süresi doldu', 'Hâlâ katılmak istiyorsan organizatöre yaz. Boş yer varsa davetini yenileyebilir.']
    : selection.outcome === 'RESERVE' ? ['Yedek listedesin', 'Yer açılırsa sıraya göre sana e-postayla davet göndereceğiz.']
    : ['Bu kez yer açamadık', 'Sonraki etkinliğe yeniden başvurabilirsin.']
  return <section className="card stack tight"><h2>{title}</h2><p>{text}</p></section>
}
