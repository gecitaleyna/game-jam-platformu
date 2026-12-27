'use strict'
const A = window.AYAR
const c = document.getElementById('oyun'), g = c.getContext('2d')
const MAPS = [
  ['################', '#S....#........#', '#.###.#.####.#.#', '#...#...#....#.#', '###.#####.####.#', '#...#.....#....#', '#.#...###...##E#', '#.#####...###..#', '################'],
  ['################', '#S#.......#....#', '#.#.#####.#.##.#', '#.#.#...#...#..#', '#...#.#.#####.##', '###.#.#.......##', '#...#.#######..#', '#.###.........E#', '################'],
  ['################', '#S..#....#.....#', '###.#.##.#.###.#', '#...#..#.#...#.#', '#.####.#.###.#.#', '#......#.....#.#', '#.######.#####.#', '#........#E....#', '################'],
]
const S = 60, keys = {}
let level = 0, me, goal, walls, waves, state = 'basla', used = 0, t = 0
function load() {
  walls = []; waves = []
  MAPS[level].forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '#') walls.push({ x: x * S, y: y * S, lit: 0 }); if (ch === 'S') me = { x: x * S + 30, y: y * S + 30 }; if (ch === 'E') goal = { x: x * S + 30, y: y * S + 30 } }))
}
const ping = () => { if (waves.length < 3) { waves.push({ x: me.x, y: me.y, r: 0 }); used++ } }
const go = () => { if (state === 'kazandi') { level = 0; used = 0 } state = 'oyna'; load(); ping(); used = level ? used : 0 }
addEventListener('keydown', (e) => { keys[e.key] = true; if (/^Arrow| /.test(e.key)) e.preventDefault(); if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) state === 'oyna' ? ping() : go() })
addEventListener('keyup', (e) => { keys[e.key] = false })
let aim = null
const point = (e) => { const b = c.getBoundingClientRect(); return { x: ((e.clientX - b.left) / b.width) * 960, y: ((e.clientY - b.top) / b.height) * 540 } }
c.addEventListener('pointerdown', (e) => { c.focus(); if (state !== 'oyna') return go(); ping(); aim = point(e) })
c.addEventListener('pointermove', (e) => { if (aim) aim = point(e) })
addEventListener('pointerup', () => { aim = null })
const free = (x, y) => !walls.some((w) => x > w.x - 13 && x < w.x + S + 13 && y > w.y - 13 && y < w.y + S + 13)
function update() {
  t++
  for (const w of walls) w.lit *= 0.982
  waves = waves.filter((v) => { v.r += 5; for (const w of walls) if (Math.abs(Math.hypot(w.x + 30 - v.x, w.y + 30 - v.y) - v.r) < 30) w.lit = Math.max(w.lit, 1 - v.r / 620); return v.r < 560 })
  if (state !== 'oyna') return
  let dx = (keys.ArrowRight || keys.d ? 1 : 0) - (keys.ArrowLeft || keys.a ? 1 : 0), dy = (keys.ArrowDown || keys.s ? 1 : 0) - (keys.ArrowUp || keys.w ? 1 : 0)
  if (aim && Math.hypot(aim.x - me.x, aim.y - me.y) > 14) { dx = aim.x - me.x; dy = aim.y - me.y }
  const n = Math.hypot(dx, dy) || 1
  if (free(me.x + (dx / n) * 3, me.y)) me.x += (dx / n) * 3
  if (free(me.x, me.y + (dy / n) * 3)) me.y += (dy / n) * 3
  if (Math.hypot(goal.x - me.x, goal.y - me.y) < 24) { if (++level === MAPS.length) { state = 'kazandi'; level = MAPS.length - 1 } else { load(); ping() } }
}
const text = (s, y, size) => { g.fillStyle = A.yazi; g.font = `800 ${size}px system-ui, sans-serif`; g.textAlign = 'center'; g.fillText(s, 480, y) }
function draw() {
  g.fillStyle = A.zemin; g.fillRect(0, 0, 960, 540)
  if (state === 'oyna') {
    for (const w of walls) if (w.lit > 0.02) { g.globalAlpha = w.lit; g.fillStyle = A.duvar; g.fillRect(w.x + 2, w.y + 2, S - 4, S - 4) }
    g.globalAlpha = 1
    for (const v of waves) { g.strokeStyle = A.dalga; g.globalAlpha = Math.max(0, 1 - v.r / 560); g.lineWidth = 3; g.beginPath(); g.arc(v.x, v.y, v.r, 0, 7); g.stroke() }
    g.globalAlpha = 1
    for (const [p, color, r] of [[goal, '#ffd23f', 11 + Math.sin(t / 12) * 3], [me, A.dalga, 11]]) { g.shadowColor = color; g.shadowBlur = 26; g.fillStyle = color; g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.fill(); g.shadowBlur = 0 }
    g.fillStyle = A.yazi; g.font = '700 18px system-ui, sans-serif'; g.textAlign = 'left'; g.fillText(`Bölüm ${level + 1} / 3   Ses ${used}`, 18, 26)
  } else {
    for (let i = 0; i < 6; i++) { g.strokeStyle = A.dalga; g.globalAlpha = 0.32 - i * 0.045; g.lineWidth = 3; g.beginPath(); g.arc(480, 250, ((t * 1.4 + i * 90) % 540) + 10, 0, 7); g.stroke() }
    g.globalAlpha = 1
    if (state === 'basla') { text(A.ad, 240, 58); text('Duvarları göremezsin. Ses çıkar, yankısını izle, ışığa ulaş.', 290, 21); text('Ok tuşlarıyla yürü, boşlukla ses çıkar. Farede basılı tutunca yürürsün.', 322, 18) }
    else { text('Işığa ulaştın', 250, 52); text(`Üç bölümü ${used} sesle geçtin. Yeniden oynamak için tıkla.`, 296, 20) }
  }
}
load(); (function loop() { update(); draw(); requestAnimationFrame(loop) })()
