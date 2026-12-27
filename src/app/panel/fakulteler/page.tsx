import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { deleteFacultyAction, saveFacultyAction } from '@/modules/faculty/actions'
import { listFaculties } from '@/modules/faculty/service'
import { can } from '@/server/permissions'
import { requirePageUser } from '@/server/session'
import { ActionForm, ConfirmButton, Field, Submit } from '@/ui/form'
import { ListEditor, type Column } from '@/ui/list-editor'

export const metadata: Metadata = { title: 'Fakülteler' }
const COLUMNS: Column[] = [{ key: 'name', label: 'Ad', type: 'text' }, { key: 'active', label: 'Başvuru formunda görünsün', type: 'check' }]
const BLANK = { name: '', active: true }

export default async function Faculties() {
  const me = await requirePageUser()
  if (!can(me.roles, 'user:manage')) notFound()
  const faculties = await listFaculties()
  return (
    <>
      <div className="row between"><h1>Fakülteler</h1><span className="soft num">{faculties.length} fakülte</span></div>
      <p className="soft">Başvuru formundaki fakülte ve bölüm listesi. Değişiklik bütün etkinliklerde geçerli olur.</p>
      <section className="card">
        {faculties.map((f) => {
          const used = f.departments.reduce((n, d) => n + d._count.applications, 0)
          return (
            <details key={f.id}>
              <summary><span className="row between" style={{ display: 'inline-flex', width: 'calc(100% - 24px)' }}><span>{f.name}</span><span className="soft small num">{f.departments.length} bölüm, {used} başvuru</span></span></summary>
              <div className="stack" style={{ paddingBottom: 22 }}>
                <ActionForm action={saveFacultyAction}><input type="hidden" name="facultyId" value={f.id} />
                  <Field name="name" label="Fakültenin adı" defaultValue={f.name} maxLength={100} />
                  <ListEditor key={f.departments.map((d) => d.id + d.name + d.active).join()} ordered={false} itemLabel="Bölüm" addLabel="Bölüm ekle" blank={BLANK} columns={COLUMNS} initial={f.departments.map(({ id, name, active }) => ({ id, name, active }))} />
                  <div><Submit className="btn leaf sm">Kaydet</Submit></div>
                </ActionForm>
                {used === 0 && <ActionForm action={deleteFacultyAction}><input type="hidden" name="facultyId" value={f.id} /><div><ConfirmButton className="btn bad sm" title="Fakülteyi silelim mi?" text={`${f.name} ve ${f.departments.length} bölümü listeden kalkar.`} confirm="Fakülteyi sil">Fakülteyi sil</ConfirmButton></div></ActionForm>}
              </div>
            </details>
          )
        })}
        {!faculties.length && <p className="empty">Henüz fakülte yok. Aday başvurabilsin diye en az bir tane ekle.</p>}
      </section>
      <section className="card stack"><h2>Yeni fakülte</h2>
        <ActionForm key={faculties.length} action={saveFacultyAction}>
          <Field name="name" label="Fakültenin adı" maxLength={100} />
          <ListEditor ordered={false} itemLabel="Bölüm" addLabel="Bölüm ekle" blank={BLANK} columns={COLUMNS} initial={[BLANK]} />
          <div><Submit className="btn leaf">Fakülteyi ekle</Submit></div>
        </ActionForm>
      </section>
    </>
  )
}
