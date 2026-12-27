import * as T from 'three'
import { flowerOf } from './flower'

/**
 * Tanıtım sayfasının 3D yolculuğu. Kaydırma konumu S (0-7) tek doğruluk kaynağıdır:
 * kamera (K), renkler (P) ve bütün nesneler S'den hesaplanır; bu yüzden geri kaydırınca sahne geri sarar.
 * Kümeler: A gökyüzü (0-1), B toprak altı (1-2), Cc kamp-takım-gece (2-5), D final ve kavanozlar (5-7).
 *
 * Hız: bitki örtüsü dilimlere bölünür; görünmeyen, sisin ardında kalan ve henüz filizlenmemiş dilim çizilmez,
 * uzaktaki dilim sade geometri kullanır. Kurulum parça parça yapılır ki sayfa donmasın.
 */
export async function mountGarden({ canvas, secs, jars, flower: first, paused, signal, onPollen, onChapter, onInside }) {
  let flower = first,
    calm = paused,
    dirty = true
  const font = getComputedStyle(document.body),
    display = font.getPropertyValue('--font-display').split(',')[0],
    body = font.getPropertyValue('--font-body').split(',')[0]
  /** Tarayıcıya nefes aldırır; sayfadan çıkıldıysa kurulumu bırakır. */
  const rest = () => new Promise((ok) => setTimeout(ok)).then(() => signal.throwIfAborted())
  /* ---------- 3D ---------- */
  const C = (h) => new T.Color(h),
    { sin, cos, PI, abs, min, max, floor, random: R } = Math
  const cl = (x, a = 0, b = 1) => min(b, max(a, x)),
    ss = (a, b, x) => {
      x = cl((x - a) / (b - a))
      return x * x * (3 - 2 * x)
    },
    mix = (a, b, t) => a + (b - a) * t
  const small = innerWidth < 820,
    ren = new T.WebGLRenderer({ canvas: canvas, antialias: false })
  ren.shadowMap.enabled = true
  ren.shadowMap.type = T.PCFShadowMap
  ren.autoClear = false
  const sc = new T.Scene(),
    cam = new T.PerspectiveCamera(45, 1, 0.1, 1500)
  sc.fog = new T.Fog(0xffffff, 10, 80)
  const hemi = new T.HemisphereLight(0xffffff, 0xc98f7a, 2),
    sun = new T.DirectionalLight(0xffffff, 2.5)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, far: 60 })
  sun.shadow.bias = -0.002
  sc.add(hemi, sun, sun.target)
  const uT = { value: 0 },
    set = () => {
      const g = new T.Group()
      sc.add(g)
      return g
    },
    A = set(),
    B = set(),
    Cc = set(),
    D = set()
  // Tek nokta ışık bölümler arasında paylaşılır: ışık sayısı değişmediği için gölgelendiriciler yolculukta yeniden derlenmez.
  const lamp = new T.PointLight('#ffc27a', 0, 20, 1.6)
  sc.add(lamp)
  const targets = []
  signal.addEventListener('abort', () => {
    sc.traverse((o) => {
      o.geometry?.dispose()
      if (o.isInstancedMesh) o.dispose()
      for (const m of [o.material].flat()) {
        m?.map?.dispose()
        m?.dispose?.()
      }
    })
    for (const x of targets) x.dispose()
    ren.dispose()
  })
  /* geometri yardımcıları */
  const g0 = (geo, col, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone()
    if (!g.attributes.color || col) {
      const c = C(col || '#fff'),
        a = new Float32Array(g.attributes.position.count * 3)
      for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i)
      g.setAttribute('color', new T.BufferAttribute(a, 3))
    }
    g.applyMatrix4(
      new T.Matrix4().compose(new T.Vector3(...p), new T.Quaternion().setFromEuler(new T.Euler(...r)), new T.Vector3(...s)),
    )
    return g
  }
  const mg = (l, flat) => {
    const o = new T.BufferGeometry()
    for (const k of ['position', 'normal', 'color']) {
      const n = l.reduce((s, g) => s + g.attributes[k].array.length, 0),
        a = new Float32Array(n)
      let i = 0
      for (const g of l) {
        a.set(g.attributes[k].array, i)
        i += g.attributes[k].array.length
      }
      o.setAttribute(k, new T.BufferAttribute(a, 3))
    }
    if (flat) o.computeVertexNormals()
    return o
  }
  const vm = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  const me = (l, flat, par, p) => {
    const m = new T.Mesh(mg(l, flat), vm)
    m.castShadow = true
    if (p) m.position.set(...p)
    par && par.add(m)
    return m
  }
  const sph = (r, a = 16, b = 12) => new T.SphereGeometry(r, a, b),
    box = (x, y, z) => new T.BoxGeometry(x, y, z),
    cyl = (a, b, h, s = 12) => new T.CylinderGeometry(a, b, h, s)
  /* yaprak: 0 yuvarlak, 1 sivri, 2 kalp */
  const petal = (k, len, wid, cup, c1, c2, sx = 6, sy = 8, o = {}) => {
    const g = new T.PlaneGeometry(1, 1, sx, sy),
      p = g.attributes.position,
      co = [],
      a = C(c1),
      b = C(c2 || c1),
      hi = a.clone().lerp(C('#fff'), 0.28),
      ruf = o.ruf || 0,
      curl = o.curl || 0,
      ph = (o.ph || 0) * 2
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) * 2,
        v = p.getY(i) + 0.5,
        w = wid * (k == 1 ? sin(PI * v ** 0.6) * (1.05 - v * 0.45) : sin(PI * min(v ** 0.8 * 0.93 + 0.03, 1)) ** 0.7)
      let z = v * len
      if (k == 2 && v > 0.6) z -= (len * 0.2 * (1 - abs(u)) * (v - 0.6)) / 0.4
      if (ruf && v > 0.7) z += (ruf * 0.05 * len * sin(u * 8 + ph) * (v - 0.7)) / 0.3
      p.setXYZ(
        i,
        u * w,
        len * (cup * v * v - curl * v ** 4) +
          u * u * w * 0.38 -
          Math.exp(-u * u * 18) * len * 0.035 * sin(PI * v) +
          ruf * sin(u * 6 + ph * 3) * v * v * len * 0.05,
        z,
      )
      const c = b
        .clone()
        .lerp(a, ss(0.02, 0.5, v))
        .lerp(hi, ss(0.62, 1, v) * (0.35 + 0.65 * abs(u)))
      c.multiplyScalar(0.72 + 0.28 * ss(0, 0.35, v))
      co.push(c.r, c.g, c.b)
    }
    g.setAttribute('color', new T.Float32BufferAttribute(co, 3))
    g.computeVertexNormals()
    return g
  }
  /* ucuz ışık: arkadan geçen güneş + kenar parlaması + damar */
  const FR = (s, tr, rim, vein) => {
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n' +
          (vein
            ? '{float x_=(vUv.x-.5)*2.;float e_=smoothstep(.72,1.,abs(sin(x_*(10.+3.*vUv.y))))*.2*smoothstep(.05,.35,vUv.y)*(1.-.6*vUv.y);e_+=exp(-x_*x_*300.)*.16;diffuseColor.rgb*=1.-e_;}'
            : ''),
      )
      .replace(
        '#include <opaque_fragment>',
        `{vec3 V_=normalize(vViewPosition);
#if NUM_DIR_LIGHTS>0
float b_=pow(max(dot(-V_,directionalLights[0].direction)*.5+.5,0.),3.);outgoingLight+=diffuseColor.rgb*diffuseColor.rgb*directionalLights[0].color*b_*${tr.toFixed(2)};
#endif
#if NUM_HEMI_LIGHTS>0
float r_=pow(1.-abs(dot(V_,normalize(normal))),3.);outgoingLight+=mix(diffuseColor.rgb,vec3(1.,.9,.7),.45)*hemisphereLights[0].skyColor*r_*${rim.toFixed(2)};
#endif
}
#include <opaque_fragment>`,
      )
  }
  const fx = (m, tr, rim, vein) => {
    if (vein) m.defines = { ...m.defines, USE_UV: '' }
    m.customProgramCacheKey = () => 'f' + tr + rim + vein
    m.onBeforeCompile = (s) => FR(s, tr, rim, vein)
    return m
  }
  const petM = fx(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), 0.32, 0.12, 1),
    skin = fx(new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.52 }), 0.02, 0.3, 0),
    gloss = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.12 })
  const ms = (g, m, par, p) => {
    const o = new T.Mesh(g, m)
    o.castShadow = true
    if (p) o.position.set(...p)
    par && par.add(o)
    return o
  }
  /* büyüyen çimen/çiçek gölgelendiricisi */
  const GR = `uniform float uT,uM,uR,uO;uniform vec3 uH;float gr(vec3 w){if(uM<.5)return 1.;if(uM<1.5)return smoothstep(uH.z+uO-19.,uH.z+uO-6.,w.z+sin(w.x*1.7)*1.6);return 1.-smoothstep(uR-6.,uR,length(w.xz));}\n`
  const grow = (u, ter) => {
    const m = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
    m.customProgramCacheKey = () => 'g' + ter
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u, { uT })
      FR(s, ter ? 0 : 0.2, ter ? 0.04 : 0.1, 0)
      s.vertexShader =
        GR +
        (ter ? '' : 'attribute float k;\n') +
        (ter
          ? s.vertexShader.replace(
              '#include <color_vertex>',
              '#include <color_vertex>\nvColor.rgb=mix(vec3(.20,.085,.05),vColor.rgb,gr((modelMatrix*vec4(position,1.)).xyz));',
            )
          : s.vertexShader.replace(
              '#include <begin_vertex>',
              `#include <begin_vertex>
vec3 w=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;float g=gr(w);
#ifdef USE_INSTANCING_COLOR
if(k<.5)vColor.rgb=color.rgb;
#endif
float wv=sin(w.x*.21+w.z*.16+uT*1.1)*.6+sin(w.x*.07-w.z*.31+uT*.7)*.4,gu=smoothstep(.25,1.,wv);
vColor.rgb*=1.+gu*vec3(.34,.30,.06);
transformed*=g*(1.+.4*sin(g*3.1416));transformed.x+=(sin(uT*1.7+w.x*.5+w.z*.4)*.13+gu*.16)*position.y*g;
vec2 dd=w.xz-uH.xz;float pd=(1.-smoothstep(.5,1.7,length(dd)))*(1.-smoothstep(1.,2.5,uH.y));
transformed+=transpose(mat3(instanceMatrix))*vec3(dd.x,-.35,dd.y)*pd*.55*position.y;`,
            ))
    }
    return m
  }
  const inst = (par, geo, mat, ms, cols) => {
    const m = new T.InstancedMesh(geo, mat, ms.length)
    ms.forEach((x, i) => {
      m.setMatrixAt(i, x)
      cols && m.setColorAt(i, cols[i])
    })
    m.frustumCulled = false
    par.add(m)
    return m
  }
  const M4 = (x, y, z, s = 1, ry = 0, rx = 0) =>
    new T.Matrix4().compose(
      new T.Vector3(x, y, z),
      new T.Quaternion().setFromEuler(new T.Euler(rx, ry, 0)),
      new T.Vector3(s, s, s),
    )
  const blade = [0, 1].map((far) => {
    const P = [],
      N = [],
      K = [],
      lo = C('#2a7a3a'),
      md = C('#4da53e'),
      hi = C('#b6de63')
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26 + 0.3,
        h = 0.5 + (0.32 * ((i * 7) % 5)) / 4,
        l = 0.16 + 0.1 * (i % 3),
        w = 0.036,
        cx = cos(a),
        cz = sin(a),
        bx = cx * 0.09,
        bz = cz * 0.09
      const q = (t, e) => [
          bx + cx * l * t * t * 1.7 - cz * w * e * (1 - t * 0.6),
          h * t * (1 - 0.12 * t),
          bz + cz * l * t * t * 1.7 + cx * w * e * (1 - t * 0.6),
        ],
        A = [q(0, -1), q(0, 1), q(0.5, -1), q(0.5, 1), q(1, 0)],
        c = [lo, lo, md, md, hi]
      for (const j of far ? [0, 1, 4] : [0, 1, 2, 1, 3, 2, 2, 3, 4]) {
        P.push(...A[j])
        N.push(cx * 0.25, 0.95, cz * 0.25)
        K.push(c[j].r, c[j].g, c[j].b)
      }
    }
    const g = new T.BufferGeometry()
    ;[
      ['position', P],
      ['normal', N],
      ['color', K],
    ].forEach(([n, a]) => g.setAttribute(n, new T.Float32BufferAttribute(a, 3)))
    return g
  })
  const stemG = mg([
    g0(cyl(0.016, 0.026, 0.9, 5), '#4a9a45', [0, 0.45, 0]),
    g0(petal(1, 0.46, 0.08, 0.5, '#6fbf55', '#2f7d3c', 2, 3), 0, [0, 0.2, 0]),
    g0(petal(1, 0.36, 0.07, 0.6, '#6fbf55', '#2f7d3c', 2, 3), 0, [0, 0.38, 0], [0, 2.7, 0]),
  ])
  const stemL = mg([g0(new T.CylinderGeometry(0.016, 0.03, 0.9, 3, 1, true), '#4a9a45', [0, 0.45, 0])])
  const dome = (c, d, r = 0.1) =>
    mg(
      [
        g0(new T.IcosahedronGeometry(r, 1), c, [0, 0.93, 0], [0, 0, 0], [1, 0.55, 1]),
        ...[...Array(7)].map((_, i) =>
          g0(new T.TetrahedronGeometry(r * 0.3), d, [sin(i * 0.9) * r * 0.8, 0.955, cos(i * 0.9) * r * 0.8]),
        ),
      ],
      1,
    )
  const ring = (far, n, k, l, w, c, rx = 0, o = {}, t = '#ffc2d4') =>
    [...Array(n)].map((_, i) =>
      g0(
        petal(k, l * (1 + 0.1 * sin(i * 5)), w, c, '#ffffff', t, far ? 1 : 2, far ? 2 : 4, { ...o, ph: i }),
        0,
        [0, 0.9, 0],
        [rx + 0.08 * sin(i * 3), ((i + 0.12 * sin(i * 7)) / n) * PI * 2, 0],
        [1, 1, 1],
      ),
    )
  /* tür: kozmos, yıldızpatı, gelincik, lavanta */
  const eyeL = (c, r) => mg([g0(new T.OctahedronGeometry(r, 0), c, [0, 0.93, 0], [0, 0, 0], [1, 0.55, 1])], 1)
  const spike = (far) =>
    mg(
      [...Array(far ? 9 : 18)].map((_, i) => {
        const j = far ? i * 2 : i
        return g0(
          far ? new T.TetrahedronGeometry(0.075, 0) : new T.OctahedronGeometry(0.055, 0),
          j % 3 ? '#ffffff' : '#d9c8ff',
          [sin(j * 2.4) * 0.055 * (1.25 - j / 18), 0.5 + j * 0.036, cos(j * 2.4) * 0.055 * (1.25 - j / 18)],
          [j, j, 0],
          [1, 1.35, 1],
        )
      }),
      1,
    )
  /** Sap, göbek ve taç tek geometride birleşir; k=1 olan köşeler örneğin rengini alır. */
  const whole = (head, ...rest) => {
    const g = mg([head, ...rest]),
      k = new Float32Array(g.attributes.position.count)
    k.fill(1, 0, head.attributes.position.count)
    g.setAttribute('k', new T.BufferAttribute(k, 1))
    return g
  }
  const kinds = [
    (far) => whole(mg(ring(far, 8, 2, 0.4, 0.15, 0.12, 0, { ruf: 1 })), far ? eyeL('#ffd23f', 0.1) : dome('#ffd23f', '#e8902a')),
    (far) =>
      whole(
        mg([...ring(far, 13, 1, 0.4, 0.062, 0.08), ...(far ? [] : ring(0, 9, 1, 0.27, 0.05, 0.7))]),
        far ? eyeL('#f7b52c', 0.12) : dome('#f7b52c', '#8a4a1c', 0.12),
      ),
    (far) =>
      whole(
        mg(ring(far, 5, 0, 0.36, 0.235, 0.85, 0, { ruf: 1.4 }, '#7a2a3a')),
        far ? eyeL('#2b2330', 0.08) : dome('#2b2330', '#5a4a63', 0.08),
      ),
    (far) => whole(spike(far)),
  ].map((f) =>
    [0, 1].map((far) => {
      const g = f(far),
        k = g.attributes.k.array,
        st = far ? stemL : stemG,
        all = mg([g, st]),
        kk = new Float32Array(all.attributes.position.count)
      kk.set(k)
      all.setAttribute('k', new T.BufferAttribute(kk, 1))
      return all
    }),
  )
  const FC = ['#ff4a3d', '#ff8fb8', '#ffd23f', '#fff7ee', '#8a7bff', '#ff9340', '#6fb8ff']
  /** Aynı tür bitkileri z boyunca dilimler; her karede `cull` hangilerinin çizileceğine karar verir. */
  const fields = []
  const field = (par, u, [near, far], mat, ms, cols, depth) => {
    const bins = new Map()
    ms.forEach((m, i) => {
      const b = Math.floor(m.elements[14] / depth)
      if (!bins.has(b)) bins.set(b, [])
      bins.get(b).push(i)
    })
    for (const [b, list] of bins) {
      const m = inst(par, near, mat, list.map((i) => ms[i]), cols && list.map((i) => cols[i]))
      m.computeBoundingSphere()
      m.boundingSphere.radius += 1.5
      m.frustumCulled = true
      fields.push({ m, par, u, near, far, n: list.length, z0: b * depth, z1: (b + 1) * depth })
    }
  }
  let density = 1
  const cull = () => {
    for (const f of fields) {
      if (!f.par.visible || !f.par.parent.visible) continue
      const d = max(0, f.z0 - cam.position.z, cam.position.z - f.z1),
        asleep = f.u.uM.value == 1 && f.z1 < f.u.uH.value.z + f.u.uO.value - 20.7
      f.m.visible = !asleep && d < sc.fog.far
      f.m.geometry = d > 17 ? f.far : f.near
      f.m.count = Math.ceil(f.n * density)
    }
  }
  const plant = (par, u, spots, nf) => {
    const mat = grow(u, 0)
    field(
      par,
      u,
      blade,
      mat,
      spots.map(([x, y, z]) => M4(x, y, z, 0.75 + R() * 0.85, R() * 6)),
      null,
      12,
    )
    kinds.forEach((geo, h) => {
      const m = [],
        cs = []
      while (m.length < nf) {
        const [x, y, z] = spots[(R() * spots.length) | 0],
          n = 1 + ((R() * 4) | 0),
          c = h == 3 ? ['#8f7bff', '#b48cff'][(R() * 2) | 0] : FC[(R() * FC.length) | 0]
        for (let i = 0; i < n && m.length < nf; i++) {
          m.push(M4(x + (R() - 0.5) * 1.1, y, z + (R() - 0.5) * 1.1, 0.65 + R() * 0.65, R() * 6, (R() - 0.5) * 0.5))
          cs.push(C(c).offsetHSL((R() - 0.5) * 0.03, 0, (R() - 0.5) * 0.08))
        }
      }
      field(par, u, geo, mat, m, cs, 24)
    })
  }
  const px = (z) => sin(z * 0.07) * 4.5,
    hC = (x, z) => {
      const d = abs(x - px(z))
      return (
        ss(3, 26, d) * (4.5 + 2.5 * sin(x * 0.14 + z * 0.09) + 1.8 * sin(z * 0.17)) +
        0.12 * sin(x * 0.8) * sin(z * 0.7) * ss(1.5, 4, d)
      )
    }
  const land = (par, u, W, L, cz) => {
    const g = new T.PlaneGeometry(W, L, (W / 1.3) | 0, (L / 1.3) | 0)
    g.rotateX(-PI / 2)
    g.translate(0, 0, cz)
    const p = g.attributes.position,
      co = [],
      a = C('#7fcf5f'),
      b = C('#4ea357'),
      e = C('#e9c088')
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getZ(i)
      p.setY(i, hC(x, z))
      const c = a
        .clone()
        .lerp(b, 0.5 + 0.5 * sin(x * 0.3 + z * 0.21))
        .lerp(e, 1 - ss(1, 1.9, abs(x - px(z)) + 0.25 * sin(z * 1.9)))
      co.push(c.r, c.g, c.b)
    }
    g.setAttribute('color', new T.Float32BufferAttribute(co, 3))
    g.computeVertexNormals()
    const m = new T.Mesh(g, grow(u, 1))
    m.receiveShadow = true
    m.renderOrder = 1
    par.add(m)
  }
  const scat = (n, W, z0, z1) => {
    const o = []
    while (o.length < n) {
      const z = mix(z0, z1, R()),
        x = px(z) + (R() - 0.5) * W * (R() * 0.7 + 0.3)
      if (abs(x - px(z)) > 1.7) o.push([x, hC(x, z) - 0.03, z])
    }
    return o
  }
  /* parçacıklar */
  const dotsM = (par, n, bx, col, size, mode) => {
    const g = new T.BufferGeometry(),
      p = [],
      c = [],
      s = []
    for (let i = 0; i < n; i++) {
      p.push(...bx.map(([a, b]) => mix(a, b, R())))
      const k = C(col[(R() * col.length) | 0])
      c.push(k.r, k.g, k.b)
      s.push(R())
    }
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(c, 3))
    g.setAttribute('s', new T.Float32BufferAttribute(s, 1))
    const m = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: mode ? T.NormalBlending : T.AdditiveBlending,
      uniforms: { uT, uA: { value: 1 }, uZ: { value: size } },
      vertexShader: `attribute vec3 color;attribute float s;uniform float uT,uZ;varying vec3 vC;varying float vS;void main(){vC=color;vS=s;vec3 p=position;${mode ? `p.y=mod(p.y-uT*(.8+s),${bx[1][1].toFixed(1)});p.x+=sin(uT*.8+s*40.)*.9;` : 'p+=vec3(sin(uT*.6+s*50.),sin(uT*.9+s*90.)*.6,cos(uT*.5+s*70.));'}vec4 v=modelViewMatrix*vec4(p,1.);gl_PointSize=uZ*(.5+s)*500./max(-v.z,.5);gl_Position=projectionMatrix*v;}`,
      fragmentShader: `uniform float uT,uA;varying vec3 vC;varying float vS;void main(){vec2 q=gl_PointCoord-.5;float a;${mode ? 'float r=uT*1.5+vS*30.;q=mat2(cos(r),-sin(r),sin(r),cos(r))*q;q.x*=1.9;a=1.-smoothstep(.4,.46,length(q));' : 'a=pow(max(0.,1.-2.*length(q)),2.4)*(.45+.55*sin(uT*2.+vS*60.));'}gl_FragColor=vec4(vC,a*uA);\n#include <colorspace_fragment>\n}`,
    })
    const o = new T.Points(g, m)
    o.frustumCulled = false
    par.add(o)
    return m
  }
  const glowT = (() => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const x = c.getContext('2d'),
      g = x.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, '#fff')
    g.addColorStop(0.3, '#fff8')
    g.addColorStop(1, '#fff0')
    x.fillStyle = g
    x.fillRect(0, 0, 128, 128)
    return new T.CanvasTexture(c)
  })()
  const glow = (par, col, s, p, o = 0.8) => {
    const m = new T.Sprite(
      new T.SpriteMaterial({
        map: glowT,
        color: col,
        transparent: true,
        opacity: o,
        depthWrite: false,
        blending: T.AdditiveBlending,
        fog: false,
      }),
    )
    m.scale.setScalar(s)
    m.position.set(...p)
    par.add(m)
    return m
  }
  const label = (t, sub, bg, fg, w = 512, h = 256) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const x = c.getContext('2d'),
      tx = new T.CanvasTexture(c)
    tx.colorSpace = T.SRGBColorSpace
    const d = () => {
      x.fillStyle = bg
      x.fillRect(0, 0, w, h)
      x.fillStyle = fg
      x.textAlign = 'center'
      let f = 74
      do x.font = `800 ${(f -= 3)}px ${display},sans-serif`
      while (x.measureText(t).width > w - 50)
      x.fillText(t, w / 2, sub ? h * 0.5 : h * 0.58)
      if (sub) {
        x.font = `600 40px ${body},sans-serif`
        x.fillText(sub, w / 2, h * 0.76)
      }
      tx.needsUpdate = true
    }
    d()
    document.fonts.load(`800 40px ${display}`, 'ğşıİ').then(d, () => {})
    return tx
  }
  /* gökyüzü */
  const sky = new T.Mesh(
    sph(700, 32, 20),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        a: { value: C('#fff') },
        b: { value: C('#fff') },
        s: { value: C('#fff') },
        d: { value: new T.Vector3(0, 0.15, -1).normalize() },
        n: { value: 0 },
        o: { value: 1 },
        uT,
      },
      vertexShader:
        'varying vec3 v;void main(){v=normalize(position);gl_Position=(projectionMatrix*modelViewMatrix*vec4(position,1.)).xyww;}',
      fragmentShader: `uniform vec3 a,b,s,d;uniform float n,o,uT;varying vec3 v;float h(vec3 p){return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);}void main(){vec3 q=normalize(v);vec3 c=mix(b,a,smoothstep(-.05,.62,q.y));float k=max(dot(q,d),0.);c+=s*o*(smoothstep(.9935,.995,k)*.8+pow(k,24.)*.3);vec3 g=floor(q*140.);float k1=h(g);c+=step(.9945,k1)*n*(1.-smoothstep(.0,.5,length(fract(q*140.)-.5)))*(.5+fract(k1*917.)*1.5)*(.75+.25*sin(uT*2.+k1*4000.));float m=dot(q,normalize(vec3(.55,.62,.35)));c+=n*exp(-m*m*26.)*vec3(.13,.09,.24)*(.7+.3*sin(q.x*19.+sin(q.y*23.)*2.));gl_FragColor=vec4(c,1.);\n#include <colorspace_fragment>\n}`,
    }),
  )
  // Çim, toprak, gökyüzü sırası: önde kalanlar çizildikten sonra arkadaki pikseller hiç boyanmaz.
  sky.renderOrder = 2
  sky.frustumCulled = false
  sc.add(sky)
  /* karakter */
  const hero = new T.Group(),
    bod = new T.Group()
  hero.add(bod)
  sc.add(hero)
  {
    const pr = new T.CatmullRomCurve3(
        [
          [0, 0],
          [0.34, 0.02],
          [0.55, 0.16],
          [0.655, 0.42],
          [0.6, 0.72],
          [0.43, 0.99],
          [0.24, 1.19],
          [0.1, 1.32],
          [0, 1.37],
        ].map((p) => new T.Vector3(...p, 0)),
      )
        .getPoints(44)
        .map((v) => new T.Vector2(max(0, v.x), v.y)),
      g = new T.LatheGeometry(pr, 64),
      p = g.attributes.position,
      co = [],
      a = C('#a9552b'),
      d = C('#6d2f1c'),
      l = C('#e9a765'),
      b = C('#fff0cf'),
      bl = C('#ff9d86')
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i),
        an = Math.atan2(x, z),
        h = y / 1.37
      const st = 0.5 + 0.5 * sin(an * 11 + sin(y * 5) * 0.35),
        fr = ss(1.02, 0.8, Math.hypot(x / 0.47, (y - 0.52) / 0.4)) * ss(0.05, 0.3, z)
      const c = a
        .clone()
        .lerp(l, ss(0.55, 0.95, st) * 0.75 * sin(PI * cl(h)))
        .lerp(d, ss(0.5, 0.05, st) * 0.5 + 0.45 * ss(0.62, 0.95, h))
        .lerp(b, fr)
      for (const q of [-1, 1]) c.lerp(bl, 0.75 * fr * Math.exp(-(((x - q * 0.33) / 0.1) ** 2 + ((y - 0.44) / 0.07) ** 2)))
      c.multiplyScalar(0.62 + 0.38 * ss(0, 0.3, y))
      z += 0.05 * sin(PI * h) * (z > 0 ? 1 : 0)
      x += 0.09 * h ** 4
      z *= 0.96
      p.setXYZ(i, x, y, z)
      co.push(c.r, c.g, c.b)
    }
    g.setAttribute('color', new T.Float32BufferAttribute(co, 3))
    g.computeVertexNormals()
    ms(g, skin, bod)
  }
  /* yaprak şapka */
  {
    const l = []
    for (let L = 0; L < 2; L++)
      for (let i = 0; i < 7; i++)
        l.push(
          g0(
            petal(1, L ? 0.42 : 0.62, L ? 0.13 : 0.19, -0.1, L ? '#9bd860' : '#5fae48', L ? '#4f9a45' : '#2d7a3d', 6, 10, {
              curl: L ? 0.35 : 0.62,
              ruf: 0.5,
              ph: i,
            }),
            0,
            [0.05, 1.2 + L * 0.05, 0],
            [0, ((i + L * 0.5) / 7) * PI * 2, 0],
          ),
        )
    ms(mg(l), skin, bod)
  }
  /* oyun konsolu çanta */
  const rbox = (w, h, d, r) => {
    const q = new T.Shape(),
      x = w / 2 - r,
      y = h / 2 - r
    q.absarc(x, y, r, 0, PI / 2)
    q.absarc(-x, y, r, PI / 2, PI)
    q.absarc(-x, -y, r, PI, PI * 1.5)
    q.absarc(x, -y, r, PI * 1.5, PI * 2)
    return new T.ExtrudeGeometry(q, {
      depth: d,
      bevelEnabled: true,
      bevelSize: 0.03,
      bevelThickness: 0.03,
      bevelSegments: 3,
      curveSegments: 6,
    }).translate(0, 0, -d / 2)
  }
  ms(
    mg([
      g0(rbox(0.56, 0.6, 0.2, 0.09), '#7a6bff', [0, 0.6, -0.68]),
      g0(rbox(0.42, 0.3, 0.02, 0.04), '#2c2352', [0, 0.69, -0.8]),
      g0(rbox(0.33, 0.21, 0.02, 0.02), '#c9f7d0', [0, 0.69, -0.825]),
      g0(rbox(0.15, 0.045, 0.03, 0.01), '#2a1018', [-0.13, 0.44, -0.81]),
      g0(rbox(0.045, 0.15, 0.03, 0.01), '#2a1018', [-0.13, 0.44, -0.81]),
      g0(sph(0.042, 10, 8), '#ff4a3d', [0.1, 0.42, -0.81]),
      g0(sph(0.042, 10, 8), '#ffd23f', [0.2, 0.48, -0.81]),
      ...[-1, 1].map((q) =>
        g0(new T.TorusGeometry(0.31, 0.032, 8, 20, PI), '#5546d8', [q * 0.27, 0.62, -0.32], [PI / 2, PI / 2, 0]),
      ),
    ]),
    skin,
    bod,
  )
  const eyes = new T.Group()
  bod.add(eyes)
  eyes.position.set(0, 0.6, 0.605)
  const wht = new T.MeshBasicMaterial({ color: '#fff' })
  for (const q of [-1, 1]) {
    ms(mg([g0(sph(0.112, 24, 18), '#1d0b10', [q * 0.2, 0, 0.02], [0, q * 0.3, 0], [1, 1.3, 0.62])]), gloss, eyes)
    ms(mg([g0(sph(0.075, 18, 14), '#8a4423', [q * 0.203, -0.045, 0.058], [0, q * 0.3, 0], [1, 0.85, 0.5])]), gloss, eyes)
    const h = new T.Mesh(
      mg([
        g0(sph(0.034, 12, 10), '#fff', [q * 0.2 + 0.032, 0.06, 0.088], [0, 0, 0], [1, 1.15, 0.5]),
        g0(sph(0.016, 8, 8), '#fff', [q * 0.2 - 0.035, -0.05, 0.098], [0, 0, 0], [1, 1, 0.5]),
      ]),
      wht,
    )
    eyes.add(h)
    ms(
      mg([
        g0(
          new T.TorusGeometry(0.085, 0.013, 6, 14, PI * 0.62),
          '#7a3b22',
          [q * 0.215, 0.8, 0.565],
          [-0.25, q * 0.35, PI * 0.19 + q * -0.12],
        ),
      ]),
      skin,
      bod,
    )
  }
  ms(
    mg([
      g0(new T.TorusGeometry(0.075, 0.014, 8, 18, PI), '#7d2626', [0, 0.475, 0.665], [-0.1, 0, PI]),
      g0(sph(0.011, 8, 6), '#7d2626', [0.075, 0.475, 0.665]),
      g0(sph(0.011, 8, 6), '#7d2626', [-0.075, 0.475, 0.665]),
    ]),
    skin,
    bod,
  )
  const legs = [-1, 1].map((s) =>
    ms(
      mg([
        g0(sph(0.16, 20, 14), '#4d9a48', [0, -0.02, 0.07], [0, 0, 0], [1, 0.72, 1.4]),
        g0(sph(0.155, 18, 8), '#fff0cf', [0, -0.085, 0.075], [0, 0, 0], [1.04, 0.35, 1.42]),
        g0(new T.TorusGeometry(0.105, 0.035, 8, 18), '#9bd860', [0, 0.08, 0], [PI / 2, 0, 0]),
      ]),
      skin,
      hero,
      [s * 0.25, 0.08, 0],
    ),
  )
  const arms = [-1, 1].map((s) => {
    const m = ms(petal(1, 0.46, 0.13, 0.35, '#8fd45a', '#3b8a40', 6, 10, { curl: 0.25 }), petM, bod, [s * 0.57, 0.55, 0.1])
    m.rotation.set(0.5, s * 1.4, 0)
    return m
  })
  const spr = new T.Group()
  spr.position.y = 1.28
  bod.add(spr)
  ms(
    mg([
      g0(
        new T.TubeGeometry(
          new T.CatmullRomCurve3(
            [
              [0, -0.05, 0],
              [0.03, 0.12, 0.02],
              [-0.02, 0.28, 0.01],
              [0, 0.42, 0],
            ].map((v) => new T.Vector3(...v)),
          ),
          10,
          0.032,
          8,
        ),
        '#5fae48',
      ),
    ]),
    skin,
    spr,
  )
  const lv = [-1, 1].map((s) => {
    const m = ms(petal(0, 0.62, 0.2, 0.55, '#a4e36a', '#4a9f45', 8, 12, { curl: 0.38 }), petM, spr, [0, 0.36, 0])
    m.rotation.y = (s * PI) / 2
    return m
  })
  /* büyük yüzlü çiçek */
  const m1 = new T.Matrix4(),
    m2 = new T.Matrix4(),
    qq = new T.Quaternion(),
    qe = new T.Euler(),
    v0 = new T.Vector3(),
    vs = new T.Vector3()
  const bloom = (c1, c2, k, n) => {
    const g = new T.Group(),
      ps = [],
      Ls = k == 1 ? 4 : 3,
      q = [
        { l: 1.2, w: 2.35 / n + 0.06, c: 0.05, ruf: 1, curl: 0.1 },
        { l: 1.2, w: 1.55 / n + 0.05, c: 0.12, ruf: 0, curl: 0.05 },
        { l: 1.08, w: 2.6 / n + 0.05, c: 0.42, ruf: 0.8, curl: 0.22 },
      ][k],
      A = C(c1),
      B = C(c2)
    for (let L = 0; L < Ls; L++) {
      const f = 1 - L * (k == 1 ? 0.17 : 0.22),
        t = (L / (Ls - 1)) * 0.75,
        col = A.clone().lerp(B, t),
        geo = [0, 1, 2].map((j) =>
          petal(
            k == 0 ? 2 : k == 2 ? 0 : 1,
            q.l * f,
            q.w * f * (1 - 0.12 * L),
            q.c + L * 0.06,
            col,
            B.clone()
              .lerp(A, 0.25 * t)
              .multiplyScalar(0.85),
            8,
            12,
            { ruf: q.ruf, curl: q.curl, ph: j * 2 + L },
          ),
        )
      geo.forEach((gm, j) => {
        const own = [...Array(n).keys()].filter((i) => i % 3 == j)
        if (!own.length) return gm.dispose()
        const m = new T.InstancedMesh(gm, petM, own.length)
        m.castShadow = true
        m.frustumCulled = false
        g.add(m)
        ps.push([
          m,
          own.map((i) => ({
            y: ((i + L * 0.5 + (R() - 0.5) * 0.22) / n) * PI * 2,
            s: 0.94 + R() * 0.12,
            z: (R() - 0.5) * 0.16,
            o: [0.03, 0.34, 0.72, 1.02][L] * (k == 2 ? 1.2 : 1) + (R() - 0.5) * 0.09,
            p: new T.Matrix4().makeTranslation(0, L * 0.035, 0.13 - 0.02 * L),
          })),
        ])
      })
    }
    const l = [],
      y = [C('#fff0a0'), C('#f6b52a'), C('#a3521c')]
    for (let i = 0; i < 110; i++) {
      const u = i / 110,
        r = 0.27 * Math.sqrt(u),
        a = i * 2.39996
      l.push(
        g0(
          new T.IcosahedronGeometry(0.021 + 0.012 * u, 0),
          '#' + (u < 0.4 ? y[2].clone().lerp(y[1], u / 0.4) : y[1].clone().lerp(y[0], (u - 0.4) / 0.6)).getHexString(),
          [sin(a) * r, 0.1 + 0.12 * Math.sqrt(1 - u * 0.95) + (u > 0.7 ? 0.02 : 0), cos(a) * r],
          [a, 0, 0],
          [1, 1.5, 1],
        ),
      )
    }
    l.push(g0(sph(0.25, 18, 10), '#8a5a1c', [0, 0.06, 0], [0, 0, 0], [1, 0.55, 1]))
    ms(mg(l), skin, g)
    ms(
      mg([
        g0(sph(0.17, 14, 10), '#4a9a45', [0, -0.08, 0], [0, 0, 0], [1, 0.8, 1]),
        ...[0, 1, 2, 3, 4, 5].map((i) =>
          g0(petal(1, 0.5, 0.12, 0.1, '#7cc757', '#3b8a40', 4, 6, { curl: 0.1 }), 0, [0, -0.08, 0], [0, i * 1.047, 0]),
        ),
      ]),
      skin,
      g,
    )
    let was
    g.open = (v) => {
      if (abs(v - was) < 0.001) return
      was = v
      for (const [m, own] of ps) {
        own.forEach((q, i) => {
          qe.set(-mix(1.5, q.o, v), 0, q.z)
          m1.compose(v0, qq.setFromEuler(qe), vs.setScalar(q.s)).premultiply(q.p)
          m.setMatrixAt(i, m1.premultiply(m2.makeRotationY(q.y)))
        })
        m.instanceMatrix.needsUpdate = true
      }
    }
    g.open(1)
    return g
  }
  const hat = bloom('#ff4a3d', '#ffd23f', 0, 7, 0)
  hat.position.y = 0.42
  spr.add(hat)
  const para = new T.Group()
  para.position.y = 1.3
  bod.add(para)
  {
    const l = [g0(cyl(0.01, 0.02, 1.7, 6), '#e9d3a0', [0, 0.75, 0]), g0(sph(0.06, 10, 8), '#c99a5a', [0, 1.6, 0])],
      P = []
    for (let i = 0; i < 64; i++) {
      const a = i * 2.4,
        e = 0.1 + 1.02 * Math.sqrt(i / 64),
        L = 1.05 + R() * 0.2,
        d = new T.Vector3(sin(a) * sin(e), cos(e), cos(a) * sin(e)),
        t = d.clone().multiplyScalar(L)
      t.y += 1.6
      P.push(0, 1.6, 0, t.x, t.y, t.z)
      const u = new T.Vector3(1, 0, 0).cross(d).normalize(),
        w = d.clone().cross(u)
      for (let j = 0; j < 16; j++) {
        const b = j * 0.393,
          f = d
            .clone()
            .multiplyScalar(0.09 + 0.06 * (j % 2))
            .addScaledVector(u, cos(b) * 0.2)
            .addScaledVector(w, sin(b) * 0.2)
        P.push(t.x, t.y, t.z, t.x + f.x, t.y + f.y, t.z + f.z)
      }
    }
    ms(mg(l), skin, para)
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3))
    para.add(new T.LineSegments(g, new T.LineBasicMaterial({ color: '#fffdf2', transparent: true, opacity: 0.62, fog: false })))
  }
  await rest()
  /* A: şafak çayırı */
  const uA = { uO: { value: 0 }, uM: { value: 0 }, uR: { value: 0 }, uH: { value: hero.position } }
  land(A, uA, 110, 100, -25)
  plant(A, uA, scat(small ? 2500 : 6500, 60, 12, -50), small ? 90 : 190)
  const cloud = (par, x, y, z, s, c = '#ffffff') => {
    const m = me(
      [
        [0, 0, 1.2],
        [1.3, -0.15, 0.9],
        [-1.3, -0.2, 0.85],
        [0.5, 0.55, 0.8],
        [2.2, -0.35, 0.55],
        [-2.1, -0.4, 0.5],
      ].map(([a, b, r]) => g0(sph(r, 12, 8), c, [a, b, 0], [0, 0, 0], [1, 0.72, 0.8])),
      0,
      par,
      [x, y, z],
    )
    m.scale.setScalar(s)
    m.castShadow = false
    return m
  }
  const clouds = [
    [-16, 15, -22, 2],
    [7, 5.6, -11, 1.8],
    [-11, 12, -20, 2.4],
    [13, 13, -24, 2.6],
    [2, 6.6, -17, 1.5],
    [5.2, 9.6, -4, 0.6],
  ].map((a) => cloud(A, ...a, '#fff1ea'))
  dotsM(
    A,
    90,
    [
      [-12, 12],
      [0, 14],
      [-14, 5],
    ],
    ['#fff3c4', '#ffd0dc'],
    0.16,
    0,
  )
  await rest()
  /* B: toprak altı */
  {
    const g = new T.CylinderGeometry(5.6, 5.6, 92, 30, 70, true)
    g.rotateX(PI / 2)
    g.translate(0, 0, -34)
    const p = g.attributes.position,
      co = [],
      k = ['#43243a', '#6a3630', '#2f2146', '#7d4632'].map(C)
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i),
        n = 1 + 0.13 * sin(z * 0.9 + x) + 0.1 * sin(y * 1.4 + z * 0.5) + 0.06 * sin(x * 3 + z * 2)
      p.setXYZ(i, x * n, max(y * n, -3 + 0.12 * sin(z * 2 + x * 2)), z)
      const c = k[abs(Math.floor(y * 0.7 + sin(z * 0.3) * 1.2)) % 4]
      co.push(c.r, c.g, c.b)
    }
    g.setAttribute('color', new T.Float32BufferAttribute(co, 3))
    const n = g.toNonIndexed()
    n.computeVertexNormals()
    B.add(new T.Mesh(n, vm))
  }
  const pad = (c) => [
    g0(box(1.5, 0.8, 0.35), c),
    g0(cyl(0.42, 0.42, 0.36, 14), c, [-0.75, -0.12, 0], [PI / 2, 0, 0]),
    g0(cyl(0.42, 0.42, 0.36, 14), c, [0.75, -0.12, 0], [PI / 2, 0, 0]),
    g0(box(0.42, 0.13, 0.1), '#2a1018', [-0.62, 0.08, 0.2]),
    g0(box(0.13, 0.42, 0.1), '#2a1018', [-0.62, 0.08, 0.2]),
    ...[
      ['#ff4a3d', 0.78, 0.2],
      ['#ffd23f', 0.6, 0.04],
      ['#4aa8ff', 0.94, 0.04],
      ['#7fd069', 0.78, -0.12],
    ].map(([q, x, y]) => g0(sph(0.085, 8, 6), q, [x, y, 0.19])),
  ]
  const cart = (c) => [
      g0(box(1, 1.15, 0.24), c),
      g0(box(0.76, 0.55, 0.05), '#fff3d6', [0, 0.1, 0.13]),
      g0(box(0.7, 0.16, 0.2), '#2a1018', [0, -0.62, 0]),
    ],
    die = (c) => [
      g0(box(0.9, 0.9, 0.9), c),
      ...[
        [-0.22, 0.22],
        [0.22, -0.22],
        [0, 0],
      ].map(([x, y]) => g0(sph(0.09, 8, 6), '#2a1018', [x, y, 0.45])),
      ...[
        [-0.2, -0.2],
        [0.2, 0.2],
      ].map(([x, z]) => g0(sph(0.09, 8, 6), '#2a1018', [x, 0.45, z])),
    ]
  const toys = []
  ;[
    pad('#f4efe6'),
    die('#ff8fb8'),
    cart('#7a6bff'),
    pad('#ff9340'),
    cart('#ff4a3d'),
    die('#8fd3ff'),
    pad('#7fd069'),
    cart('#ffd23f'),
    die('#ffffff'),
  ].forEach((l, i) => {
    const s = i % 2 ? 1 : -1,
      m = me(l, 0, B, [s * (3.3 + R() * 0.5), -1.2 + R() * 3.4, -4 - i * 6.6])
    m.scale.setScalar(1.1)
    m.rotation.set(R() - 0.5, -s * 0.7, R() - 0.5)
    toys.push(m)
  })
  const cry = ['#ff7ab8', '#6be3ff', '#ffd24a', '#a58bff']
  const cryG = [[], [], [], []],
    roots = []
  for (let i = 0; i < 22; i++) {
    const a = R() * PI * 1.3 - 0.65 * PI + PI / 2,
      z = 2 - i * 3,
      c = cry[i % 4],
      x = cos(a) * 4.9,
      y = max(sin(a) * 4.9, -2.6),
      a2 = Math.atan2(y, x) + PI / 2
    cryG[i % 4].push(
      ...[0, 1, 2].map((j) => {
        const g = g0(new T.ConeGeometry(0.16 + R() * 0.1, 1 + R() * 0.9, 5), c, [(j - 1) * 0.27, 0.4, 0], [0, 0, (1 - j) * 0.45])
        return g.applyMatrix4(m1.makeRotationZ(a2).setPosition(x, y, z))
      }),
    )
    glow(B, c, 2.6, [x * 0.84, y * 0.84, z], 0.5)
  }
  for (let i = 0; i < 16; i++) {
    const x = (R() - 0.5) * 7,
      z = -i * 4 - 1,
      q = new T.CatmullRomCurve3(
        [0, 1, 2, 3].map((j) => new T.Vector3(x + (R() - 0.5) * 1.6, 5.6 - j * (0.8 + R() * 0.4), z + (R() - 0.5) * 1.6)),
      )
    roots.push(g0(new T.TubeGeometry(q, 10, 0.1, 5), '#c99a6b'))
  }
  me(roots, 0, B)
  cryG.forEach((l, i) =>
    B.add(
      new T.Mesh(mg(l, 1), new T.MeshLambertMaterial({ vertexColors: true, emissive: C(cry[i]), emissiveIntensity: 0.55 })),
    ),
  )
  dotsM(
    B,
    240,
    [
      [-4, 4],
      [-2.6, 4],
      [-68, 4],
    ],
    ['#ffd24a', '#6be3ff', '#ff9ac8'],
    0.1,
    0,
  )
  const beamT = (() => {
      const c = document.createElement('canvas')
      c.width = 64
      c.height = 256
      const x = c.getContext('2d'),
        d = x.createImageData(64, 256)
      for (let i = 0; i < 64 * 256; i++) {
        const u = ((i % 64) / 63) * 2 - 1,
          v = ((i / 64) | 0) / 255,
          w = 0.35 + 0.65 * v
        d.data.set([255, 255, 255, 255 * Math.exp(-((u / w) ** 2) * 5) * (1 - v) ** 1.3 * min(1, v * 12)], i * 4)
      }
      x.putImageData(d, 0, 0)
      return new T.CanvasTexture(c)
    })(),
    shaft = new T.Group()
  for (let i = 0; i < 9; i++) {
    const m = new T.Mesh(
      new T.PlaneGeometry(1.2 + (i % 3) * 0.7, 10),
      new T.MeshBasicMaterial({
        map: beamT,
        color: i % 2 ? '#ffd98a' : '#fff0c4',
        transparent: true,
        opacity: 0,
        blending: T.AdditiveBlending,
        depthWrite: false,
        side: T.DoubleSide,
        fog: false,
      }),
    )
    m.position.set((i - 4) * 0.42, 0.9, -62 + (((i * 5) % 7) - 3) * 0.35)
    m.rotation.z = (i - 4) * 0.085
    m.k = 0.35 + (0.3 * ((i * 7) % 5)) / 4
    shaft.add(m)
  }
  B.add(shaft)
  const hole = new T.Mesh(
    new T.CircleGeometry(1.7, 9).rotateX(PI / 2),
    new T.MeshBasicMaterial({ color: '#fff3cf', side: T.DoubleSide, fog: false }),
  )
  hole.position.set(0, 4.55, -62)
  B.add(hole)
  const hg = glow(B, '#ffe2a0', 8, [0, 4.4, -62], 0.8)
  await rest()
  /* C: kamp, takım, gece */
  const uC = { uO: { value: 0 }, uM: { value: 1 }, uR: { value: 0 }, uH: { value: hero.position } }
  land(Cc, uC, 110, 190, -68)
  await rest()
  plant(Cc, uC, scat(small ? 4500 : 11000, 56, 12, -135), small ? 190 : 430)
  ;[
    ['Ders', -11, 1],
    ['Atölye', -21, -1],
    ['Prova', -31, 1],
  ].forEach(([t, z, s]) => {
    const g = new T.Group()
    g.position.set(px(z) + (s > 0 ? 5.4 : -4.4), 0.1, z)
    g.rotation.y = -s * 0.4
    me([g0(cyl(0.1, 0.13, 2.6, 7), '#8a5230', [0, 1.1, 0]), g0(box(2.5, 1.25, 0.16), '#a9683c', [0, 2.1, 0])], 0, g)
    const b = new T.Mesh(
      new T.PlaneGeometry(2.3, 1.06),
      new T.MeshLambertMaterial({ map: label(t, '', '#fff3d6', '#3d0b26', 512, 236) }),
    )
    b.position.set(0, 2.1, 0.1)
    g.add(b)
    Cc.add(g)
  })
  for (let i = 0; i < 9; i++) clouds.push(cloud(Cc, (R() - 0.5) * 70, 14 + R() * 8, -20 - i * 9, 1.6 + R() * 1.6))
  const bow = new T.Group()
  ;['#ff5b52', '#ff9d45', '#ffe05a', '#74d068', '#55b2ff', '#9a83ff'].forEach((c, i) =>
    bow.add(
      new T.Mesh(
        new T.TorusGeometry(25 - i * 0.8, 0.4, 6, 60, PI),
        new T.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.55, fog: false }),
      ),
    ),
  )
  bow.position.set(0, -2, -78)
  Cc.add(bow)
  await rest()
  const TZ = -60,
    stalk = () =>
      g0(
        new T.TubeGeometry(
          new T.CatmullRomCurve3(
            [
              [0, -3.4, -0.3],
              [0.15, -2, -0.35],
              [0, -0.5, -0.1],
              [0, 0, 0],
            ].map((v) => new T.Vector3(...v)),
          ),
          12,
          0.075,
          7,
        ),
        '#3f9445',
      ),
    team = [0, 1, 2].map(() => {
      const g = new T.Group()
      me(
        [
          stalk(),
          g0(petal(1, 1.2, 0.26, 0.4, '#6cc24a', '#3f9445'), 0, [0.1, -2.2, -0.3], [0, 1.3, 0]),
          g0(petal(1, 1.1, 0.24, 0.4, '#6cc24a', '#3f9445'), 0, [0.1, -1.7, -0.3], [0, -1.5, 0]),
        ],
        0,
        g,
      )
      Cc.add(g)
      g.sl = new T.Group()
      g.sl.rotation.x = 1.2
      g.add(g.sl)
      return g
    })
  const put = (i, f) => {
    team[i].sl.traverse((o) => {
      o.geometry?.dispose()
      if (o.isInstancedMesh) o.dispose()
    })
    team[i].sl.clear()
    team[i].sl.add(f)
  }
  put(0, bloom('#5b6bff', '#bfe3ff', 1, 8))
  put(2, bloom('#ff8fb8', '#fff0f5', 2, 6))
  const mine = () => {
    const f = flowerOf(flower.concepts)
    put(1, bloom(flower.colors[0], flower.colors[1], f.kind, f.petals))
  }
  mine()
  const join = glow(Cc, '#ffe08a', 0.1, [px(TZ), 3.6, TZ - 1], 0.7)
  const mush = [],
    mc = [],
    shM = []
  for (let i = 0; i < 90; i++) {
    const z = -72 - R() * 52,
      s = R() < 0.5 ? -1 : 1,
      x = px(z) + s * (4.6 + R() * 10),
      k = 0.5 + R() * 1.3
    mush.push(M4(x, hC(x, z), z, k))
    mc.push(C(cry[(R() * 4) | 0]))
  }
  inst(Cc, mg([g0(cyl(0.1, 0.15, 0.8, 8), '#e9dcff', [0, 0.35, 0])]), vm, mush)
  inst(
    Cc,
    new T.SphereGeometry(0.48, 14, 8, 0, PI * 2, 0, PI / 2).scale(1, 0.85, 1).translate(0, 0.66, 0),
    new T.MeshBasicMaterial({}),
    mush,
    mc,
  )
  const ff = dotsM(
    Cc,
    small ? 160 : 380,
    [
      [-20, 20],
      [0.3, 8],
      [-128, -62],
    ],
    ['#ffe66b', '#b8ff7a', '#8fe9ff'],
    0.17,
    0,
  )
  const moon = new T.Mesh(
    new T.CircleGeometry(15, 64),
    new T.MeshBasicMaterial({
      fog: false,
      map: (() => {
        const c = document.createElement('canvas')
        c.width = c.height = 512
        const x = c.getContext('2d')
        x.fillStyle = '#fff4cf'
        x.fillRect(0, 0, 512, 512)
        x.fillStyle = '#f0dca6'
        for (const [a, b, r] of [
          [150, 170, 52],
          [330, 130, 30],
          [360, 300, 70],
          [190, 350, 38],
          [260, 235, 22],
          [110, 280, 20],
        ]) {
          x.beginPath()
          x.arc(a, b, r, 0, 7)
          x.fill()
        }
        const t = new T.CanvasTexture(c)
        t.colorSpace = T.SRGBColorSpace
        return t
      })(),
    }),
  )
  Cc.add(moon)
  const comet = new T.Mesh(
    new T.PlaneGeometry(0.7, 26).rotateZ(PI).translate(0, 13, 0),
    new T.MeshBasicMaterial({ map: beamT, color: '#dfe6ff', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }),
  )
  Cc.add(comet)
  const mglow = glow(Cc, '#c9c4ff', 62, [0, 0, 0], 0.5)
  const bud = bloom('#ff7ad0', '#ffe66b', 0, 8, 0)
  bud.scale.setScalar(2.6)
  bud.position.set(px(-113), 3.2, -113)
  Cc.add(bud)
  me([g0(cyl(0.16, 0.24, 3.4, 9), '#3f9445', [0, -1.6, 0])], 0, Cc, [px(-113), 3.2, -113])
  const bg = glow(Cc, '#ff9ae0', 11, [px(-113), 4.6, -113], 0.7)
  const flies = [...Array(6)].map((_, i) => {
    const g = new T.Group(),
      c = FC[i]
    g.w = [-1, 1].map((s) => {
      const m = me(
        [
          g0(petal(0, 0.4, 0.2, 0, c, '#3d0b26'), 0, [0, 0, 0.0], [0, s * (PI / 2 + 0.45), 0]),
          g0(petal(0, 0.28, 0.15, 0, c, '#3d0b26'), 0, [0, 0, 0], [0, s * (PI / 2 - 0.55), 0]),
        ],
        0,
        g,
      )
      return m
    })
    me([g0(sph(0.035, 8, 6), '#2a1018', [0, 0, 0], [0, 0, 0], [1, 1, 4])], 0, g)
    g.scale.setScalar(0.62)
    Cc.add(g)
    return g
  })
  await rest()
  /* toprak yarılması */
  const clod = mg(
      [g0(new T.IcosahedronGeometry(0.16, 0), '#6b3522'), g0(new T.IcosahedronGeometry(0.09, 0), '#8a4a2c', [0.12, 0.05, 0.04])],
      1,
    ),
    chn = [...Array(110)].map(() => [R() * 7, 0.8 + R() * 3.6, 2.2 + R() * 4.8, 0.16 + R() ** 2 * 0.75, R() * 6]),
    chunk = inst(
      Cc,
      clod,
      vm,
      chn.map(() => M4(0, -5, 0)),
    )
  chunk.castShadow = true
  inst(
    Cc,
    clod,
    vm,
    [...Array(44)].map((_, i) => {
      const a = i * 0.77,
        r = 0.62 + R() * 0.62
      return M4(sin(a) * r, 0.0 + R() * 0.1 * (1.3 - r), cos(a) * r, 0.35 + R() * 0.6, R() * 6, R() * 6)
    }),
  ).castShadow = true
  /* polenler */
  const pol = []
  for (let i = 0; i < 14; i++) {
    const inB = i < 4,
      z = inB ? -10 - i * 12 : -6 - (i - 4) * 9.4,
      g = glow(inB ? B : Cc, '#ffe45c', 1.1, [(inB ? 0 : px(z)) + (i % 2 ? 1.15 : -1.15), (inB ? -3 : 0) + 1, z], 1)
    g.add(new T.Mesh(sph(0.15, 10, 8), new T.MeshBasicMaterial({ color: '#fff2a0' })))
    g.inB = inB
    pol.push(g)
  }
  let got = 0
  await rest()
  /* D: final ve kavanozlar */
  const uD = { uO: { value: 0 }, uM: { value: 2 }, uR: { value: 0 }, uH: { value: hero.position } }
  const jar = (x, t, sub, bg, fg) => {
    const g = new T.Group()
    g.position.x = x
    D.add(g)
    const pr = [
      [14, -7],
      [18.5, -6.5],
      [20, -4],
      [20, 17],
      [19, 21],
      [15, 24],
      [14, 25],
      [14, 28],
    ].map((p) => new T.Vector2(...p))
    const gl = (o, a, b, sc = 1) => {
      const m = new T.Mesh(
        new T.LatheGeometry(
          pr.map((p) => new T.Vector2(p.x * sc, p.y)),
          40,
          a,
          b,
        ),
        new T.MeshBasicMaterial({
          color: '#eafff8',
          transparent: true,
          opacity: o,
          side: T.DoubleSide,
          depthWrite: false,
          fog: false,
        }),
      )
      m.renderOrder = 5
      g.add(m)
      return m
    }
    const L = [gl(0.09, 0, PI * 2), gl(0.3, 0.62, 0.13, 1.004), gl(0.2, 0.82, 0.05, 1.004), gl(0.16, -0.95, 0.09, 1.004)]
    L.forEach((m) => (m.o = m.material.opacity))
    g.gl = L
    me(
      [
        g0(cyl(15, 14, 5, 30), '#c98f5a', [0, 29.5, 0]),
        g0(new T.TorusGeometry(14.4, 0.5, 8, 40), '#fff8ea', [0, 27, 0], [PI / 2, 0, 0]),
      ],
      0,
      g,
    )
    const lb = new T.Mesh(
      new T.CylinderGeometry(20.25, 20.25, 6.4, 24, 1, true, -0.42, 0.84),
      new T.MeshBasicMaterial({ map: label(t, sub, bg, fg, 640, 248), fog: false }),
    )
    lb.position.y = -1.9
    lb.renderOrder = 6
    g.add(lb)
    g.lb = lb
    return g
  }
  const J3 = jar(0, jars[2], 'Bahçe', '#ff4a3d', '#fff'),
    J2 = jar(-47, jars[1], 'Derin deniz', '#0d4f7c', '#fff'),
    J1 = jar(-94, jars[0], 'Piksel çöl', '#ffd23f', '#3d0b26'),
    J4 = jar(47, jars[3], 'Sıradaki', '#fffaf0', '#3d0b26')
  const soil = (g, c1, c2, c3) => {
    const m = me(
      [
        g0(cyl(19.2, 18.2, 3.4, 40), c1, [0, -4.6, 0]),
        g0(cyl(19.4, 19.2, 1.8, 40), c2, [0, -2, 0]),
        g0(cyl(19.2, 19.4, 1.1, 40), c3, [0, -0.56, 0]),
      ],
      0,
      g,
    )
    m.receiveShadow = true
  }
  soil(J3, '#5a2f22', '#7a4a30', '#69bb52')
  soil(J2, '#e2c48f', '#c9a76b', '#f0dcae')
  soil(J1, '#a8452f', '#cf6a3c', '#f0a45a')
  soil(J4, '#5a2f22', '#6e3a28', '#7a4a30')
  {
    const sp = []
    while (sp.length < (small ? 2200 : 4500)) {
      const a = R() * 7,
        r = Math.sqrt(R()) * 18.3,
        x = sin(a) * r,
        z = cos(a) * r
      if (!(abs(x) < 6.2 && z > -6.5 && z < 9)) sp.push([x, 0, z])
    }
    plant(J3, uD, sp, small ? 150 : 330)
  }
  me(
    [
      [0, 2.2, '#ffd23f'],
      [-3.4, 1.5, '#e7ecf5'],
      [3.4, 1, '#ff9f6b'],
    ].flatMap(([x, h, c]) => [
      g0(cyl(1.6, 1.75, h, 28), c, [x, h / 2, -3]),
      g0(cyl(1.72, 1.72, 0.18, 28), '#fffaf0', [x, h, -3]),
    ]),
    0,
    J3,
  )
  const win = [
    [0, 2.2, '#ff4a3d', '#ffd23f', 0, 8, 1.25],
    [-3.4, 1.5, '#5b6bff', '#bfe3ff', 1, 9, 1.05],
    [3.4, 1, '#ff8fb8', '#fff', 2, 6, 1],
  ].map(([x, h, a, b, k, n, s]) => {
    const g = new T.Group()
    g.position.set(x, h + 2.2 * s, -3)
    me([g0(cyl(0.07, 0.1, 2.3 * s, 8), '#3f9445', [0, -1.1 * s, 0])], 0, g)
    const f = bloom(a, b, k, n)
    f.rotation.x = 1.15
    f.scale.setScalar(s)
    g.add(f)
    g.f = f
    g.s = s
    g.h = h
    J3.add(g)
    return g
  })
  ;[1, 2, 3].forEach((n, i) => {
    const h = [2.2, 1.5, 1][i],
      m = new T.Mesh(
        new T.PlaneGeometry(1, 1),
        new T.MeshBasicMaterial({ map: label(n + '.', '', ['#ffd23f', '#e7ecf5', '#ff9f6b'][i], '#3d0b26', 160, 160) }),
      )
    m.position.set([0, -3.4, 3.4][i], h / 2, -1.22)
    m.scale.setScalar(min(h * 0.8, 1))
    J3.add(m)
  })
  const fall = dotsM(
    J3,
    small ? 160 : 320,
    [
      [-13, 13],
      [0, 20],
      [-13, 13],
    ],
    ['#ff4a3d', '#ff8fb8', '#ffd23f', '#ffffff'],
    0.24,
    1,
  )
  await rest()
  /* deniz kavanozu */
  {
    const l = []
    for (let i = 0; i < 44; i++) {
      const a = R() * 7,
        r = 4 + R() * 13,
        c = ['#ff6f91', '#ffb648', '#a58bff', '#3fd0b0'][i % 4],
        h = 2 + R() * 6
      l.push(
        g0(cyl(0.25, 0.55, h, 6), c, [sin(a) * r, h / 2, cos(a) * r], [(R() - 0.5) * 0.5, 0, (R() - 0.5) * 0.5]),
        g0(sph(0.7 + R() * 0.6, 8, 6), c, [sin(a) * r, h, cos(a) * r]),
      )
    }
    me(l, 0, J2)
    const w = new T.Mesh(
      cyl(19.3, 19.3, 18, 40).translate(0, 9, 0),
      new T.MeshBasicMaterial({ color: '#2aa6e0', transparent: true, opacity: 0.34, depthWrite: false, fog: false }),
    )
    J2.add(w)
  }
  const fish = [...Array(9)].map((_, i) => {
    const m = me(
      [
        g0(sph(0.9, 12, 8), FC[i % 7], [0, 0, 0], [0, 0, 0], [0.5, 0.8, 1.3]),
        g0(new T.ConeGeometry(0.7, 1, 4), FC[i % 7], [0, 0, -1.5], [PI / 2, 0, 0], [0.4, 1, 1]),
        g0(sph(0.14, 6, 5), '#2a1018', [0.36, 0.15, 0.7]),
        g0(sph(0.14, 6, 5), '#2a1018', [-0.36, 0.15, 0.7]),
      ],
      0,
      J2,
    )
    m.a = R() * 7
    m.r = 5 + R() * 10
    m.y0 = 5 + R() * 10
    return m
  })
  /* piksel çöl */
  {
    const l = [],
      v = (x, y, z, c, s = 1) => l.push(g0(box(s, s, s), c, [x, y, z]))
    for (let i = 0; i < 8; i++) {
      const a = i * 0.8 + 0.3,
        r = 8 + R() * 7,
        x = sin(a) * r,
        z = cos(a) * r
      for (let y = 0; y < 5; y++) v(x, y * 1.2 + 0.6, z, '#2f9e5c', 1.2)
      v(x + 1.2, 3, z, '#2f9e5c', 1.2)
      v(x + 1.2, 4.2, z, '#2f9e5c', 1.2)
      v(x - 1.2, 1.8, z, '#2f9e5c', 1.2)
      v(x, 6.4, z, '#ff8fb8', 0.9)
    }
    for (let y = 0; y < 6; y++)
      for (let x = -y; x <= y; x++)
        for (const z of [-y, y]) v(x * 1.3, (5 - y) * 1.3 + 0.65, z * 1.3 - 2, (x + y) % 2 ? '#ffd98a' : '#f2b95c', 1.3)
    for (let y = 0; y < 6; y++)
      for (let z = -y; z <= y; z++)
        for (const x of [-y, y]) v(x * 1.3, (5 - y) * 1.3 + 0.65, z * 1.3 - 2, (z + y) % 2 ? '#ffd98a' : '#f2b95c', 1.3)
    for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) if (x % 3 || y % 3) v(6 + x * 1.4, 15 + y * 1.4, -5, '#fff2a0', 1.4)
    me(l, 0, J1)
  }
  const seed4 = glow(J4, '#ffe08a', 9, [0, 2, 0], 0.8)
  me([g0(sph(0.9), '#c9713a', [0, 0.7, 0], [0, 0, 0], [0.8, 1.2, 0.8])], 0, J4)
  me([g0(box(420, 5, 70), '#9a5a34', [-23, -9.6, 0]), g0(box(420, 1.4, 70.6), '#c07a48', [-23, -7.6, 0])], 0, D)
  const bulbs = [],
    bc = [],
    wire = []
  for (let k = 0; k < 4; k++)
    for (let i = 0; i <= 14; i++) {
      const u = i / 14,
        x = -141 + (k + u) * 59,
        y = 47 - 9 * sin(PI * u)
      wire.push(new T.Vector3(x, y, -24))
      if (i % 2) {
        bulbs.push(M4(x, y - 1.5, -24))
        bc.push(C(['#ffd98a', '#ffb0c4', '#c9f0ff', '#fff0c0'][(i + k) % 4]).multiplyScalar(1.7))
      }
    }
  const lights = new T.Group()
  D.add(lights)
  me([g0(new T.TubeGeometry(new T.CatmullRomCurve3(wire), 120, 0.16, 4), '#14342a')], 0, lights)
  inst(lights, new T.SphereGeometry(1.05, 10, 8).scale(1, 1.3, 1), new T.MeshBasicMaterial({ fog: false }), bulbs, bc)
  const ivy = []
  for (let v = 0; v < 9; v++) {
    const x = -112 + v * 22 + R() * 6,
      n = 4 + ((R() * 6) | 0)
    ivy.push(g0(cyl(0.16, 0.16, n * 2.5, 5), '#3f8f45', [x, -7 - n * 1.25, 35.6]))
    for (let i = 0; i < n * 2; i++)
      ivy.push(
        g0(petal(2, 3.4, 1.35, 0.25, '#8fd45a', '#2f7d3c', 2, 4), 0, [x, -7 - i * 1.25, 35.7], [1.1 + R() * 0.4, (i % 2 ? 1 : -1) * (0.8 + R() * 0.5), 0]),
      )
  }
  me(ivy, 0, lights)
  const wall = glow(D, '#ffc66e', 250, [-23, 20, -60], 0)
  /* taç yaprağı geçişi */
  const irS = new T.Scene(),
    irC = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    irM = new T.ShaderMaterial({
      transparent: true,
      depthTest: false,
      uniforms: { k: { value: 9 }, r: { value: 1 }, c: { value: C('#3a2118') } },
      vertexShader: 'varying vec2 v;void main(){v=position.xy;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `uniform float k,r;uniform vec3 c;varying vec2 v;void main(){vec2 q=v*vec2(max(r,1.),max(1./r,1.));float a=atan(q.y,q.x)+k*.7;float e=k*(.82+.18*abs(cos(a*2.5)));gl_FragColor=vec4(c,smoothstep(e-.006,e+.006,length(q)));\n#include <colorspace_fragment>\n}`,
    })
  irS.add(new T.Mesh(new T.PlaneGeometry(2, 2), irM))

  /* zaman çizgisi: [S, kamera xyz, bakış xyz, yön, kahraman tarafı] */
  const K = [
    [
      [0, 0, 0.6, 7.2, 0, 1.5, 0, 0, 1],
      [0.55, 2.6, 1.8, 8.4, 0, 1.1, 0, 0.25, 1],
      [1, 0.4, 5.4, 4.6, 0, 0.2, 0, 0, 0],
    ],
    [
      [1, 0.5, 0.9, -3.6, 0, 0.8, 0, PI, -1.2],
      [1.24, 1.5, 1.1, -4.3, 0, 0.9, 0, PI - 0.25, -1.25],
      [1.5, 2.5, 1.9, -5.8, 0, 1, 0, PI - 0.4, -1],
      [1.74, 2, 0.9, -6, 0, 2.1, 0, PI - 0.25, -0.4],
      [1.88, 1.1, 0.25, -5.6, 0, 2.4, 0, PI - 0.15, 0],
      [2, 0.4, -1.4, -4, 0, 3, 0, PI, 0],
    ],
    [
      [2, 0.9, 0.45, 4.4, 0, 1.2, 0, 0.12, 0.4],
      [2.1, 1.4, 0.55, 4.9, 0, 1.3, 0, 0.25, 0.6],
      [2.26, 2.3, 1.7, 6.4, 0, 1.7, -1.6, 1.3, 1],
      [2.5, 1.9, 2.4, 6.4, 0, 1.5, -2, 2.1, 1],
      [2.9, 0.5, 3.4, 8.4, 0, 1.8, -4, PI, 0],
      [3.3, 0, 2.6, 8.6, 0, 2.6, -3, 2.7, -1],
      [3.8, -1.4, 2.2, 7.6, 0, 2.7, -3, 3.5, -1],
      [4.15, 0, 5, 10, 0, 3.4, -6, PI, 1],
      [4.6, -1.7, 1.9, 6.6, 0, 2.9, -5, PI + 0.7, 0.8],
      [5, 0, 1.4, 5, 0, 3.4, -10, PI, 0],
    ],
    [
      [5, 0, 1.3, 4.6, 0, 1, 0, 0, -1],
      [5.45, 2.5, 3, 11, 0, 2.6, -4, 0.2, -1],
      [5.9, -1, 4.4, 12, 0, 3.4, -6, 0, -1],
      [6.25, 0, 9, 42, 0, 7, -8, 0, 0],
      [6.7, -21, 19, 160, -21, 9, -8, 0, 0],
      [7, -23.5, 14, 148, -23.5, 9, -8, 0, 0],
    ],
  ]
  const cat = (a, b, c, d, t) =>
    0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)
  const key = (S) => {
    const k = K[S < 1 ? 0 : S < 2 ? 1 : S < 5 ? 2 : 3]
    let i = 0
    while (i < k.length - 2 && S > k[i + 1][0]) i++
    const a = k[max(i - 1, 0)],
      b = k[i],
      c = k[i + 1],
      d = k[min(i + 2, k.length - 1)],
      t = cl((S - b[0]) / (c[0] - b[0]))
    return b.map((_, j) => cat(a[j], b[j], c[j], d[j], t))
  }
  /* renkler: S, üst, alt, sis, yakın, uzak, ortam, güneş, güneş rengi, yıldız */
  const P = [
    [0, '#ff8db2', '#ffe3a6', '#ffd2b4', 16, 80, 2.3, 2.4, '#ffe2b0', 0],
    [0.99, '#ff8db2', '#ffe3a6', '#ffd2b4', 16, 80, 2.3, 2.4, '#ffe2b0', 0],
    [1, '#1c0d16', '#2b1512', '#1d0f1c', 4, 40, 1.35, 0, '#ffcf8a', 0],
    [1.99, '#1c0d16', '#2b1512', '#1d0f1c', 4, 40, 1.35, 0, '#ffcf8a', 0],
    [2, '#3fa9ff', '#dcf4ff', '#cdeeff', 22, 95, 2.3, 2.7, '#fff0c8', 0],
    [2.8, '#3fa9ff', '#dcf4ff', '#cdeeff', 22, 95, 2.3, 2.7, '#fff0c8', 0],
    [3.4, '#8a7bff', '#ffc58a', '#ffc9a0', 20, 95, 2.1, 2.6, '#ffc27a', 0],
    [3.85, '#6a4fd0', '#ff9f8a', '#d78fa8', 18, 90, 1.8, 1.8, '#ff9f7a', 0.2],
    [4.2, '#0a0d3a', '#43308a', '#2a2368', 12, 90, 1.25, 0.8, '#9fb0ff', 1],
    [4.99, '#0a0d3a', '#43308a', '#2a2368', 12, 90, 1.25, 0.8, '#9fb0ff', 1],
    [5, '#ff9fb0', '#fff0c0', '#ffe3bd', 60, 260, 2.4, 2.5, '#fff0c8', 0],
    [6, '#ffb0a0', '#fff0c0', '#ffe3bd', 60, 260, 2.4, 2.5, '#fff0c8', 0],
    [6.5, '#0e3a2a', '#3b7d55', '#2f6b47', 400, 900, 2.3, 2.4, '#fff0c8', 0],
    [7, '#0e3a2a', '#3b7d55', '#2f6b47', 400, 900, 2.3, 2.4, '#fff0c8', 0],
  ].map((r) => r.map((v) => (typeof v == 'string' ? C(v) : v)))
  const pal = (S) => {
    let i = 0
    while (i < P.length - 2 && S >= P[i + 1][0]) i++
    const a = P[i],
      b = P[i + 1],
      t = cl((S - a[0]) / (b[0] - a[0]))
    return a.map((v, j) => (v.isColor ? v.clone().lerp(b[j], t) : mix(v, b[j], t)))
  }
  const gl = ren.getContext(),
    gpu = String(gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER))
  const RT = (o = {}) => new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, ...o }),
    // 11-11-10 bit renk: parlama için HDR kalır, bellek trafiği yarıya iner.
    // Kenar yumuşatma tümleşik ekran kartında karenin yarısını yiyordu; orada ve yoğun ekranda 2 örnek yeter.
    rt = RT({
      samples: small || devicePixelRatio > 1.3 || /intel|mali|adreno|swiftshader|radeon\(tm\) graphics/i.test(gpu) ? 2 : 4,
      depthTexture: new T.DepthTexture(4, 4),
      format: T.RGBFormat,
      internalFormat: 'R11F_G11F_B10F',
    }),
    b4 = RT({ depthBuffer: false }),
    b1 = RT({ depthBuffer: false }),
    b2 = RT({ depthBuffer: false }),
    b3 = RT({ depthBuffer: false })
  targets.push(rt, b1, b2, b3, b4, rt.depthTexture)
  const pm = (f, u) =>
      new T.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: u,
        vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader: 'varying vec2 v;uniform sampler2D t;' + f,
      }),
    V2 = () => ({ value: new T.Vector2() })
  const mBr = pm('void main(){vec3 c=texture2D(t,v).rgb;gl_FragColor=vec4(min(max(c-.92,0.)*1.4,vec3(3.)),1.);}', {
      t: { value: rt.texture },
    }),
    mBl = pm(
      'uniform vec2 d;void main(){vec3 c=texture2D(t,v).rgb*.2;for(int i=1;i<5;i++){float w=.2-.04*float(i);c+=(texture2D(t,v+d*float(i)*1.6).rgb+texture2D(t,v-d*float(i)*1.6).rgb)*w;}gl_FragColor=vec4(c*.83,1.);}',
      { t: { value: null }, d: V2() },
    ),
    mGs = pm(
      'uniform vec2 d;void main(){gl_FragColor=vec4(texture2D(t,v).rgb*.227+(texture2D(t,v+d*1.385).rgb+texture2D(t,v-d*1.385).rgb)*.316+(texture2D(t,v+d*3.231).rgb+texture2D(t,v-d*3.231).rgb)*.0705,1.);}',
      { t: { value: null }, d: V2() },
    ),
    mRy = pm(
      'uniform vec2 s;void main(){vec2 p=v,d=(s-v)/26.;vec3 c=vec3(0.);float w=1.;for(int i=0;i<24;i++){c+=texture2D(t,p).rgb*w;w*=.95;p+=d;}gl_FragColor=vec4(c/14.,1.);}',
      { t: { value: b2.texture }, s: V2() },
    ),
    mCp = pm(
      'uniform vec2 d;void main(){gl_FragColor=(texture2D(t,v+d)+texture2D(t,v-d)+texture2D(t,v+vec2(d.x,-d.y))+texture2D(t,v+vec2(-d.x,d.y)))*.25;}',
      { t: { value: rt.texture }, d: V2() },
    ),
    mFi = pm(
      `uniform sampler2D b,y,w,D;uniform float g,l,f,T,F,B;void main(){float z=texture2D(D,v).r;z=150./(1500.-z*1499.9);float o=z>1400.?0.:max(smoothstep(F*1.7,F*7.,z)*B,(1.-smoothstep(F*.22,F*.55,z))*min(B*1.6,1.));vec3 c=mix(texture2D(t,v).rgb,texture2D(w,v).rgb,o)+texture2D(b,v).rgb*l+texture2D(y,v).rgb*vec3(1.,.86,.6)*g;vec2 q=v-.5;c*=1.-dot(q,q)*.62;float m=dot(c,vec3(.3,.6,.1));c=mix(vec3(m),c,1.08);c=mix(c,.72+.28*(1.-exp(-(c-.72)/.28)),step(.72,c));c=mix(c,vec3(1.,.9,.66),f);c+=(fract(sin(dot(v+T,vec2(12.9,78.2)))*43758.5)-.5)*.012;gl_FragColor=vec4(max(c,0.),1.);\n#include <colorspace_fragment>\n}`,
      {
        t: { value: rt.texture },
        b: { value: b2.texture },
        y: { value: b3.texture },
        w: { value: b4.texture },
        D: { value: rt.depthTexture },
        F: { value: 8 },
        B: { value: 0 },
        g: { value: 0 },
        l: { value: 0.8 },
        f: { value: 0 },
        T: { value: 0 },
      },
    )
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), mFi),
    pS = new T.Scene()
  quad.frustumCulled = false
  pS.add(quad)
  const pass = (m, to) => {
    quad.material = m
    ren.setRenderTarget(to)
    ren.render(pS, irC)
  }
  let W,
    H,
    tops,
    pr = min(devicePixelRatio, small ? 1.4 : 1.6),
    post = 1,
    blur = !small,
    blurMax = blur
  /* Kalite basamakları: cihaz zorlanınca bir basamak inilir. İnmek işe yaramıyorsa (pil tasarrufu ya da
     tarayıcı hızı 30 karede tutuyorsa) sorun sahnede değildir; tam kaliteye dönülür ve bir daha denenmez. */
  const full = { pr, samples: 0 }
  let level = 0,
    sum = 0,
    cnt = 0,
    warm = 0,
    before = 0
  const quality = (n) => {
    level = n
    pr = n > 4 ? 0.75 : n ? min(1, full.pr) : full.pr
    const x = n > 1 ? min(2, full.samples) : full.samples
    if (rt.samples != x) {
      rt.samples = x
      rt.dispose()
    }
    blur = blurMax && n < 3
    density = n > 2 ? 0.6 : 1
    post = n < 4
    buf()
  }
  const watch = (raw) => {
    if (raw > 0.25 || level < 0) return
    if ((warm += raw) < 1.5) return
    sum += raw
    if (++cnt < 60) return
    const avg = sum / cnt
    cnt = sum = 0
    if (avg < 0.022) return
    before ||= avg
    if (level < 5) return quality(level + 1)
    if (avg > before * 0.85) quality(0)
    level = -1
  }
  const buf = () => {
    ren.setPixelRatio(pr)
    ren.setSize(W, H, false)
    const w = (W * pr) | 0,
      h = (H * pr) | 0
    rt.setSize(w, h)
    ;[b1, b2, b3, b4].forEach((b) => b.setSize(w >> 2, h >> 2))
  }
  const size = () => {
    dirty = true
    W = innerWidth
    H = innerHeight
    buf()
    cam.aspect = W / H
    cam.fov = W < H ? 58 : 42
    tops = secs.map((s) => s.offsetTop)
    tops.push(tops[6] + secs[6].offsetHeight - H)
  }
  full.samples = rt.samples
  addEventListener('resize', size, { signal })
  size()
  /* kart geçişleri */
  const fades = [
    [0, -2, -1, 0.3, 0.5],
    [1, 0.13, 0.24, 0.58, 0.68],
    [2, 0.3, 0.4, 0.58, 0.72],
    [3, -0.2, 0, 0.58, 0.72],
    [4, -0.2, 0, 0.58, 0.72],
    [5, -0.2, 0, 0.58, 0.72],
    [6, 0.3, 0.55, 8, 9],
  ].map((a) => [secs[a[0]].firstElementChild.firstElementChild, ...a])
  fades.forEach(([el, i, , b]) =>
    el.addEventListener(
      'focusin',
      () => {
        if (el.style.opacity < 0.9) scrollTo(0, mix(tops[i], tops[i + 1], max(0, b + 0.02)))
      },
      { signal },
    ),
  )
  const where = () => {
    const y = scrollY
    let i = 6
    while (i && y < tops[i]) i--
    return min(7, i + (y - tops[i]) / (tops[i + 1] - tops[i]))
  }
  addEventListener('scroll', () => onInside(scrollY > tops[7] + H * 0.45), { passive: true, signal })
  let mx = 0,
    my = 0,
    st = 0
  addEventListener(
    'pointermove',
    (e) => {
      if (calm) return
      mx = (e.clientX / W) * 2 - 1
      my = (e.clientY / H) * 2 - 1
    },
    { passive: true, signal },
  )
  let S = where(),
    last = performance.now(),
    hz = 0,
    on = -1,
    was = S,
    vS = 0,
    intro = calm || S > 0.05 ? 0 : 1
  const e3 = new T.Vector3(),
    l3 = new T.Vector3()
  const frame = (now) => {
    if (signal.aborted) return
    requestAnimationFrame(frame)
    const raw = (now - last) / 1e3,
      dt = min(0.05, raw)
    last = now
    if (document.hidden || scrollY > tops[7] + H * 1.05) return
    watch(raw)
    const goal = where()
    // Hareket durdurulduysa yalnızca sahne değiştiğinde çizilir.
    if (calm && !dirty && goal === S) return
    dirty = false
    S = calm || abs(goal - S) > 2.2 ? goal : S + (goal - S) * (1 - Math.exp(-dt * 4.5))
    const jump = abs(S - was) > 1
    vS = calm || jump ? 0 : mix(vS, (S - was) / max(dt, 0.004), 1 - Math.exp(-dt * 5))
    was = S
    if (!calm) uT.value += dt
    intro = calm ? 0 : max(0, intro - dt / 3.2)
    const t = uT.value,
      s = S
    const i = min(6, Math.floor(goal + 0.12))
    if (i != on) {
      on = i
      onChapter(i)
    }
    A.visible = s < 1
    B.visible = s >= 1 && s < 2
    Cc.visible = s >= 2 && s < 5
    D.visible = s >= 5
    /* kahraman */
    st += (mx * 1.7 - st) * (1 - Math.exp(-dt * 5))
    let hx = 0,
      hy = 0,
      z = 0,
      walk = 1
    if (s < 1) {
      const f = ss(0, 1, s)
      hy = mix(8.6, 0.1, f)
      hx = sin(t * 0.6) * 0.35 * (1 - f)
      z = mix(0, -2, f)
      walk = 0
    } else if (s < 2) {
      z = mix(4, -62, ss(0, 0.8, s - 1))
      hy = mix(-2.95, 1.8, ss(1.82, 2, s))
      hx = st * 0.8 * (1 - ss(1.6, 1.8, s))
    } else if (s < 5) {
      if (s < 2.2) {
        const u = cl((s - 2.015) / 0.13)
        hy = -1.9 * (1 - u) ** 2 + sin(PI * u) * 1.25
        walk = 0
      }
      z = s < 3 ? mix(0, -36, cl((s - 2.2) / 0.8) ** 1.25) : s < 4 ? mix(-36, -55, ss(0, 0.55, s - 3)) : mix(-55, -104, s - 4)
      hx = px(z) + st * ss(2.15, 2.3, s)
    } else {
      z = 5.5
      walk = 0
      hy = abs(sin(t * 3.4)) * 0.55 * ss(5.05, 5.3, s)
    }
    const v = cl(abs(z - hz) / max(dt, 0.001) / 7) * walk
    hz = z
    hero.position.set(hx, hy, z)
    const k = key(s),
      bob = abs(sin(z * 1.9)) * 0.22 * v
    hero.rotation.y = k[7] + (walk ? 0 : sin(t * 0.5) * 0.12)
    bod.position.y = bob + sin(t * 2.2) * 0.02
    bod.rotation.z = s < 1 ? sin(t * 0.9) * 0.13 : sin(z * 1.9) * 0.1 * v
    bod.scale.set(1 - bob * 0.25, 1 + bob * 0.4 + sin(t * 2.2) * 0.012, 1 - bob * 0.25)
    legs.forEach((l, j) => {
      const q = sin(z * 1.9 + j * PI) * v
      l.position.z = q * 0.3
      l.position.y = 0.06 + max(0, q) * 0.16
      l.rotation.x = -q * 0.5
    })
    arms.forEach((a, j) => (a.rotation.x = 0.4 + sin(t * 3 + j) * 0.12 - (s > 5 ? 0.9 * abs(sin(t * 3.4)) : 0)))
    // Kırpma sürenin sonundadır ve hareket durdurulmuşken yapılmaz; yoksa duran karede gözler kapalı kalır.
    eyes.scale.y = !calm && t % 3.7 > 3.57 ? 0.1 : 1
    const g = s < 1 ? 0.0 : mix(0.2, 0.85, ss(1.72, 2.1, s)) + 0.4 * ss(2.6, 3.6, s)
    spr.scale.setScalar(max(g, 0.001))
    spr.rotation.z = sin(t * 2.1) * 0.1
    lv.forEach((l, j) => (l.rotation.x = -0.25 + sin(t * 2.6 + j) * 0.12))
    hat.scale.setScalar(max(0.001, 0.62 * ss(4.96, 5.25, s)))
    hat.rotation.x = 0.5
    hat.visible = s > 4.96
    spr.visible = s >= 1
    para.visible = s < 1
    sun.shadow.autoUpdate = s < 1 || s >= 2
    para.scale.setScalar(max(0.001, 1 - ss(0.88, 0.99, s)))
    para.rotation.z = sin(t * 0.8) * 0.08
    /* sahneler */
    clouds.forEach((c, j) => (c.position.x += sin(t * 0.15 + j * 2) * 0.004))
    if (A.visible || D.visible) lamp.intensity = 0
    if (B.visible) {
      lamp.color.set('#ffc27a')
      lamp.distance = 20
      lamp.decay = 1.6
      lamp.position.set(hx, 0.6, z - 1.6)
      toys.forEach((o, j) => {
        o.rotation.y += dt * 0.25 * (j % 2 ? 1 : -1)
      })
      const q = ss(1.45, 1.9, s)
      shaft.children.forEach((m, j) => (m.material.opacity = q * m.k * (0.75 + 0.25 * sin(t * 0.9 + j * 2))))
      hg.scale.setScalar(5 + q * 5)
      lamp.intensity = mix(70, 150, ss(1.65, 1.85, s))
      lamp.position.lerp(l3.set(0.6, 3.2, -61.4), ss(1.62, 1.8, s))
    }
    if (Cc.visible) {
      uC.uO.value = mix(30, 0, ss(2.07, 2.36, s))
      if (s < 2.45) {
        const u = cl((s - 2.02) / 0.2) * 1.5
        chn.forEach(([a, v, h, k, q], i) =>
          chunk.setMatrixAt(
            i,
            M4(sin(a) * v * u, h * u - 4.6 * u * u - 0.1, cos(a) * v * u, k * (u > 0 ? 1 : 0.001), q + u * 4, q * 2 + u * 5),
          ),
        )
        chunk.instanceMatrix.needsUpdate = true
      }
      chunk.visible = s < 2.45
      const f = ss(3.3, 3.72, s),
        cx = px(TZ)
      team.forEach((m, j) => {
        m.visible = s > 2.6 && s < 4.16
        const o = j - 1
        m.position.set(
          cx + o * mix(4.6, 1.25, f),
          mix(3.1, j == 1 ? 4.1 : 3.4, f) + sin(t * 1.6 + j) * 0.06,
          TZ + (j == 1 ? 0.1 : 0),
        )
        m.rotation.z = -o * 0.26 * f + sin(t + j) * 0.04
        m.scale.setScalar(ss(2.6 + j * 0.08, 2.95 + j * 0.08, s) * 1.12 * (1 - ss(3.98, 4.16, s)) + 0.001)
        m.sl.rotation.y = (1 - f) * o * 1.2
      })
      join.scale.setScalar(0.1 + 16 * Math.exp(-(((s - 3.72) / 0.07) ** 2)))
      bow.children.forEach((b) => (b.material.opacity = 0.5 * ss(2.25, 2.5, s) * (1 - ss(3, 3.4, s))))
      bow.visible = s < 3.4
      const n = ss(3.85, 4.4, s)
      ff.uniforms.uA.value = n
      moon.position.set(px(-113) + 13, mix(-16, 20, n), -158)
      moon.quaternion.copy(cam.quaternion)
      mglow.position.set(moon.position.x, moon.position.y, -160)
      mglow.material.opacity = 0.55 * n
      moon.visible = mglow.visible = n > 0
      const sh = (t % 6.5) / 0.9,
        dir = floor(t / 6.5) % 2 ? 1 : -1
      comet.visible = n > 0.9 && sh < 1
      comet.position.set(px(-113) - 26 + dir * 14 * sh, 52 - 20 * sh, -150)
      comet.rotation.z = -dir * 0.61
      comet.material.opacity = sin(PI * cl(sh)) * 0.9
      const b = ss(4.55, 5, s)
      bud.visible = s > 3.3
      bud.open(b * 0.8)
      bud.rotation.y = t * 0.15
      bg.material.opacity = 0.3 + 0.6 * b
      bg.scale.setScalar(9 + b * 16)
      lamp.color.set('#ff9ae0')
      lamp.distance = 30
      lamp.decay = 1.4
      lamp.position.set(px(-113), 4.5, -109)
      lamp.intensity = n * (40 + 160 * b)
      flies.forEach((o, j) => {
        const a = t * 0.5 + j * 1.05
        o.position.set(hx + cos(a) * (2 + j * 0.35), 1.7 + sin(t * 1.3 + j) * 0.5, z + sin(a) * (2 + j * 0.3) - 1)
        o.rotation.y = -a
        o.visible = s > 2.35 && s < 4
        o.w.forEach((w, q) => (w.rotation.z = (q ? 1 : -1) * (0.1 + 1.1 * abs(sin(t * 8 + j)))))
      })
    }
    if (D.visible) {
      uD.uR.value = mix(3, 27, ss(5.04, 5.5, s))
      win.forEach((w, j) => {
        const o = ss(5.12 + j * 0.07, 5.4 + j * 0.07, s)
        w.f.open(o)
        w.f.rotation.z = sin(t * 1.3 + j) * 0.12
        w.scale.setScalar(0.3 + 0.7 * o)
        w.position.y = w.h + 2.2 * w.s * (0.3 + 0.7 * o)
      })
      fall.uniforms.uA.value = ss(5.2, 5.45, s)
      const o = ss(5.9, 6.3, s)
      ;[J1, J2, J3, J4].forEach((j) => {
        j.gl.forEach((m) => (m.material.opacity = m.o * (0.0 + o)))
        j.lb.visible = j != J3 || s > 6.1
        j.visible = j == J3 || s > 5.95
      })
      fish.forEach((m, j) => {
        const a = m.a + t * 0.35 * (j % 2 ? 1 : -1)
        m.position.set(cos(a) * m.r, m.y0 + sin(t + j) * 0.4, sin(a) * m.r)
        m.rotation.y = -a + (j % 2 ? 0 : PI)
      })
      lights.visible = wall.visible = s > 6.15
      lights.position.y = 60 * (1 - ss(6.2, 6.7, s))
      wall.material.opacity = 0.42 * ss(6.2, 6.7, s)
      seed4.material.opacity = 0.55 + 0.3 * sin(t * 2)
    }
    pol.forEach((p) => {
      if (p.got) {
        if (p.scale.x > 0.01) p.scale.multiplyScalar(0.86)
        else p.visible = false
        return
      }
      p.position.y += sin(t * 2.4 + p.position.z) * 0.0025
      if (p.inB == B.visible && (B.visible || Cc.visible) && abs(p.position.z - z) < 1 && abs(p.position.x - hx) < 1.05) {
        p.got = 1
        p.scale.setScalar(2.6)
        got++
        onPollen(got, pol.length)
      }
    })
    /* ışık ve kamera */
    const q = pal(s),
      U = sky.material.uniforms
    U.a.value = q[1]
    U.b.value = q[2]
    sc.fog.color = q[3]
    sc.fog.near = q[4]
    sc.fog.far = q[5]
    hemi.intensity = q[6]
    sun.intensity = q[7]
    sun.color = q[8]
    U.s.value = q[8]
    U.n.value = q[9]
    U.o.value = s < 1 || (s >= 2 && s < 4) || s >= 5 ? (1 - q[9]) * (1 - ss(6, 6.4, s)) : 0
    sun.position.set(hx + 7, hy + 13, z + 9)
    sun.target.position.set(hx, hy, z - 3)
    const D0 = s >= 6 ? 1 : 0,
      wide = W / H,
      far = s > 6 ? mix(1, wide < 1 ? 1.25 : max(1, 1.5 / wide), ss(6.1, 6.6, s)) : wide < 1 ? 1.12 : 1,
      ax = s < 2 || (s >= 2 && s < 5) ? hx - (s >= 1 ? st * 0.55 * (s < 2 ? 1 - ss(1.6, 1.8, s) : ss(2.15, 2.3, s)) : 0) : 0,
      ay = s < 2 ? hy : 0
    e3.set(ax + k[1] * far + (D0 ? 0 : mx * 0.35), ay + k[2] * (s > 6 ? 1 : far) - (D0 ? 0 : my * 0.2), z + k[3] * far)
    if (s >= 2 && s < 5) e3.y = max(e3.y, hC(e3.x, e3.z) + mix(0.35, 0.9, ss(2.1, 2.3, s)))
    l3.set(ax + k[4], ay + k[5], z + k[6])
    if (intro > 0) {
      const o = intro * intro * (3 - 2 * intro) * (1 - ss(0, 0.3, s))
      e3.x += 3.5 * o
      e3.y += 5 * o
      e3.z += 15 * o
      l3.y += 3.5 * o
    }
    cam.position.copy(e3)
    cam.lookAt(l3)
    cam.rotateZ(cl(-vS * 0.05, -0.03, 0.03) * (s < 6 ? 1 : 0) + (calm ? 0 : sin(t * 0.42) * 0.004))
    cam.fov = (W < H ? 58 : 42) + min(5, abs(vS) * 7)
    sky.position.copy(e3)
    const sx = W > 820 ? k[8] * 0.19 : 0,
      sy = W > 820 ? (s > 6 ? 0.16 * ss(6.2, 6.6, s) : 0) : s > 6 ? 0.2 : 0.2
    cam.setViewOffset(W, H, -sx * W, sy * H, W, H)
    const b = [1, 5].reduce((a, x) => (abs(s - x) < abs(s - a) ? x : a))
    irM.uniforms.c.value = C({ 1: '#1c0d10', 5: '#ffc3d4' }[b])
    irM.uniforms.r.value = W / H
    const kk = abs(s - b) / 0.085
    irM.uniforms.k.value = kk ** 1.5 * 1.9
    fades.forEach(([el, i, a, b, c, d]) => {
      const f = s - i,
        o = ss(a, b, f) * (1 - ss(c, d, f))
      el.style.opacity = o
      el.style.translate = `0 ${(1 - ss(a, b, f)) * 40}px`
      el.style.pointerEvents = o < 0.5 ? 'none' : ''
    })
    const nt = s >= 4.1 && s < 5
    if (s >= 1 && s < 2) l3.set(0, 4.6, -62)
    else if (nt) l3.copy(moon.position)
    else l3.copy(U.d.value).multiplyScalar(600).add(cam.position)
    cam.updateMatrixWorld()
    l3.applyMatrix4(cam.matrixWorldInverse)
    const ah = l3.z < 0
    l3.applyMatrix4(cam.projectionMatrix)
    const off = max(abs(l3.x), abs(l3.y))
    const gn = !ah
      ? 0
      : (1 - ss(1.1, 2.2, off)) *
        (s < 1 ? 0.55 : s < 2 ? 0.5 * ss(1.25, 1.8, s) : nt ? 0.12 : s < 5 ? 0.6 : 0.4 * (1 - ss(6, 6.3, s)))
    mRy.uniforms.s.value.set(l3.x * 0.5 + 0.5, l3.y * 0.5 + 0.5)
    const soft = !blur ? 0 : (s >= 1 && s < 2 ? 0.55 : nt ? 0.45 : 0.75) * (1 - ss(5.9, 6.15, s))
    cull()
    ren.setRenderTarget(rt)
    ren.clear()
    ren.render(sc, cam)
    if (post) {
      pass(mBr, b1)
      for (let i = 0; i < 2; i++) {
        mBl.uniforms.t.value = b1.texture
        mBl.uniforms.d.value.set((1 + i) / b1.width, 0)
        pass(mBl, b2)
        mBl.uniforms.t.value = b2.texture
        mBl.uniforms.d.value.set(0, (1 + i) / b1.height)
        pass(mBl, b1)
      }
      mBl.uniforms.t.value = b1.texture
      mBl.uniforms.d.value.set(0, 0)
      pass(mBl, b2)
      if (gn > 0.01) pass(mRy, b3)
      if (soft > 0.01) {
        // Ters sıra: b1 burada boştadır; küçültülmüş görüntü yatay ve dikey bulanıklaşır.
        mCp.uniforms.d.value.set(1 / rt.width, 1 / rt.height)
        pass(mCp, b4)
        mGs.uniforms.t.value = b4.texture
        mGs.uniforms.d.value.set(1 / b1.width, 0)
        pass(mGs, b1)
        mGs.uniforms.t.value = b1.texture
        mGs.uniforms.d.value.set(0, 1 / b1.height)
        pass(mGs, b4)
      }
    }
    const F = mFi.uniforms
    F.g.value = post ? gn : 0
    F.B.value = post ? soft : 0
    F.F.value = cam.position.distanceTo(hero.position)
    F.l.value = post ? 0.75 : 0
    F.f.value = Math.exp(-(((s - 2) / 0.045) ** 2))
    F.T.value = calm ? 0 : t % 1
    pass(mFi, null)
    if (kk < 1.6) ren.render(irS, irC)
  }
  // Bütün gölgelendiriciler yolculuk başlamadan, tarayıcıyı bekletmeden derlenir.
  ren.setRenderTarget(rt)
  await ren.compileAsync(sc, cam)
  signal.throwIfAborted()
  for (const g of [B, Cc, D]) {
    for (const x of [A, B, Cc, D]) x.visible = x == g
    ren.render(sc, cam)
    await rest()
  }
  last = performance.now()
  requestAnimationFrame(frame)
  return {
    setFlower(next) {
      flower = next
      dirty = true
      mine()
    },
    setPaused(next) {
      calm = next
      dirty = true
    },
  }
}
