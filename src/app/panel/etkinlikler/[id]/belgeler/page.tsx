import type { Metadata } from 'next'
import { grantAction, issueAllAction, resetCertificateTemplateAction, revokeAction, saveCertificateTemplateAction, saveSignersAction } from '@/modules/certificate/actions'
import { getCertificateBoard } from '@/modules/certificate/certificates'
import { KIND_LABEL, KINDS, RULES, VARS } from '@/modules/certificate/defaults'
import { requirePageUser } from '@/server/session'
import { ActionForm, Check, ConfirmButton, Field, Submit } from '@/ui/form'
import { dayTime, dayYear } from '@/ui/format'
import { ListEditor } from '@/ui/list-editor'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'Belgeler' }

export default async function EventCertificates({ params }: Params) {
  const e = await loadEvent((await params).id)
  const { templates, edits, signers, issued, waiting } = (await getCertificateBoard(await requirePageUser(), e.id))!
  const open = e.status !== 'ARCHIVED'
  const over = e.jamEnds <= new Date()
  const valid = issued.filter((c) => !c.revokedAt)
  const ready = waiting.filter((w) => w.ok && !w.revoked)
  return (
    <>
      <section className="card stack">
        <div className="row between"><h2>Belge durumu</h2>{open && over && ready.length > 0 && <ActionForm action={issueAllAction}><input type="hidden" name="eventId" value={e.id} /><Submit>{ready.length} belgeyi şimdi ver</Submit></ActionForm>}</div>
        <dl className="facts"><div><dt>Verilen</dt><dd className="num">{valid.length}</dd></div><div><dt>Hak eden, bekleyen</dt><dd className="num">{ready.length}</dd></div><div><dt>Koşulu sağlamayan</dt><dd className="num">{waiting.filter((w) => !w.ok).length}</dd></div><div><dt>İptal edilen</dt><dd className="num">{issued.length - valid.length}</dd></div></dl>
        <p className="soft">{!open ? 'Etkinlik arşivde. Belge iptal edebilir ya da tek kişiye yeniden verebilirsin.' : e.certificatesAuto ? `Koşulu sağlayanlara ${dayTime(e.resultsAt)} tarihinden sonra kendiliğinden verilir.` : 'Otomatik dağıtım kapalı; belgeleri buradan sen verirsin.'}</p>
      </section>

      {waiting.length > 0 && <section className="card stack"><h2>Belgesi olmayanlar</h2>
        <div className="scroll"><table><thead><tr><th>Kişi</th><th>Belge</th><th>Durum</th>{over && <th><span className="sr">İşlem</span></th>}</tr></thead><tbody>
          {waiting.map((w) => (
            <tr key={`${w.kind}${w.awardId}${w.user.id}`}><td><b>{w.user.name}</b></td><td>{w.awardName ?? KIND_LABEL[w.kind]}</td><td>{w.revoked ? 'Önceki belgesi iptal edildi.' : w.ok ? 'Hak etti.' : w.why}</td>
              {over && <td><details className="act"><summary>Belge ver</summary><ActionForm action={grantAction}><input type="hidden" name="eventId" value={e.id} /><input type="hidden" name="userId" value={w.user.id} /><input type="hidden" name="kind" value={w.kind} /><input type="hidden" name="awardId" value={w.awardId ?? ''} />
                {!w.ok && <Field name="reason" label="Koşula rağmen verme gerekçesi" maxLength={300} />}<div><Submit className="btn sm">Ver</Submit></div></ActionForm></details></td>}
            </tr>
          ))}
        </tbody></table></div>
      </section>}

      {issued.length > 0 && <section className="card stack"><h2>Verilen belgeler</h2>
        <div className="scroll"><table><thead><tr><th>Kişi</th><th>Belge</th><th>Numara</th><th>Verilme</th><th><span className="sr">İşlem</span></th></tr></thead><tbody>
          {issued.map((c) => (
            <tr key={c.id}><td><b>{c.personName}</b></td><td>{c.title}{c.revokedAt && <><br /><span className="tag bad">İptal</span> <span className="small">{c.revokeReason} ({c.revokedBy?.name}, {dayYear(c.revokedAt)})</span></>}</td><td className="num"><a href={`/belge/${c.number}`}>{c.number}</a></td><td className="nowrap">{dayYear(c.issuedAt)}<br /><span className="soft small">{c.issuedBy?.name ?? 'Otomatik'}</span></td>
              <td><a className="nowrap" href={`/api/belge/${c.id}`}>PDF indir</a>{!c.revokedAt && <details className="act"><summary>İptal et</summary><ActionForm action={revokeAction}><input type="hidden" name="certificateId" value={c.id} /><Field name="reason" label="İptal gerekçesi" maxLength={300} /><div><ConfirmButton className="btn bad sm" title="Belgeyi iptal edelim mi?" text="Doğrulama sayfası bu numarayı geçersiz gösterir ve sahibine gerekçe bildirilir. İptal geri alınamaz; gerekirse yeni belge verirsin." confirm="Belgeyi iptal et">İptal et</ConfirmButton></div></ActionForm></details>}</td></tr>
          ))}
        </tbody></table></div>
      </section>}

      <div className="sidecol">
        <section className="card stack tight"><h2>Şablonlar ve koşullar</h2><p className="soft">Değişiklik yalnızca bundan sonra verilecek belgeleri etkiler.</p>
          {KINDS.map((k) => {
            const t = templates[k]
            const edit = edits.find((x) => x.kind === k)
            return (
              <details key={k}><summary>{KIND_LABEL[k]} belgesi {!t.enabled ? <span className="tag warn">Kapalı</span> : edit && <span className="tag ok">Değiştirildi</span>}</summary>
                <div className="stack" style={{ paddingBottom: 20 }}>
                  <ActionForm key={edit?.updatedAt.toISOString() ?? 'asil'} action={saveCertificateTemplateAction}><input type="hidden" name="eventId" value={e.id} /><input type="hidden" name="kind" value={k} />
                    <Field name="title" label="Başlık" maxLength={60} defaultValue={t.title} />
                    <Field name="body" label="Metin" rows={4} defaultValue={t.body} help={`Kullanabileceğin alanlar: ${Object.keys(VARS[k]).map((v) => `{${v}}`).join(' ')}`} />
                    <div><Check name="enabled" label="Bu belge verilsin" defaultChecked={t.enabled} />{RULES[k].map((r) => <Check key={r.key} name={r.key} label={r.label} defaultChecked={t[r.key]} />)}</div>
                    <div className="row">{open && <Submit>Kaydet</Submit>}<a className="btn ghost" href={`/api/belge-ornek/${e.id}/${k}`} target="_blank" rel="noreferrer">Kayıtlı hâlini PDF aç</a></div>
                  </ActionForm>
                  {edit && open && <ActionForm action={resetCertificateTemplateAction}><input type="hidden" name="eventId" value={e.id} /><input type="hidden" name="kind" value={k} /><ConfirmButton className="btn ghost sm" title="Varsayılana dönelim mi?" text="Yazdığın başlık, metin ve koşullar silinir." confirm="Varsayılana dön">Varsayılana dön</ConfirmButton></ActionForm>}
                </div>
              </details>
            )
          })}
        </section>
        <section className="card stack"><h2>İmza ve dağıtım</h2>
          <ActionForm action={saveSignersAction}><input type="hidden" name="eventId" value={e.id} />
            <ListEditor key={signers.map((s) => s.name + s.title).join('|')} itemLabel="İmza" addLabel="İmza ekle" blank={{ name: '', title: '' }} initial={signers.map(({ name, title }) => ({ name, title }))} columns={[{ key: 'name', label: 'Ad soyad', type: 'text' }, { key: 'title', label: 'Görevi', type: 'text' }]} />
            <Check name="certificatesAuto" label="Sonuç tarihinde kendiliğinden ver" defaultChecked={e.certificatesAuto} />
            {open && <div><Submit>Kaydet</Submit></div>}
          </ActionForm>
          <p className="soft small">En fazla üç imza. Belgenin rengi ve logosu Görünüm sekmesinden gelir.</p>
        </section>
      </div>
    </>
  )
}
