'use strict'
const A = window.AYAR
const c = document.getElementById('oyun'), g = c.getContext('2d')
const keys = {}
let head, trail, lights, stones, got, state, bloom, aim, t
function reset() {
  head = { x: 480, y: 60, a: Math.PI / 2 }; trail = []; got = 0; bloom = 0; t = 0; aim = null; state = 'basla'
  const spots = []
  const place = (r) => { for (;;) { const p = { x: 60 + Math.random() * 840, y: 130 + Math.random() * 360, r }; if (spots.every((s) => Math.hypot(s.x - p.x, s.y - p.y) > s.r + r + 46)) { spots.push(p); return p } } }
  stones = Array.from({ length: 7 }, () => place(18 + Math.random() * 16)); lights = Array.from({ length: 8 }, () => place(11))
}
const text = (s, y, size, color = A.yazi) => { g.fillStyle = color; g.font = `800 ${size}px system-ui, sans-serif`; g.textAlign = 'center'; g.fillText(s, 480, y) }
const start = () => { if (state === 'bitti' || state === 'kazandi') reset(); state = 'oyna' }
addEventListener('keydown', (e) => { keys[e.key] = true; if (/^Arrow| /.test(e.key)) e.preventDefault(); if (state !== 'oyna' && (e.key === ' ' || e.key === 'Enter')) start(); aim = null })
addEventListener('keyup', (e) => { keys[e.key] = false })
const point = (e) => { const b = c.getBoundingClientRect(); return { x: ((e.clientX - b.left) / b.width) * 960, y: ((e.clientY - b.top) / b.height) * 540 } }
c.addEventListener('pointerdown', (e) => { c.focus(); if (state !== 'oyna') start(); aim = point(e) })
c.addEventListener('pointermove', (e) => { if (aim) aim = point(e) })
function update() {
  t++
  if (state === 'kazandi') bloom = Math.min(1, bloom + 0.012)
  if (state !== 'oyna') return
  if (keys.ArrowLeft || keys.a) head.a += 0.062
  if (keys.ArrowRight || keys.d) head.a -= 0.062
  if (aim) { let d = Math.atan2(aim.y - head.y, aim.x - head.x) - head.a; d = Math.atan2(Math.sin(d), Math.cos(d)); head.a += Math.max(-0.062, Math.min(0.062, d)) }
  const v = 1.9 + got * 0.12
  head.x += Math.cos(head.a) * v; head.y += Math.sin(head.a) * v
  trail.push({ x: head.x, y: head.y })
  lights = lights.filter((l) => { const hit = Math.hypot(l.x - head.x, l.y - head.y) < 20; if (hit) got++; return !hit })
  if (!lights.length) state = 'kazandi'
  else if (head.x < 6 || head.x > 954 || head.y < 44 || head.y > 534 || stones.some((s) => Math.hypot(s.x - head.x, s.y - head.y) < s.r + 5) || trail.slice(0, -34).some((p, i) => i % 3 === 0 && Math.hypot(p.x - head.x, p.y - head.y) < 7)) state = 'bitti'
}
function flower(x, y, s) {
  for (let i = 0; i < 9; i++) { g.save(); g.translate(x, y); g.rotate((i * Math.PI * 2) / 9 + t / 500); g.scale(s, s); g.fillStyle = A.yaprak[i % A.yaprak.length]; g.beginPath(); g.ellipse(0, -34, 14, 30, 0, 0, 7); g.fill(); g.restore() }
  g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(x, y, 15 * s, 0, 7); g.fill()
}
function draw() {
  const sky = g.createLinearGradient(0, 0, 0, 540); sky.addColorStop(0, A.ust); sky.addColorStop(1, A.alt); g.fillStyle = sky; g.fillRect(0, 0, 960, 540)
  g.fillStyle = A.cim; g.fillRect(0, 0, 960, 40)
  for (const s of stones) { g.fillStyle = A.tas; g.beginPath(); g.arc(s.x, s.y, s.r, 0, 7); g.fill() }
  for (const [i, l] of lights.entries()) { const r = 9 + Math.sin(t / 14 + i) * 2; g.shadowColor = '#ffe9a0'; g.shadowBlur = 24; g.fillStyle = '#ffe9a0'; g.beginPath(); g.arc(l.x, l.y, r, 0, 7); g.fill(); g.shadowBlur = 0 }
  g.lineCap = g.lineJoin = 'round'
  for (const [w, color] of [[13, A.kok], [5, A.kokIsik]]) { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.moveTo(480, 38); for (const p of trail) g.lineTo(p.x, p.y); g.stroke() }
  g.fillStyle = A.kokIsik; g.beginPath(); g.arc(head.x, head.y, 8, 0, 7); g.fill()
  if (bloom) flower(480, 44 + 60 * bloom, 0.3 + bloom * 1.5)
  g.fillStyle = A.yazi; g.font = '700 20px system-ui, sans-serif'; g.textAlign = 'left'; g.fillText(`Anı ${got} / 8`, 20, 27)
  if (state === 'basla') { text(A.ad, 240, 58); text('Kökü yönlendir, sekiz anıyı topla. Taşlara ve kendi köküne çarpma.', 290, 21); text('Sol ve sağ ok ya da fare. Başlamak için boşluğa bas veya tıkla.', 322, 18) }
  if (state === 'bitti') { text('Kök kurudu', 260, 52); text(`${got} anı buldun. Yeniden denemek için boşluğa bas veya tıkla.`, 304, 20) }
  if (state === 'kazandi') { text('Bahçe hatırladı', 310, 52); text('Bütün anıları gün ışığına çıkardın. Yeniden oynamak için tıkla.', 352, 20) }
}
reset(); (function loop() { update(); draw(); requestAnimationFrame(loop) })()
