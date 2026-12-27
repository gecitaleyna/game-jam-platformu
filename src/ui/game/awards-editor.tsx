import { AWARD_LABEL } from '@/modules/jury/defaults'
import { ListEditor, type Row } from '../list-editor'

export const AwardsEditor = ({ initial, criteria, games }: { initial: Row[]; criteria: { id: string; label: string }[]; games: { id: string; title: string }[] }) => (
  <ListEditor itemLabel="Ödül" addLabel="Ödül ekle" initial={initial} blank={{ name: '', kind: 'MANUAL', place: '', criterionId: '', gameId: '' }} columns={[
    { key: 'name', label: 'Adı', type: 'text', span: 5 },
    { key: 'kind', label: 'Kime verilir?', type: 'select', span: 4, options: Object.entries(AWARD_LABEL).map(([value, label]) => ({ value, label })) },
    { key: 'place', label: 'Kaçıncı?', type: 'number', span: 3, showIf: ['kind', 'RANK'] },
    { key: 'criterionId', label: 'Ölçüt', type: 'select', span: 3, showIf: ['kind', 'CRITERION'], options: [{ value: '', label: 'Seç' }, ...criteria.map((c) => ({ value: c.id, label: c.label }))] },
    { key: 'gameId', label: 'Oyun', type: 'select', span: 3, showIf: ['kind', 'MANUAL'], options: [{ value: '', label: 'Henüz seçilmedi' }, ...games.map((g) => ({ value: g.id, label: g.title }))] },
  ]} />
)
