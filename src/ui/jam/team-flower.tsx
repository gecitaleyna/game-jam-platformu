const PALETTE = ['#ff6f61', '#ffb020', '#8a7bff', '#ff8fb8', '#35b58a', '#4aa3ff', '#e2607f', '#c99a2e']
const HEX = /^#[0-9a-f]{6}$/i

/** Takımın çiçeği. Renk verilirse yapraklar üyelerin seçtiği renkleri taşır; verilmezse takım numarasından gelir. */
export function TeamFlower({ number, colors = [], size = 64 }: { number: number; colors?: string[]; size?: number }) {
  const own = colors.filter((c) => HEX.test(c))
  const fill = own.length ? own : [PALETTE[(number - 1) % PALETTE.length]!]
  const petals = Math.max(6 + (number % 3), own.length)
  const d = number % 2 ? 'M0 0C-15-14-13-38 0-44 13-38 15-14 0 0' : 'M0 0C-20-18-10-42 0-36 10-42 20-18 0 0'
  return (
    <svg width={size} height={size} viewBox="-50 -50 100 100" aria-hidden="true" style={{ flex: 'none' }}>
      {Array.from({ length: petals }, (_, i) => <path key={i} d={d} fill={fill[i % fill.length]} opacity={!own.length && i % 2 ? 0.78 : 1} stroke="var(--surface)" strokeWidth="1.500" transform={`rotate(${(i * 360) / petals})`} />)}
      <circle r="11" fill="#ffd23f" stroke="var(--surface)" strokeWidth="1.500" />
    </svg>
  )
}

export const TeamMark = ({ team, size = 56 }: { team: { number: number; logoId: string | null; name: string }; size?: number }) =>
  team.logoId ? <img src={`/api/takim-gorseli/${team.logoId}`} alt={`${team.name} logosu`} width={size} height={size} className="teamlogo" /> : <TeamFlower number={team.number} size={size} />
