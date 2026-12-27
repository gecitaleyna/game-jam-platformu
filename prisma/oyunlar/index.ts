import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { zipSync, strToU8 } from 'fflate'
import sharp from 'sharp'

/** Demo oyunlar: kaynağı bu klasörde duran, gerçekten oynanan küçük HTML5 oyunlar ve çizilmiş kapaklar. */
export type Kind = 'kok' | 'yanki' | 'damla'
const FLOWER = ['#ff6f61', '#ffb020', '#ff8fb8']
const LOOK = {
  kok: { ust: '#4b2a3a', alt: '#1d1024', cim: '#3f9a4b', tas: '#6d5563', kok: '#8a5a3c', kokIsik: '#f0c08a', yazi: '#fff7e8', yaprak: FLOWER },
  yanki: { zemin: '#0b0d22', duvar: '#6a5cff', dalga: '#8fe3ff', yazi: '#f7f0fc' },
  damla: { ust: '#ffb08a', alt: '#ffe3a6', gunes: '#fff6d2', tepe: '#7cc562', su: '#2f7fd0', kor: '#d6362b', sap: '#2f7d3c', saksi: '#a3483a', yazi: '#34101f', yaprak: FLOWER },
}
const SEA = {
  kok: {}, yanki: { zemin: '#041c2c', duvar: '#1fa3a3', dalga: '#ffe08a' },
  damla: { ust: '#0f4d73', alt: '#0a2a44', gunes: '#bfe9ff', tepe: '#0f6b6b', su: '#ffe9f2', kor: '#ff6f61', sap: '#7fe0c0', saksi: '#e0b070', yazi: '#eafaff', yaprak: ['#ff8fb8', '#ffd0a0', '#c9a6ff'] },
}

export async function gameZip(kind: Kind, name: string, sea = false) {
  const read = async (file: string) => strToU8((await readFile(path.join('prisma/oyunlar', kind, file), 'utf8')).replace('<title>Oyun</title>', `<title>${name}</title>`))
  const look = { ad: name, ...LOOK[kind], ...(sea && SEA[kind]) }
  return zipSync({ 'index.html': await read('index.html'), 'stil.css': await read('stil.css'), 'oyun.js': await read('oyun.js'), 'ayar.js': strToU8(`window.AYAR = ${JSON.stringify(look)}\n`) })
}

const flower = (x: number, y: number, s: number, colors = FLOWER) =>
  `<g transform="translate(${x} ${y}) scale(${s})">${Array.from({ length: 8 }, (_, i) => `<ellipse cy="-40" rx="17" ry="36" fill="${colors[i % colors.length]}" transform="rotate(${i * 45})"/>`).join('')}<circle r="19" fill="#ffd23f"/></g>`
const range = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i))
export type Scene = Kind | 'kum' | 'batik' | 'mercan'
/** v: aynı sahnenin farklı anı; ekran görüntüsü olarak kullanılır. */
const SCENES: Record<Scene, (v: number) => [string, string, string]> = {
  kok: (v) => ['#5a3147', '#1b0e22', `<rect width="1600" height="150" fill="#3f9a4b"/>${flower(800, 130, 1.5 + v * 0.3)}${range(9, (i) => `<path d="M800 150C${800 + (i - 4) * 60} ${330 + v * 30} ${800 + (i - 4) * 190} ${340 + i * 20} ${800 + (i - 4) * (170 + v * 14)} ${640 + ((i * 83) % 190)}" stroke="#8a5a3c" stroke-width="${26 - Math.abs(i - 4) * 3}" fill="none" stroke-linecap="round"/>`).join('')}${range(12, (i) => `<circle cx="${120 + ((i * 397 + v * 90) % 1380)}" cy="${380 + ((i * 211) % 440)}" r="${14 + (i % 3) * 7}" fill="#ffe9a0"/>`).join('')}`],
  yanki: (v) => ['#141a4a', '#070818', `${range(7, (i) => `<circle cx="${620 + v * 160}" cy="470" r="${70 + i * 115}" fill="none" stroke="#8fe3ff" stroke-width="9" opacity="${0.95 - i * 0.12}"/>`).join('')}${range(14, (i) => `<rect x="${(i * 283 + v * 60) % 1500}" y="${(i * 197) % 800}" width="112" height="112" rx="14" fill="#6a5cff" opacity="${0.25 + (i % 4) * 0.16}"/>`).join('')}<circle cx="${620 + v * 160}" cy="470" r="34" fill="#8fe3ff"/><circle cx="1340" cy="210" r="30" fill="#ffd23f"/>`],
  damla: (v) => ['#ff9d83', '#ffe3a6', `<circle cx="1210" cy="250" r="140" fill="#fff6d2"/><path d="M0 720Q420 560 820 700T1600 640V900H0Z" fill="#7cc562"/>${range(13, (i) => { const x = 90 + ((i * 331 + v * 120) % 1440), y = 80 + ((i * 173) % 460); return `<path d="M${x} ${y}c30 40 24 68 0 68s-30-28 0-68" fill="${i % 4 === 3 ? '#d6362b' : '#2f7fd0'}"/>` }).join('')}<path d="M800 700V${480 - v * 40}" stroke="#2f7d3c" stroke-width="20"/>${flower(800, 460 - v * 40, 1.9)}<path d="M680 690h240l-36 170H716Z" fill="#a3483a"/>`],
  kum: (v) => ['#f7b267', '#7a3b69', `<path d="M0 760Q500 620 900 740T1600 690V900H0Z" fill="#c98a4b"/><path d="M600 170H1000L830 450 1000 730H600L770 450Z" fill="#fff3d6" opacity=".9"/><path d="M${660 + v * 20} 240H${940 - v * 20}L812 440H788Z" fill="#e0862a"/><path d="M640 715 800 ${590 - v * 30} 960 715Z" fill="#e0862a"/><path d="M800 440V600" stroke="#e0862a" stroke-width="12"/><rect x="570" y="130" width="460" height="46" rx="20" fill="#5b2a4d"/><rect x="570" y="724" width="460" height="46" rx="20" fill="#5b2a4d"/>${flower(1250, 640, 1.2)}`],
  batik: (v) => ['#127a9a', '#062338', `${range(5, (i) => `<path d="M${130 + i * 290} 820V430a100 100 0 0 1 200 0V820Z" fill="#0b3f5c"/><g>${range(6, (k) => `<rect x="${150 + i * 290 + k * 27}" y="${540 + ((i * 3 + k * 7 + v) % 5) * 16}" width="22" height="${260 - ((i * 3 + k * 7 + v) % 5) * 16}" rx="4" fill="${['#ffb020', '#ff6f61', '#7fe0c0', '#c9a6ff'][(i + k) % 4]}"/>`).join('')}</g>`).join('')}${range(16, (i) => `<circle cx="${(i * 233 + v * 70) % 1600}" cy="${(i * 137) % 520}" r="${8 + (i % 4) * 7}" fill="#bfe9ff" opacity=".45"/>`).join('')}<rect y="806" width="1600" height="94" fill="#041826"/>`],
  mercan: (v) => ['#1f8fb0', '#0a2f4d', `${range(8, (i) => { const x = 110 + i * 200, c = ['#ff6f61', '#ff8fb8', '#ffb020', '#c9a6ff'][i % 4]; return `<g stroke="${c}" stroke-width="34" stroke-linecap="round" fill="none"><path d="M${x} 900V${520 + ((i * 97 + v * 40) % 170)}"/><path d="M${x} 740l-66-${90 + (i % 3) * 20}"/><path d="M${x} 690l70-${100 + (i % 2) * 26}"/></g>` }).join('')}${range(6, (i) => { const x = 180 + ((i * 419 + v * 150) % 1240), y = 130 + ((i * 151) % 300); return `<g fill="#ffe08a"><ellipse cx="${x}" cy="${y}" rx="54" ry="28"/><path d="M${x - 46} ${y}l-44-30v60Z"/></g>` }).join('')}`],
}
export async function picture(scene: Scene, v = 0, sea = false) {
  const [top, bottom, body] = SCENES[scene](v)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="${sea ? '#0f4d73' : top}"/><stop offset="1" stop-color="${sea ? '#062338' : bottom}"/></linearGradient></defs><rect width="1600" height="900" fill="url(#g)"/>${body}</svg>`
  return new Uint8Array(await sharp(Buffer.from(svg)).webp({ quality: 84 }).toBuffer())
}
