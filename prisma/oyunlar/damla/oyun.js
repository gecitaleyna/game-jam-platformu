'use strict'
const A = window.AYAR
const c = document.getElementById('oyun'), g = c.getContext('2d')
const keys = {}
let x, drops, water, grow, t, state = 'basla', splash
const reset = () => { x = 480; drops = []; water = 0.6; grow = 0; t = 0; splash = [] }
const go = () => { reset(); state = 'oyna' }
addEventListener('keydown', (e) => { keys[e.key] = true; if (/^Arrow| /.test(e.key)) e.preventDefault(); if (state !== 'oyna' && (e.key === ' ' || e.key === 'Enter')) go() })
addEventListener('keyup', (e) => { keys[e.key] = false })
const px = (e) => { const b = c.getBoundingClientRect(); return ((e.clientX - b.left) / b.width) * 960 }
c.addEventListener('pointerdown', (e) => { c.focus(); if (state !== 'oyna') go() })
c.addEventListener('pointermove', (e) => { if (state === 'oyna') x = px(e) })
function update() {
  t++
  splash = splash.filter((s) => (s.r += 1.6) < 34)
  if (state !== 'oyna') return
  x += ((keys.ArrowRight || keys.d ? 1 : 0) - (keys.ArrowLeft || keys.a ? 1 : 0)) * 9
  x = Math.max(50, Math.min(910, x))
  const hard = Math.min(1, t / 2600)
  if (t % Math.round(34 - hard * 14) === 0) drops.push({ x: 40 + Math.random() * 880, y: -20, v: 3 + Math.random() * 1.6 + hard * 2.6, bad: Math.random() < 0.22 + hard * 0.16 })
  drops = drops.filter((d) => {
    d.y += d.v
    if (d.y > 440 && d.y < 474 && Math.abs(d.x - x) < 52) { splash.push({ x: d.x, y: 446, r: 4, bad: d.bad }); water = Math.min(1, water + (d.bad ? -0.2 : 0.11)); return false }
    return d.y < 540
  })
  water -= 0.0011 + hard * 0.0009
  if (water > 0.35) grow += 0.00055
  if (water <= 0) state = 'bitti'
  if (grow >= 1) state = 'kazandi'
}
const text = (s, y, size) => { g.fillStyle = A.yazi; g.font = `800 ${size}px system-ui, sans-serif`; g.textAlign = 'center'; g.fillText(s, 480, y) }
function drop(d) { g.fillStyle = d.bad ? A.kor : A.su; g.beginPath(); g.moveTo(d.x, d.y - 17); g.bezierCurveTo(d.x + 14, d.y, d.x + 11, d.y + 13, d.x, d.y + 13); g.bezierCurveTo(d.x - 11, d.y + 13, d.x - 14, d.y, d.x, d.y - 17); g.fill() }
function draw() {
  const sky = g.createLinearGradient(0, 0, 0, 540); sky.addColorStop(0, A.ust); sky.addColorStop(1, A.alt); g.fillStyle = sky; g.fillRect(0, 0, 960, 540)
  g.fillStyle = A.gunes; g.beginPath(); g.arc(760, 130, 70, 0, 7); g.fill()
  g.fillStyle = A.tepe; g.beginPath(); g.moveTo(0, 460); g.quadraticCurveTo(240, 390, 480, 450); g.quadraticCurveTo(740, 500, 960, 430); g.lineTo(960, 540); g.lineTo(0, 540); g.fill()
  for (const d of drops) drop(d)
  for (const s of splash) { g.strokeStyle = s.bad ? A.kor : A.su; g.globalAlpha = 1 - s.r / 34; g.lineWidth = 3; g.beginPath(); g.arc(s.x, s.y, s.r, 0, 7); g.stroke(); g.globalAlpha = 1 }
  const h = 20 + grow * 120, sway = Math.sin(t / 30) * 6 * (0.3 + grow)
  g.strokeStyle = A.sap; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, 450); g.quadraticCurveTo(x, 450 - h / 2, x + sway, 450 - h); g.stroke()
  const n = 7, s = 0.35 + grow * 0.9
  for (let i = 0; i < n; i++) { g.save(); g.translate(x + sway, 450 - h); g.rotate((i * Math.PI * 2) / n); g.scale(s, s); g.fillStyle = A.yaprak[i % A.yaprak.length]; g.beginPath(); g.ellipse(0, -22, 10, 20, 0, 0, 7); g.fill(); g.restore() }
  g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(x + sway, 450 - h, 10 * s, 0, 7); g.fill()
  g.fillStyle = A.saksi; g.beginPath(); g.moveTo(x - 50, 446); g.lineTo(x + 50, 446); g.lineTo(x + 36, 510); g.lineTo(x - 36, 510); g.fill()
  if (state === 'oyna') { for (const [y, v, color, name] of [[18, water, A.su, 'Su'], [44, grow, A.sap, 'Büyüme']]) { g.fillStyle = '#0004'; g.fillRect(100, y, 220, 16); g.fillStyle = color; g.fillRect(100, y, 220 * Math.max(0, v), 16); g.fillStyle = A.yazi; g.font = '700 16px system-ui, sans-serif'; g.textAlign = 'left'; g.fillText(name, 18, y + 14) } }
  if (state === 'basla') { text(A.ad, 210, 58); text('Damlaları yakala, közlerden kaç, çiçeği büyüt.', 260, 21); text('Fareyle ya da sol ve sağ okla oyna. Başlamak için tıkla.', 292, 18) }
  if (state === 'bitti') { text('Saksı kurudu', 220, 52); text('Yeniden denemek için boşluğa bas veya tıkla.', 264, 20) }
  if (state === 'kazandi') { text('Çiçek açtı', 220, 52); text('Son damla boşa gitmedi. Yeniden oynamak için tıkla.', 264, 20) }
}
reset(); (function loop() { update(); draw(); requestAnimationFrame(loop) })()
