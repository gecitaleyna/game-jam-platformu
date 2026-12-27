/** Bahçe çizimleri. Renkler CSS değişkenlerinden gelir; tema değişince gündüz geceye döner. */

export function Seedling({ title }: { title?: string }) {
  return (
    <svg viewBox="0 0 90 100" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <SeedBody />
    </svg>
  )
}

function SeedBody() {
  return (
    <g>
      <path d="M45 24C44 14 40 8 28 5c1 10 8 15 17 14 0-9 6-15 18-16-1 11-8 17-17 17" fill="#7cc757" />
      <ellipse cx="33" cy="95" rx="11" ry="5" fill="#3b8a40" /><ellipse cx="57" cy="95" rx="11" ry="5" fill="#3b8a40" />
      <path d="M45 20C62 34 80 50 78 70 76 87 62 94 45 94S14 87 12 70C10 50 28 34 45 20Z" fill="#b8622f" />
      <path d="M45 20c-5 22-7 50-6 74M45 20c-14 18-23 38-21 66M45 20c14 18 23 38 21 66" stroke="#e9a765" strokeWidth="3" fill="none" opacity=".55" />
      <ellipse cx="45" cy="68" rx="25" ry="20" fill="#fff0cf" />
      <path d="M45 18C35 24 24 33 20 46c8-1 12-5 14-9 1 6 4 10 11 14 7-4 10-8 11-14 2 4 6 8 14 9C66 33 55 24 45 18Z" fill="#5fae48" />
      <circle cx="35" cy="66" r="5" fill="#1d0b10" /><circle cx="55" cy="66" r="5" fill="#1d0b10" /><circle cx="36.8" cy="64" r="1.7" fill="#fff" /><circle cx="56.8" cy="64" r="1.7" fill="#fff" />
      <path d="M40.500 74q4.500 4.500 9 0" stroke="#7d2626" strokeWidth="2.200" strokeLinecap="round" fill="none" />
      <ellipse cx="28" cy="73" rx="4" ry="2.500" fill="#ff9d86" /><ellipse cx="62" cy="73" rx="4" ry="2.500" fill="#ff9d86" />
    </g>
  )
}

function Flower({ x, y, s, c, core = '#ffd23f', n = 8 }: { x: number; y: number; s: number; c: string; core?: string; n?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0 0q-7 46 3 100" stroke="#3f9a4b" strokeWidth="4" fill="none" /><path d="M-1 60q-30-4-34-26 28-2 34 26" fill="#5fae48" />
      {Array.from({ length: n }, (_, i) => <path key={i} d="M0 0C-13-12-12-34 0-40 12-34 13-12 0 0" fill={c} transform={`rotate(${(i * 360) / n})`} opacity={i % 2 ? 0.86 : 1} />)}
      <circle r="10" fill={core} />
    </g>
  )
}

/** Panel başlığı, giriş ekranı ve bilgi sayfasında kullanılan manzara. */
export function GardenView({ seed = true, night = false }: { seed?: boolean; night?: boolean }) {
  const id = night ? 'g-gece' : 'g-gun'
  const sky = night ? ['#0b0d38', '#4a3592'] : ['var(--sky1)', 'var(--sky2)']
  return (
    <svg viewBox="0 0 1200 520" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={sky[0]} /><stop offset=".8" stopColor={sky[1]} /></linearGradient></defs>
      <rect width="1200" height="520" fill={`url(#${id})`} />
      <g className="orb"><circle cx="905" cy="170" r="150" fill="var(--orb)" opacity=".18" /><circle cx="905" cy="170" r="92" fill="var(--orb)" /></g>
      <path d="M0 370Q220 250 470 330T900 300 1200 340V520H0Z" fill="var(--hill1)" />
      <path d="M0 440Q300 330 640 410T1200 372V520H0Z" fill="var(--hill2)" />
      <Flower x={690} y={372} s={0.72} c="#ff8fb8" /><Flower x={1130} y={330} s={0.95} c="#ff4a3d" n={9} /><Flower x={770} y={392} s={0.55} c="#ffd23f" core="#a3521c" />
      <path d="M0 500Q420 400 820 460T1200 440V520H0Z" fill="var(--hill3)" />
      {seed && <g transform="translate(895 322) scale(1.420)"><SeedBody /></g>}
      <Flower x={1050} y={410} s={0.8} c="#8a7bff" n={11} /><Flower x={815} y={440} s={0.62} c="#fff7ee" /><Flower x={620} y={452} s={0.5} c="#ff9340" n={6} />
    </svg>
  )
}
