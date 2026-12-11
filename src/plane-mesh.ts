// The 3D airframe of each type, made to be drawn the way the buildings are (plane-draw.ts): lit faces in flat
// illustrated colours, their creases and the lines where one colour meets another traced in ink a little darker
// than the faces either side, an outline round it all, and close in its panel lines and cabin windows.
//
// It has what reads from above: a fuselage with its nose, windscreen and upswept tail cone (the 747's hump, the
// A380's double deck), a belly fairing, cabin windows and doors; wings with thickness, slats, flaps, ailerons, flap
// track fairings and the type's wingtips; engines with their intake lips, fan faces, spinners, nozzles and pylons, or
// propellers with their blades; the tailplane and fin with elevators and rudder; and, when it is down, the landing
// gear's legs, bogies and wheels.
//
// Built once per type, gear up or down. An airline's colours are not built in: each surface is either a fixed
// colour (wings, glass, metal) or one of the livery's (`SLOTS`), painted on as it is drawn, so every airline flying
// a type shares its geometry. Only the ink, which depends on which colours meet, is made per livery.
//
// Local axes: X towards the nose, Y up, Z towards the right wing. Metres; the ground is at Y = 0.
import * as THREE from 'three'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import type { Livery } from './airlines.ts'
import { dihedral, heightsOf, type Model, shapeOf } from './plane-art.ts'

type V3 = [number, number, number]

// ─── Colours ────────────────────────────────────────────────────────────────────────────────────────────────────

/** A surface's colour: fixed (`s` 0, the colour `c`), or the livery's colour in slot `s` (see `paletteOf`). */
interface Paint {
	c: string
	s: number
}
const fix = (c: string): Paint => ({ c, s: 0 })
const slot = (s: number): Paint => ({ c: '#ffffff', s })

/** The livery's colours, in slot order from 1: fuselage top, belly, fin, the mark on the fin, engines, winglets. */
export const SLOTS = 6
const BODY = slot(1)
const BELLY = slot(2)
const TAIL = slot(3)
const MARK = slot(4)
const ENGINE = slot(5)
const WINGLET = slot(6)

const WING = fix('#d6dadd')
const WING_UNDER = fix('#bfc5ca')
const STAB = fix('#d4d8db')
const FAIRING = fix('#c6cbcf')
const GLASS = fix('#27323e')
const LIP = fix('#c4c9ce')
const FAN = fix('#363c44')
const SPINNER = fix('#dcdfe2')
const CORE = fix('#9aa1a8')
const NOZZLE = fix('#4d535b')
const PLUG = fix('#80878e')
const PYLON = fix('#dde0e3')
const APU = fix('#666c73')
const STRUT = fix('#b6bcc2')
const TYRE = fix('#2b2f35')
const HUB = fix('#a3a9af')
const BLADE = fix('#3a3f46')
const BLADE_TIP = fix('#e2bd45')
const ROTOR = fix('#40454c')
const ENGINE_WHITE = '#e8eaec'

/** A livery's colours for `SLOTS`. */
export function paletteOf(lv: Livery): THREE.Color[] {
	return [lv.body, lv.belly ?? lv.body, lv.tail, lv.mark ?? lv.tail, lv.engine ?? ENGINE_WHITE, lv.tail].map((c) => new THREE.Color(c))
}

// ─── Vectors ────────────────────────────────────────────────────────────────────────────────────────────────────

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const length = (a: V3) => Math.hypot(a[0], a[1], a[2])
const unit = (a: V3, fallback: V3 = [0, 1, 0]): V3 => {
	const l = length(a)
	return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : fallback
}
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp01 = (t: number) => Math.max(0, Math.min(1, t))
const smooth = (t: number) => {
	const u = clamp01(t)
	return u * u * (3 - 2 * u)
}
const X: V3 = [1, 0, 0]
const Y: V3 = [0, 1, 0]
const Z: V3 = [0, 0, 1]

// ─── Building blocks ────────────────────────────────────────────────────────────────────────────────────────────

/** An ink line that is not an edge of the mesh: where a wing or the fin goes into the fuselage. */
interface Seam {
	a: V3
	b: V3
	pa: Paint
	pb: Paint
}

/** Triangles with a normal at each corner and a paint for each, gathered for one airframe. */
class Mesher {
	readonly pos: number[] = []
	readonly nor: number[] = []
	readonly paints: Paint[] = []
	/** For each triangle of a decal (the mark on the fin), the paint of the surface it lies on; else null. */
	readonly backing: (Paint | null)[] = []
	readonly seams: Seam[] = []
	decal: Paint | null = null
	/** The disc on the fin (centre x, y, radius) and each nacelle (centre x, y, z, radius, length), for a livery's art. */
	mark: [number, number, number] | null = null
	/** The fin's side above the fuselage: where it meets the fuselage's top (`y0`) and its tip (`y1`), and its leading
	 * and trailing edges' x at each. */
	fin: FinSide | null = null
	readonly nacelles: [number, number, number, number, number][] = []

	/** A triangle, turned to face the way its normals point together. */
	tri(a: V3, b: V3, d: V3, na: V3, nb: V3, nd: V3, p: Paint) {
		const f = cross(sub(b, a), sub(d, a))
		if (length(f) < 1e-7) return
		if (dot(f, add(add(na, nb), nd)) < 0) {
			;[b, d] = [d, b]
			;[nb, nd] = [nd, nb]
		}
		this.pos.push(...a, ...b, ...d)
		this.nor.push(...na, ...nb, ...nd)
		this.paints.push(p)
		this.backing.push(this.decal)
	}

	quad(a: V3, b: V3, c: V3, d: V3, na: V3, nb: V3, nc: V3, nd: V3, p: Paint) {
		this.tri(a, b, c, na, nb, nc, p)
		this.tri(a, c, d, na, nc, nd, p)
	}

	/** The surface through rows of points, each quad painted by `paint(row, column)`. */
	grid(P: V3[][], N: V3[][], paint: (i: number, j: number) => Paint) {
		for (let i = 0; i < P.length - 1; i++)
			for (let j = 0; j < P[i].length - 1; j++)
				this.quad(P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1], N[i][j], N[i + 1][j], N[i + 1][j + 1], N[i][j + 1], paint(i, j))
	}

	geometry(): THREE.BufferGeometry {
		const n = this.pos.length / 3
		const color = new Float32Array(n * 3)
		const slots = new Float32Array(n)
		const c = new THREE.Color()
		this.paints.forEach((p, t) => {
			c.set(p.c)
			for (let k = 0; k < 3; k++) {
				color.set([c.r, c.g, c.b], (t * 3 + k) * 3)
				slots[t * 3 + k] = p.s
			}
		})
		// The outline is pushed out along the normals of every surface meeting at a point, together: round a thin
		// wing's edge that is out past the edge, so the outline closes round it.
		const sums = new Map<string, V3>()
		const keyOf = (i: number) => `${Math.round(this.pos[i * 3] * 1000)},${Math.round(this.pos[i * 3 + 1] * 1000)},${Math.round(this.pos[i * 3 + 2] * 1000)}`
		const nrm = (i: number): V3 => [this.nor[i * 3], this.nor[i * 3 + 1], this.nor[i * 3 + 2]]
		for (let i = 0; i < n; i++) {
			const k = keyOf(i)
			sums.set(k, add(sums.get(k) ?? [0, 0, 0], nrm(i)))
		}
		const outline = new Float32Array(n * 3)
		for (let i = 0; i < n; i++) outline.set(unit(sums.get(keyOf(i))!, nrm(i)), i * 3)
		const g = new THREE.BufferGeometry()
		g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
		g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
		g.setAttribute('color', new THREE.BufferAttribute(color, 3))
		g.setAttribute('slot', new THREE.BufferAttribute(slots, 1))
		g.setAttribute('outline', new THREE.BufferAttribute(outline, 3))
		g.computeBoundingSphere()
		return g
	}
}

/**
 * Normals over rows of points, from their neighbours along and across, turned to agree with `hint`. Where the
 * points come together (a nose tip), `fallback` (or the hint). With `wrap` each row is a closed ring whose last
 * point repeats its first.
 */
function normalsOf(P: V3[][], hint: (i: number, j: number) => V3, wrap = false, fallback?: (i: number, j: number) => V3): V3[][] {
	return P.map((row, i) =>
		row.map((p, j) => {
			const m = row.length
			const d1 = sub(P[Math.min(i + 1, P.length - 1)][j], P[Math.max(i - 1, 0)][j])
			const jp = j + 1 < m ? j + 1 : wrap ? 1 : j
			const jm = j - 1 >= 0 ? j - 1 : wrap ? m - 2 : j
			const d2 = sub(row[jp], row[jm])
			const n = cross(d1, d2)
			if (length(n) < 1e-9 * (1 + length(p))) return fallback ? fallback(i, j) : unit(hint(i, j))
			const u = unit(n)
			return dot(u, hint(i, j)) < 0 ? mul(u, -1) : u
		}),
	)
}

/** A point of a profile turned about an axis: `x` along it, `r` out from it; `p` paints the band to the next point. */
interface Ring {
	x: number
	r: number
	p?: Paint
}

/** Where a turned profile goes: its middle, its axis and two directions square to it, and how much each is stretched. */
interface Frame {
	o: V3
	ax: V3
	ay: V3
	az: V3
	sx: number
	sy: number
	sz: number
}

/** A frame about an axis from `a` to `b`, `r` round. */
function frameAlong(a: V3, b: V3, r: number): Frame {
	const ax = unit(sub(b, a))
	const ay = unit(cross(ax, Math.abs(ax[1]) > 0.9 ? X : Y))
	return { o: mix(a, b, 0.5), ax, ay, az: cross(ax, ay), sx: length(sub(b, a)), sy: r, sz: r }
}

/**
 * A solid turned from a profile, which goes round it with the solid on its right (from the front of the axis back
 * along its top), so that (dr, −dx) points out of it. Bands meeting at less than 35° are smoothed into one another;
 * sharper, they meet at a crease.
 */
function revolve(mm: Mesher, prof: Ring[], segs: number, f: Frame, paint?: (band: number, k: number) => Paint) {
	if (coarse) segs = Math.max(4, Math.round(segs * 0.5))
	const n2: [number, number][] = []
	for (let i = 0; i < prof.length - 1; i++) {
		const dx = prof[i + 1].x - prof[i].x, dr = prof[i + 1].r - prof[i].r
		const l = Math.hypot(dx, dr) || 1
		n2.push([dr / l, -dx / l])
	}
	const join = (a: [number, number] | undefined, b: [number, number]): [number, number] => {
		if (!a || a[0] * b[0] + a[1] * b[1] < Math.cos((35 * Math.PI) / 180)) return b
		const l = Math.hypot(a[0] + b[0], a[1] + b[1])
		return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]
	}
	const at = (x: number, r: number, th: number): V3 =>
		add(f.o, add(mul(f.ax, x * f.sx), add(mul(f.ay, r * Math.cos(th) * f.sy), mul(f.az, r * Math.sin(th) * f.sz))))
	const normal = (n: [number, number], th: number): V3 =>
		unit(add(mul(f.ax, n[0] / f.sx), add(mul(f.ay, (n[1] * Math.cos(th)) / f.sy), mul(f.az, (n[1] * Math.sin(th)) / f.sz))))
	for (let i = 0; i < prof.length - 1; i++) {
		const a = prof[i], b = prof[i + 1]
		const na = join(n2[i - 1], n2[i]), nb = join(n2[i + 1], n2[i])
		for (let k = 0; k < segs; k++) {
			const t0 = (k / segs) * Math.PI * 2, t1 = ((k + 1) / segs) * Math.PI * 2
			const p = paint ? paint(i, k) : a.p ?? STRUT
			mm.quad(at(a.x, a.r, t0), at(b.x, b.r, t0), at(b.x, b.r, t1), at(a.x, a.r, t1), normal(na, t0), normal(nb, t0), normal(nb, t1), normal(na, t1), p)
		}
	}
}

/** A wing-like section: its leading and trailing edge, its thickness, and which way its top faces. */
interface Section {
	le: V3
	te: V3
	th: number
	up: V3
}

/** Where along the chord a section is sampled, and its half thickness there (NACA 00xx, 1 at its thickest). */
const U = [0, 0.025, 0.08, 0.18, 0.32, 0.5, 0.7, 0.86, 1]
const HALF = U.map((u) => Math.max(0, 5 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4)))

interface Foil {
	/** A point on its top (`side` 1) or underside (−1) at fractional section `i` and chord fraction `u`, `lift` off it. */
	at(i: number, u: number, side: number, lift?: number): V3
}

/**
 * A wing, tailplane, fin, winglet, pylon or blade through `secs`: a top and an underside meeting at sharp leading and
 * trailing edges (`under` flattens the underside), capped at its last section (`tip`) and its first (`root`).
 */
function foil(mm: Mesher, secs: Section[], o: { top: Paint | ((i: number) => Paint); bottom?: Paint | ((i: number) => Paint); under?: number; tip?: boolean; root?: boolean }): Foil {
	const under = o.under ?? 1
	const pt = (s: Section, j: number, side: number): V3 => add(mix(s.le, s.te, U[j]), mul(s.up, s.th * HALF[j] * (side > 0 ? 1 : under) * side))
	for (const side of [1, -1]) {
		const P = secs.map((s) => U.map((_, j) => pt(s, j, side)))
		const N = normalsOf(P, (i) => mul(secs[i].up, side))
		const p = side > 0 ? o.top : o.bottom ?? o.top
		mm.grid(P, N, (i) => (typeof p === 'function' ? p(i) : p))
	}
	const cap = (k: number, from: number) => {
		const s = secs[k]
		const n = unit(sub(mix(s.le, s.te, 0.5), mix(secs[from].le, secs[from].te, 0.5)))
		const p = typeof o.top === 'function' ? o.top(Math.min(k, secs.length - 2)) : o.top
		for (let j = 0; j < U.length - 1; j++) mm.quad(pt(s, j, 1), pt(s, j + 1, 1), pt(s, j + 1, -1), pt(s, j, -1), n, n, n, n, p)
	}
	if (o.tip && secs.length > 1) cap(secs.length - 1, secs.length - 2)
	if (o.root && secs.length > 1) cap(0, 1)
	return {
		at(i, u, side, lift = 0) {
			const i0 = Math.max(0, Math.min(secs.length - 2, Math.floor(i)))
			const f = Math.max(0, Math.min(1, i - i0))
			let j = 0
			while (j < U.length - 2 && U[j + 1] < u) j++
			const g = clamp01((u - U[j]) / (U[j + 1] - U[j]))
			const on = (s: Section) => mix(pt(s, j, side), pt(s, j + 1, side), g)
			const s0 = secs[i0], s1 = secs[i0 + 1] ?? s0
			return add(mix(on(s0), on(s1), f), mul(mix(s0.up, s1.up, f), lift * side))
		},
	}
}

/** Fine lines drawn over the surface close in: doors, control surfaces. */
class Lines {
	readonly pts: number[] = []
	poly(p: V3[]) {
		for (let i = 0; i < p.length - 1; i++) this.pts.push(...p[i], ...p[i + 1])
	}
}

/** The cabin windows: each pane, and the row they make (drawn instead of the panes when they are too small to see). */
class Panes {
	readonly panes: number[] = []
	readonly strip: number[] = []
	quad(to: number[], a: V3, b: V3, c: V3, d: V3, n: V3) {
		if (dot(cross(sub(b, a), sub(c, a)), n) < 0) [b, d] = [d, b]
		to.push(...a, ...b, ...c, ...a, ...c, ...d)
	}
}

const geometryOf = (pts: number[]): THREE.BufferGeometry => {
	const g = new THREE.BufferGeometry()
	g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
	g.computeBoundingSphere()
	return g
}

// ─── Fuselage ───────────────────────────────────────────────────────────────────────────────────────────────────

/** The fuselage at a station: its middle's height, half its height and width, and how much its top narrows (747). */
interface Sec {
	cy: number
	hh: number
	w: number
	narrow: number
}

interface Body {
	L: number
	hw: number
	hh: number
	cy: number
	/** Where the nose begins (it runs forward from here `nose` metres) and the tail cone (back `tail` metres). */
	xn: number
	nose: number
	xt: number
	tail: number
	/** The 747's hump: full height forward of `xh`, gone `ramp` metres behind it. */
	xh: number
	ramp: number
	at(x: number): Sec
}

function bodyOf(m: Model): Body {
	const L = m.len, hw = m.fus / 2
	const h = heightsOf(m)
	const hh = h.half, cy = h.centre
	const nose = Math.min(m.fus * 1.6, L * 0.13)
	const xn = L / 2 - nose
	const tail = L * 0.2
	const xt = -L / 2 + tail
	const H = m.deck === 'hump' ? hh * 0.42 : 0
	const xh = L / 2 - L * m.hump, ramp = L * 0.12
	const hump = (x: number) => (H ? H * smooth((x - (xh - ramp)) / ramp) : 0)
	// The nose comes to a point a little under the middle: the top falls away over the windscreen, the belly
	// stays flat until near the end.
	const tipY = cy - hh * 0.3
	const at = (x: number): Sec => {
		let top: number, bot: number, w: number
		if (x > xn) {
			const t = Math.min(1, (x - xn) / nose)
			top = tipY + (cy + hh + hump(x) - tipY) * Math.sqrt(Math.max(0, 1 - t ** 1.7))
			bot = tipY - (tipY - (cy - hh)) * Math.sqrt(Math.max(0, 1 - t ** 2.8))
			w = hw * Math.sqrt(Math.max(0, 1 - t ** 2.1))
		} else if (x >= xt) {
			top = cy + hh + hump(x)
			bot = cy - hh
			w = hw
		} else {
			// The tail cone: its belly sweeping up, narrowing to the APU's exhaust.
			const t = Math.min(1, (xt - x) / tail)
			top = cy + hh - hh * 0.3 * t * t
			bot = cy - hh + hh * 1.55 * t ** 1.25
			w = hw * (1 - 0.88 * t ** 1.5)
		}
		return { cy: (top + bot) / 2, hh: (top - bot) / 2, w, narrow: H ? 0.22 * (hump(x) / H) : 0 }
	}
	return { L, hw, hh, cy, xn, nose, xt, tail, xh, ramp, at }
}

/** A point on a section, `f` round from the top towards the right. */
function onBody(x: number, s: Sec, f: number): V3 {
	const c = Math.cos(f)
	return [x, s.cy + s.hh * c, s.w * Math.sin(f) * (1 - s.narrow * Math.max(0, c) ** 2)]
}

const SEG = 32
/** Building the light airframe, for an aircraft small on screen: its round parts with fewer sides. */
let coarse = false

function fuselage(mm: Mesher, m: Model, b: Body) {
	const xs: number[] = []
	const nose = coarse ? [1, 0.95, 0.83, 0.68, 0.54, 0.4, 0.2, 0] : [1, 0.985, 0.95, 0.9, 0.83, 0.75, 0.68, 0.61, 0.54, 0.47, 0.4, 0.3, 0.2, 0.1, 0]
	const tail = coarse ? [0, 0.17, 0.38, 0.62, 0.85, 1] : [0, 0.08, 0.17, 0.27, 0.38, 0.5, 0.62, 0.74, 0.85, 0.94, 1]
	for (const t of nose) xs.push(b.xn + b.nose * t)
	const n = Math.max(3, Math.round((b.xn - b.xt) / (b.L / (coarse ? 6 : 12))))
	for (let k = 1; k < n; k++) xs.push(b.xn + ((b.xt - b.xn) * k) / n)
	const steps = coarse ? 3 : 6
	if (m.deck === 'hump') for (let k = 0; k <= steps; k++) xs.push(b.xh - (b.ramp * k) / steps)
	for (const t of tail) xs.push(b.xt - b.tail * t)
	xs.sort((p, q) => q - p)
	const st = xs.filter((x, i) => i === 0 || xs[i - 1] - x > 0.02)
	const secs = st.map((x) => b.at(x))
	const seg = coarse ? 14 : SEG
	const P = st.map((x, i) => Array.from({ length: seg + 1 }, (_, j) => onBody(x, secs[i], (j / seg) * Math.PI * 2)))
	const N = normalsOf(P, (i, j) => [0.05 * Math.sign(st[i]), P[i][j][1] - secs[i].cy, P[i][j][2]], true, (i) => (i === 0 ? X : [-1, 0, 0]))
	mm.grid(P, N, (_, j) => (Math.cos(((j + 0.5) / seg) * Math.PI * 2) < -0.22 ? BELLY : BODY))
	// The end of the tail cone, where the APU's exhaust is.
	const last = P[P.length - 1]
	const s = secs[secs.length - 1]
	const c: V3 = [st[st.length - 1] - 0.02, s.cy, 0]
	const back: V3 = [-1, 0, 0]
	for (let j = 0; j < seg; j++) mm.tri(c, last[j], last[j + 1], back, back, back, APU)
}

/**
 * The windscreen, laid over the nose: a band of glass whose lower edge runs level and whose upper edge follows the
 * nose's top down to its front, where the two sides nearly meet; its frames close in as fine lines.
 */
function windscreen(mm: Mesher, b: Body, lines: Lines | null) {
	const T = [0.42, 0.48, 0.54, 0.6, 0.65, 0.7]
	const top = (t: number) => {
		const s = b.at(b.xn + b.nose * t)
		return s.cy + s.hh
	}
	const y0 = top(T[0]) - b.hh * 0.5
	const rows = T.map((t) => {
		const x = b.xn + b.nose * t
		const s = b.at(x)
		const hi = s.cy + s.hh - 0.2 * (1 - (t - T[0]) / (T[T.length - 1] - T[0])) ** 1.5 * b.hh
		const c = (y: number) => Math.max(-1, Math.min(1, (y - s.cy) / s.hh))
		return { x, s, f0: Math.acos(c(hi)), f1: Math.acos(c(y0)) }
	})
	const K = 10
	const at = (r: (typeof rows)[number], f: number): V3 => {
		const p = onBody(r.x, r.s, f)
		return add(p, mul(unit([0, p[1] - r.s.cy, p[2]]), 0.05))
	}
	mm.decal = BODY
	for (const side of [1, -1]) {
		const P = rows.map((r) => Array.from({ length: K + 1 }, (_, k) => at(r, side * lerp(r.f0, r.f1, k / K))))
		const N = normalsOf(P, (i, j) => [0.3, P[i][j][1] - rows[i].s.cy, P[i][j][2]])
		mm.grid(P, N, () => GLASS)
		if (lines) for (const i of [2, 4]) lines.poly(Array.from({ length: 5 }, (_, k) => add(at(rows[i], side * lerp(rows[i].f0, rows[i].f1, k / 4)), [0, 0.02, 0])))
	}
	mm.decal = null
}

// ─── Wings ──────────────────────────────────────────────────────────────────────────────────────────────────────

interface Wing {
	hw: number
	half: number
	xr: number
	cr: number
	LE(s: number): number
	TE(s: number): number
	TH(s: number): number
	/** Height of its underside at span `s` and chord fraction `u`. */
	under(s: number, u: number): number
}

/** Wingtips: how tall (of the span), how sharp the bend (of its height), canted out how far, its tip chord (of its
 * root's) and how far back it sweeps (of its height). */
const TIPS: Record<string, [number, number, number, number, number]> = {
	winglet: [0.042, 0.12, 16, 0.4, 0.9],
	blended: [0.064, 0.35, 12, 0.32, 0.75],
	sharklet: [0.068, 0.3, 14, 0.28, 0.7],
	curved: [0.06, 0.9, 20, 0.3, 0.8],
}

function wings(mm: Mesher, m: Model, b: Body, lines: Lines | null): Wing {
	const w = shapeOf(m).wings[0]
	const h = heightsOf(m)
	const hw = m.fus / 2, half = m.span / 2
	const xr = w[0], leB = w[2], teB = w[4], teK = w[6], yk = w[7], teR = w[8]
	const cr = xr - teR
	const LE = (s: number) => (s <= hw ? xr : xr + ((leB - xr) * (s - hw)) / (half - hw))
	const TE = (s: number) => (s <= hw ? teR : s <= yk ? teR + ((teK - teR) * (s - hw)) / (yk - hw) : teK + ((teB - teK) * (s - yk)) / (half - yk))
	const thR = m.kind === 'prop' ? cr * 0.13 : Math.min(cr * 0.115, m.fus * 0.2)
	const thT = Math.max(0.1, (leB - teB) * 0.09)
	const TH = (s: number) => (s <= hw ? thR : thR + ((thT - thR) * (s - hw)) / (half - hw))
	const dih = dihedral(m)
	const base = (s: number) => h.wing + Math.max(0, s - hw) * dih
	const raked = m.tip === 'raked'
	const ss = [hw * 0.3, hw, yk, ...(raked ? [half * 0.84] : []), half]
	const sections = (side: number): Section[] =>
		ss.map((s, i) => {
			let le = LE(s), te = TE(s), th = TH(s)
			if (raked && i === ss.length - 1) {
				// A raked tip sweeps back more sharply over the last part of the span, to a narrow point.
				const s0 = half * 0.84
				le = LE(s0) - (half - s0) * ((xr - leB) / (half - hw)) * 1.7
				te = TE(half) - (half - s0) * 0.12
				th *= 0.8
			}
			return { le: [le, base(s), side * s], te: [te, base(s), side * s], th, up: Y }
		})
	const device = TIPS[m.tip]
	const foils = [1, -1].map((side) => {
		const secs = sections(side)
		const f = foil(mm, secs, { top: WING, bottom: WING_UNDER, under: 0.55, tip: !device })
		if (device) winglet(mm, secs[secs.length - 1], side, half, m.span, device)
		if (m.tip === 'fence') fence(mm, secs[secs.length - 1], side, m.span)
		return f
	})
	const idx = (s: number) => {
		let k = 0
		while (k < ss.length - 2 && ss[k + 1] < s) k++
		return k + clamp01((s - ss[k]) / (ss[k + 1] - ss[k]))
	}
	const right = foils[0]

	// Where the wing's top goes into the fuselage's side: a seam in ink.
	for (const side of [1, -1]) {
		let prev: V3 | null = null
		for (let j = 0; j < U.length; j++) {
			const x = xr - cr * U[j]
			const y = h.wing + thR * HALF[j]
			const s = b.at(x)
			const e = (y - s.cy) / s.hh
			if (Math.abs(e) >= 0.99) {
				prev = null
				continue
			}
			const p: V3 = [x, y + 0.01, side * s.w * Math.sqrt(1 - e * e)]
			if (prev) mm.seams.push({ a: prev, b: p, pa: WING, pb: e < -0.22 ? BELLY : BODY })
			prev = p
		}
	}

	if (lines) {
		// Slats along the front, flaps and ailerons along the back, spoilers ahead of the flaps, and the breaks
		// between them; on both wings.
		const ail = hw + (half - hw) * 0.7
		const end = raked ? half * 0.84 : half * 0.95
		for (const f of foils) {
			const along = (u: number, s0: number, s1: number) => {
				const pts: V3[] = []
				const at = [s0, ...ss.filter((s) => s > s0 && s < s1), s1]
				for (const s of at) pts.push(f.at(idx(s), u, 1, 0.02))
				lines.poly(pts)
			}
			const across = (s: number, u0: number, u1: number) => lines.poly([f.at(idx(s), u0, 1, 0.02), f.at(idx(s), (u0 + u1) / 2, 1, 0.02), f.at(idx(s), u1, 1, 0.02)])
			if (m.kind !== 'prop') along(0.1, hw * 1.05, end)
			along(0.73, hw, ail)
			along(0.75, ail, end)
			across(ail, 0.73, 1)
			across(end, 0.75, 1)
			if (yk > hw * 1.3 && yk < ail) across(yk, 0.73, 1)
			if (m.kind === 'jet') {
				along(0.58, hw * 1.15, ail * 0.97)
				for (let k = 0; k <= 5; k++) across(hw * 1.15 + ((ail * 0.97 - hw * 1.15) * k) / 5, 0.58, 0.73)
			}
		}
	}

	return { hw, half, xr, cr, LE, TE, TH, under: (s, u) => right.at(idx(s), u, -1)[1] }
}

/** A winglet rising from the tip section in a bend (sharp or blended), canted out, swept back and tapering. */
function winglet(mm: Mesher, tip: Section, side: number, half: number, span: number, [tall, bend, cant, ratio, sweep]: [number, number, number, number, number]) {
	const h = span * tall
	const r = h * bend
	const phi = ((90 - cant) * Math.PI) / 180
	const arc = r * phi
	const ls = [0, arc * 0.33, arc * 0.66, arc, arc + (h - arc) * 0.5, h].filter((l, i, a) => i === 0 || l - a[i - 1] > 1e-3)
	const c0 = tip.le[0] - tip.te[0]
	const secs = ls.map((l): Section => {
		let o: number, v: number, to: number, tv: number
		if (l <= arc) {
			const a = l / r
			o = r * Math.sin(a)
			v = r * (1 - Math.cos(a))
			to = Math.cos(a)
			tv = Math.sin(a)
		} else {
			o = r * Math.sin(phi) + (l - arc) * Math.cos(phi)
			v = r * (1 - Math.cos(phi)) + (l - arc) * Math.sin(phi)
			to = Math.cos(phi)
			tv = Math.sin(phi)
		}
		const f = l / h
		const le = tip.le[0] - sweep * h * f
		const chord = c0 * (1 - (1 - ratio) * f)
		const y = tip.le[1] + v, z = side * (half + o)
		return { le: [le, y, z], te: [le - chord, y, z], th: tip.th * (1 - 0.55 * f), up: [0, to, -side * tv] }
	})
	foil(mm, secs, { top: WINGLET, tip: true })
}

/** The A380's wingtip fence: a swept plate standing above the tip and a smaller one below. */
function fence(mm: Mesher, tip: Section, side: number, span: number) {
	const c0 = tip.le[0] - tip.te[0]
	const z = tip.le[2] + side * tip.th * 0.1
	for (const [dir, tall] of [[1, span * 0.022], [-1, span * 0.013]]) {
		const y0 = tip.le[1], y1 = y0 + dir * tall
		const secs: Section[] = [
			{ le: [tip.le[0] + c0 * 0.05, y0, z], te: [tip.te[0], y0, z], th: 0.12, up: [0, 0, side] },
			{ le: [tip.le[0] - c0 * 0.55, y1, z], te: [tip.te[0] - c0 * 0.05, y1, z], th: 0.06, up: [0, 0, side] },
		]
		foil(mm, secs, { top: WINGLET, tip: true, root: true })
	}
}

// ─── Tail ───────────────────────────────────────────────────────────────────────────────────────────────────────

function tail(mm: Mesher, m: Model, b: Body, lines: Lines | null) {
	const sh = shapeOf(m)
	const f = sh.fin
	const tee = m.kind === 'prop' || m.kind === 'biz'
	const hf = f[3]
	const mid = b.at((f[0] + f[6]) / 2)
	const baseTop = mid.cy + mid.hh
	// The fin's root, low inside the tail cone all along; its tip stands `hf` over the cone's top.
	const rootY = b.at(f[6]).cy
	const tipY = baseTop + hf
	const thR = Math.min((f[0] - f[6]) * 0.1, m.fus * 0.15)
	const thT = Math.max(0.08, (f[2] - f[4]) * 0.08)
	const fin: Section[] = [
		{ le: [f[0], rootY, 0], te: [f[6], rootY, 0], th: thR, up: Z },
		{ le: [f[2], tipY, 0], te: [f[4], tipY, 0], th: thT, up: Z },
	]
	const finFoil = foil(mm, fin, { top: TAIL, tip: true })
	const lam = (y: number) => clamp01((y - rootY) / (tipY - rootY))

	// Where the fin's sides meet the top of the fuselage.
	for (const side of [1, -1]) {
		let prev: V3 | null = null
		for (let j = 0; j < U.length; j++) {
			let y = baseTop, x = f[0], z = 0
			for (let it = 0; it < 3; it++) {
				const l = lam(y)
				x = lerp(lerp(f[0], f[2], l), lerp(f[6], f[4], l), U[j])
				z = lerp(thR, thT, l) * HALF[j]
				const s = b.at(x)
				y = s.cy + s.hh * Math.sqrt(Math.max(0, 1 - (z / Math.max(0.01, s.w)) ** 2))
			}
			const p: V3 = [x, y + 0.01, side * (z + 0.01)]
			if (prev) mm.seams.push({ a: prev, b: p, pa: TAIL, pb: BODY })
			prev = p
		}
	}

	// The airline's mark: a disc on each side of the fin.
	{
		const y = baseTop + hf * 0.5
		const l = lam(y)
		const le = lerp(f[0], f[2], l), te = lerp(f[6], f[4], l)
		const cx = le + (te - le) * 0.42
		const r = Math.min(hf * 0.24, (le - te) * 0.3)
		const th = lerp(thR, thT, l) * 0.5 + 0.03
		mm.mark = [cx, y, r]
		const l0 = lam(baseTop)
		mm.fin = { y0: baseTop, y1: tipY, le: [lerp(f[0], f[2], l0), f[2]], te: [lerp(f[6], f[4], l0), f[4]] }
		mm.decal = TAIL
		for (const side of [1, -1]) {
			const n: V3 = [0, 0, side]
			const c: V3 = [cx, y, side * th]
			for (let k = 0; k < 24; k++) {
				const a0 = (k / 24) * Math.PI * 2, a1 = ((k + 1) / 24) * Math.PI * 2
				mm.tri(c, [cx + Math.cos(a0) * r, y + Math.sin(a0) * r, side * th], [cx + Math.cos(a1) * r, y + Math.sin(a1) * r, side * th], n, n, n, MARK)
			}
		}
		mm.decal = null
	}

	// The tailplane: low on the tail cone, or on top of the fin (a T-tail).
	const st = sh.stabs[0]
	const hs = st[3]
	const dx = tee ? f[2] - st[0] + 0.15 : 0
	const sMid = b.at((st[0] + st[6]) / 2)
	const y = tee ? tipY - thT * 0.2 : sMid.cy + sMid.hh * 0.15
	const s0 = tee ? 0 : Math.min(m.fus * 0.08, sMid.w * 0.5)
	const dih = tee ? 0.02 : 0.1
	const thS = Math.min((st[0] - st[6]) * 0.1, m.fus * 0.09)
	for (const side of [1, -1]) {
		const secs: Section[] = [
			{ le: [st[0] + dx, y, side * s0], te: [st[6] + dx, y, side * s0], th: thS, up: Y },
			{ le: [st[2] + dx, y + (hs - s0) * dih, side * hs], te: [st[4] + dx, y + (hs - s0) * dih, side * hs], th: Math.max(0.07, thS * 0.35), up: Y },
		]
		const sf = foil(mm, secs, { top: STAB, bottom: STAB, tip: true })
		if (lines) lines.poly([sf.at(0.02, 0.68, 1, 0.02), sf.at(1, 0.68, 1, 0.02)])
	}

	if (lines) {
		// The rudder, from where the fin leaves the fuselage to its tip, on both sides.
		const l0 = lam(baseTop)
		for (const side of [1, -1]) lines.poly([finFoil.at(l0, 0.66, side, 0.02), finFoil.at(1, 0.66, side, 0.02)])
	}
}

// ─── Engines ────────────────────────────────────────────────────────────────────────────────────────────────────

/** A turbofan from intake to exhaust: the spinner, the dark fan behind the bare metal lip, the nacelle, the fan
 * nozzle, the core and its plug. */
const TURBOFAN: Ring[] = [
	{ x: 0.57, r: 0, p: SPINNER },
	{ x: 0.47, r: 0.2, p: FAN },
	{ x: 0.45, r: 0.8, p: LIP },
	{ x: 0.5, r: 0.88, p: LIP },
	{ x: 0.47, r: 0.98, p: ENGINE },
	{ x: 0.38, r: 1, p: ENGINE },
	{ x: 0.02, r: 1, p: ENGINE },
	{ x: -0.22, r: 0.93, p: ENGINE },
	{ x: -0.38, r: 0.8, p: NOZZLE },
	{ x: -0.38, r: 0.6, p: CORE },
	{ x: -0.5, r: 0.47, p: NOZZLE },
	{ x: -0.5, r: 0.36, p: PLUG },
	{ x: -0.62, r: 0 },
]

/** A turboprop's nacelle: the spinner in front, and a long cowling running back under the wing. */
const TURBOPROP: Ring[] = [
	{ x: 0.56, r: 0, p: SPINNER },
	{ x: 0.49, r: 0.4, p: SPINNER },
	{ x: 0.47, r: 0.46, p: NOZZLE },
	{ x: 0.45, r: 0.62, p: ENGINE },
	{ x: 0.35, r: 0.95, p: ENGINE },
	{ x: 0.1, r: 1, p: ENGINE },
	{ x: -0.25, r: 0.95, p: ENGINE },
	{ x: -0.5, r: 0.35, p: ENGINE },
	{ x: -0.56, r: 0 },
]

/** Propeller blades round a hub, feathered (their chords along the airflow, as when parked), with yellow tips. */
function blades(mm: Mesher, hub: V3, r0: number, r1: number, n: number, phase: number) {
	const c0 = r1 * 0.17
	for (let k = 0; k < n; k++) {
		const a = phase + (k / n) * Math.PI * 2
		const d: V3 = [0, Math.cos(a), Math.sin(a)]
		const t: V3 = [0, -Math.sin(a), Math.cos(a)]
		const chord = unit(add(X, mul(t, 0.3)))
		const up = unit(cross(chord, d))
		const sec = (r: number, c: number): Section => ({ le: add(add(hub, mul(d, r)), mul(chord, c / 2)), te: add(add(hub, mul(d, r)), mul(chord, -c / 2)), th: c * 0.2, up })
		foil(mm, [sec(r0, c0), sec(r1 * 0.88, c0 * 0.75), sec(r1, c0 * 0.55)], { top: (i) => (i === 1 ? BLADE_TIP : BLADE), tip: true })
	}
}

function engines(mm: Mesher, m: Model, b: Body, W: Wing) {
	const h = heightsOf(m)
	if (m.engines === 1) {
		// A light aircraft's propeller, on its nose.
		const hub: V3 = [b.L / 2 + 0.1, b.at(b.L / 2).cy, 0]
		revolve(mm, [{ x: 0.5, r: 0, p: SPINNER }, { x: -0.5, r: 1, p: SPINNER }, { x: -0.5, r: 0 }], 10, { o: hub, ax: X, ay: Y, az: Z, sx: 0.5, sy: 0.22, sz: 0.22 })
		blades(mm, add(hub, [-0.2, 0, 0]), 0.15, Math.min(1, m.span * 0.085), 2, 0.4)
		return
	}
	for (const e of shapeOf(m).engines) {
		const side = Math.sign(e.y) || 1, s = Math.abs(e.y)
		if (m.kind === 'biz') {
			// On the sides of the tail, each on a short stub.
			const R = e.w / 2, len = e.len
			const c: V3 = [e.x - len / 2, h.centre + h.half * 0.3, side * (b.hw + R * 1.15)]
			revolve(mm, TURBOFAN, 16, { o: c, ax: X, ay: Y, az: Z, sx: len, sy: R, sz: R })
			mm.nacelles.push([...c, R, len])
			const sec = (z: number): Section => ({ le: [c[0] + len * 0.15, c[1], z], te: [c[0] - len * 0.3, c[1], z], th: R * 0.35, up: Y })
			foil(mm, [sec(side * b.hw * 0.6), sec(c[2])], { top: PYLON })
		} else if (m.kind === 'prop') {
			const R = m.fus * 0.24, len = m.len * 0.22
			const front = e.x + 0.6
			const cy = W.under(s, 0.2) - R * 0.35
			const c: V3 = [front - len / 2, cy, side * s]
			revolve(mm, TURBOPROP, 14, { o: c, ax: X, ay: Y, az: Z, sx: len, sy: R, sz: R })
			mm.nacelles.push([...c, R, len])
			blades(mm, [front - len * 0.03, cy, side * s], R * 0.35, Math.min(2, m.span * 0.07), 6, side * 0.25)
		} else {
			// Under the wing on a pylon, the nacelle's top tucked up level with the wing's underside.
			const R = e.w / 2, len = e.len
			const front = e.x
			const yb = W.under(s, 0.12)
			const cy = yb - R * 0.72
			const c: V3 = [front - len / 2, cy, side * s]
			revolve(mm, TURBOFAN, 16, { o: c, ax: X, ay: Y, az: Z, sx: len, sy: R, sz: R })
			mm.nacelles.push([...c, R, len])
			const chord = W.LE(s) - W.TE(s)
			foil(
				mm,
				[
					{ le: [front - len * 0.28, cy + R * 0.82, side * s], te: [front - len * 1.02, cy + R * 0.5, side * s], th: R * 0.32, up: Z },
					{ le: [W.LE(s) - 0.1, yb + 0.25, side * s], te: [W.LE(s) - chord * 0.62, yb + 0.25, side * s], th: R * 0.3, up: Z },
				],
				{ top: PYLON },
			)
		}
	}
}

// ─── Fairings ───────────────────────────────────────────────────────────────────────────────────────────────────

const POD: Ring[] = [
	{ x: 0.5, r: 0 },
	{ x: 0.42, r: 0.55 },
	{ x: 0.25, r: 0.88 },
	{ x: 0, r: 1 },
	{ x: -0.25, r: 0.9 },
	{ x: -0.42, r: 0.6 },
	{ x: -0.5, r: 0 },
]
const CANOE: Ring[] = [{ x: 0.5, r: 0 }, { x: 0.36, r: 0.62 }, { x: 0.1, r: 1 }, { x: -0.22, r: 0.82 }, { x: -0.5, r: 0 }]
const painted = (prof: Ring[], p: Paint): Ring[] => prof.map((r) => ({ ...r, p }))

function fairings(mm: Mesher, m: Model, b: Body, W: Wing) {
	if (m.kind === 'jet' || m.kind === 'biz') {
		// The belly fairing, where the wings pass under the cabin.
		revolve(mm, painted(POD, BELLY), 18, { o: [W.xr - W.cr * 0.48, b.cy - b.hh * 0.58, 0], ax: X, ay: Y, az: Z, sx: W.cr * 1.55, sy: b.hh * 0.48, sz: b.hw })
	}
	if (m.kind === 'prop') {
		// The sponsons the main gear folds into.
		for (const side of [1, -1])
			revolve(mm, painted(POD, BELLY), 12, { o: [W.LE(b.hw) - W.cr * 0.5, b.cy - b.hh * 0.72, side * b.hw * 0.82], ax: X, ay: Y, az: Z, sx: m.len * 0.2, sy: b.hh * 0.35, sz: b.hw * 0.38 })
	}
	if (m.kind === 'jet') {
		// Flap track fairings under the trailing edge, poking out behind it; not where an engine hangs.
		const at = m.fus > 4.5 ? [0.14, 0.34, 0.55, 0.74] : [0.2, 0.47, 0.72]
		const engines = shapeOf(m).engines.map((e) => Math.abs(e.y))
		for (const f of at) {
			const s = W.hw + (W.half - W.hw) * f
			if (engines.some((e) => Math.abs(e - s) < 1.6)) continue
			const chord = W.LE(s) - W.TE(s)
			const lf = chord * 0.5, rf = Math.max(0.16, W.TH(s) * 0.42)
			for (const side of [1, -1])
				revolve(mm, painted(CANOE, FAIRING), 8, { o: [W.TE(s) - lf * 0.05, W.under(s, 0.85) - rf * 0.35, side * s], ax: X, ay: Y, az: Z, sx: lf, sy: rf, sz: rf * 0.75 })
		}
	}
}

// ─── Landing gear ───────────────────────────────────────────────────────────────────────────────────────────────

const CYLINDER: Ring[] = [{ x: 0.5, r: 0 }, { x: 0.5, r: 1 }, { x: -0.5, r: 1 }, { x: -0.5, r: 0 }]
const WHEEL: Ring[] = [
	{ x: 0.5, r: 0, p: HUB },
	{ x: 0.5, r: 0.55, p: TYRE },
	{ x: 0.5, r: 0.86, p: TYRE },
	{ x: 0.36, r: 1, p: TYRE },
	{ x: -0.36, r: 1, p: TYRE },
	{ x: -0.5, r: 0.86, p: TYRE },
	{ x: -0.5, r: 0.55, p: HUB },
	{ x: -0.5, r: 0 },
]

const strut = (mm: Mesher, a: V3, b: V3, r: number) => revolve(mm, painted(CYLINDER, STRUT), 6, frameAlong(a, b, r))
const wheel = (mm: Mesher, c: V3, r: number, w: number) => revolve(mm, WHEEL, 10, { o: c, ax: Z, ay: X, az: Y, sx: w, sy: r, sz: r })

/** One gear leg at (x, z): a strut down from `top` to a bogie of `n` wheels (1, 2, 4 or 6) touching the ground. */
function leg(mm: Mesher, x: number, z: number, top: number, n: number, rw: number) {
	const ww = rw * 0.62, sr = Math.max(0.06, rw * 0.17)
	const axles = n >= 6 ? [-rw * 2.2, 0, rw * 2.2] : n >= 4 ? [-rw * 1.1, rw * 1.1] : [0]
	const pair = n >= 2 ? [-1, 1] : [0]
	if (axles.length > 1) strut(mm, [x + axles[0] - rw * 0.2, rw, z], [x + axles[axles.length - 1] + rw * 0.2, rw, z], sr * 0.8)
	strut(mm, [x, rw, z], [x, top, z], sr)
	for (const a of axles) for (const p of pair) wheel(mm, [x + a, rw, z + p * (ww * 0.55 + sr * 0.4)], rw, ww)
}

function landingGear(mm: Mesher, m: Model, b: Body, W: Wing) {
	const light = m.key === 'LIGHT'
	const rw = light ? 0.22 : Math.min(0.7, 0.06 * m.fus + 0.25)
	const sr = Math.max(0.06, rw * 0.17)
	// The nose gear, a little behind the nose: a strut and two wheels.
	const xn = m.kind === 'prop' ? b.xn - 0.3 : b.L / 2 - b.nose * 0.8
	const sn = b.at(xn)
	const rn = rw * 0.75
	strut(mm, [xn, rn, 0], [xn, sn.cy - sn.hh * 0.6, 0], sr * 0.85)
	for (const p of light ? [0] : [-1, 1]) wheel(mm, [xn, rn, p * (rn * 0.42 + sr * 0.4)], rn, rn * 0.55)
	// The main gear: under the wings (on a prop, out of the sponsons), with the 747's and A380's body gear behind.
	const xm = m.kind === 'prop' ? W.LE(b.hw) - W.cr * 0.55 : W.xr - W.cr * 0.62
	const zm = m.kind === 'prop' ? m.fus * 0.48 : m.kind === 'biz' ? m.fus * 0.75 : m.fus * 0.9
	for (const side of [1, -1]) {
		let top: number
		if (m.kind === 'prop') top = b.cy - b.hh * 0.6
		else {
			const u = clamp01((W.LE(zm) - xm) / Math.max(0.1, W.LE(zm) - W.TE(zm)))
			top = W.under(zm, u) + 0.2
		}
		leg(mm, xm, side * zm, top, light ? 1 : m.bogie, rw)
	}
	for (let k = 0; k < m.bodyGear; k++) {
		const x = xm - rw * (m.bodyBogie >= 6 ? 3.6 : 2.6)
		const s = b.at(x)
		leg(mm, x, (k % 2 ? -1 : 1) * m.fus * 0.28, s.cy - s.hh * 0.6, m.bodyBogie, rw)
	}
}

// ─── Cabin: windows and doors ───────────────────────────────────────────────────────────────────────────────────

/** Where the cabin doors are along the fuselage, and the small overwing exits of a narrow-body. */
function doorsOf(m: Model, b: Body, W: Wing): { doors: number[]; exits: number[] } {
	const wide = m.fus > 4.5
	const L1 = b.xn - (wide ? 1.3 : 0.9)
	const rear = b.xt + (wide ? 2.4 : 1.5)
	const doors = [L1]
	if (wide) {
		const L3 = W.xr - W.cr - 0.8
		doors.push(W.xr + 2.6, L3)
		if (m.len > 70) doors.push((L3 + rear) / 2)
	}
	if (m.kind !== 'biz') doors.push(rear)
	const exits = wide || m.kind !== 'jet' ? [] : m.len > 34 ? [W.xr - W.cr * 0.3, W.xr - W.cr * 0.3 - 1.0] : [W.xr - W.cr * 0.32]
	return { doors, exits }
}

/** A point on the fuselage's side at height `y` (absolute), and the way out of the surface there and up along it. */
function onSide(b: Body, x: number, y: number, side: number): { p: V3; n: V3; up: V3 } | null {
	const s = b.at(x)
	const e = (y - s.cy) / s.hh
	if (Math.abs(e) > 0.97) return null
	const sn = Math.sqrt(1 - e * e)
	const nr = 1 - s.narrow * Math.max(0, e) ** 2
	return {
		p: [x, y, side * s.w * sn * nr],
		n: unit([0, e / s.hh, (side * sn) / (s.w * nr)]),
		up: unit([0, s.hh * sn, -side * s.w * nr * e]),
	}
}

function cabin(m: Model, b: Body, W: Wing, panes: Panes, lines: Lines) {
	const { doors, exits } = doorsOf(m, b, W)
	const L1 = doors[0]
	const rear = m.kind === 'biz' ? b.xt + 1 : doors[doors.length - 1]
	const main = b.cy + b.hh * 0.2
	// Each row from just behind the first door back to just ahead of the last (x runs nose to tail, downwards).
	const rows: { y: number; x0: number; x1: number }[] =
		m.deck === 'double'
			? [{ y: b.cy - b.hh * 0.12, x0: rear + 0.9, x1: L1 - 1 }, { y: b.cy + b.hh * 0.5, x0: rear + 3, x1: L1 - 2.5 }]
			: [{ y: main, x0: rear + 0.9, x1: L1 - 1 }]
	if (m.deck === 'hump') rows.push({ y: b.cy + b.hh * 1.18, x0: b.xh - b.ramp * 0.2, x1: L1 - 0.2 })
	const PITCH = 0.6, PW = 0.17, PH = 0.23, OFF = 0.03
	for (const row of rows)
		for (const side of [1, -1])
			for (let x = row.x0; x <= row.x1; x += PITCH) {
				if (doors.some((d) => Math.abs(x - d) < 0.85) || exits.some((d) => Math.abs(x - d) < 0.45)) continue
				const o = onSide(b, x, row.y, side)
				if (!o) continue
				const c = add(o.p, mul(o.n, OFF))
				const corner = (dx: number, dy: number, w: number, hgt: number) => add(add(c, [dx * w, 0, 0]), mul(o.up, dy * hgt))
				panes.quad(panes.panes, corner(-1, -1, PW, PH), corner(1, -1, PW, PH), corner(1, 1, PW, PH), corner(-1, 1, PW, PH), o.n)
				panes.quad(panes.strip, corner(-1, -1, PITCH / 2, PH * 0.8), corner(1, -1, PITCH / 2, PH * 0.8), corner(1, 1, PITCH / 2, PH * 0.8), corner(-1, 1, PITCH / 2, PH * 0.8), o.n)
			}
	// Doors and exits, outlined on the skin, their sides following its curve.
	const outline = (x: number, w: number, y0: number, y1: number, side: number) => {
		const edge = (xx: number) => {
			const pts: V3[] = []
			for (let k = 0; k <= 4; k++) {
				const o = onSide(b, xx, lerp(y0, y1, k / 4), side)
				if (o) pts.push(add(o.p, mul(o.n, OFF)))
			}
			return pts
		}
		const a = edge(x + w / 2), c = edge(x - w / 2)
		if (a.length < 5 || c.length < 5) return
		lines.poly([...a, ...c.reverse(), a[0]])
	}
	for (const side of [1, -1]) {
		for (const d of doors) outline(d, 1.05, main - 1.2, main + 0.7, side)
		for (const d of exits) outline(d, 0.5, main - 0.55, main + 0.4, side)
	}
}

// ─── Helicopter ─────────────────────────────────────────────────────────────────────────────────────────────────

function helicopter(mm: Mesher, m: Model) {
	const L = m.len, hw = m.fus / 2
	const h = heightsOf(m)
	const cy = h.centre
	// The cabin, glazed round its front.
	revolve(mm, POD, 16, { o: [L * 0.12, cy, 0], ax: X, ay: Y, az: Z, sx: L * 0.5, sy: hw * 1.15, sz: hw * 1.05 }, (i, k) => {
		const c = Math.cos(((k + 0.5) / 16) * Math.PI * 2)
		if (i <= 1 && c > -0.35) return GLASS
		return c < -0.3 ? BELLY : BODY
	})
	// The tail boom, its fin and tailplane, and the tail rotor.
	const boomY = cy + hw * 0.35
	revolve(mm, painted([{ x: 0.5, r: 1 }, { x: -0.5, r: 0.45 }, { x: -0.5, r: 0 }], BODY), 10, { o: [-L * 0.2, boomY, 0], ax: X, ay: Y, az: Z, sx: L * 0.55, sy: 0.45, sz: 0.45 })
	foil(mm, [{ le: [-L * 0.42, boomY, 0], te: [-L * 0.5, boomY, 0], th: 0.2, up: Z }, { le: [-L * 0.47, boomY + 1.8, 0], te: [-L * 0.52, boomY + 1.8, 0], th: 0.12, up: Z }], { top: TAIL, tip: true })
	for (const side of [1, -1]) foil(mm, [{ le: [-L * 0.36, boomY, 0], te: [-L * 0.41, boomY, 0], th: 0.12, up: Y }, { le: [-L * 0.37, boomY, side * 1.3], te: [-L * 0.41, boomY, side * 1.3], th: 0.08, up: Y }], { top: TAIL, tip: true })
	const tr: V3 = [-L * 0.5, boomY + 0.9, 0.3]
	for (const a of [0, Math.PI]) {
		const d: V3 = [Math.cos(a), Math.sin(a), 0]
		foil(mm, [{ le: add(tr, [0.1, 0, 0]), te: add(tr, [-0.1, 0, 0]), th: 0.05, up: Z }, { le: add(tr, add(mul(d, 1.3), [0.1, 0, 0])), te: add(tr, add(mul(d, 1.3), [-0.1, 0, 0])), th: 0.04, up: Z }], { top: ROTOR, tip: true })
	}
	// The mast, hub and main rotor.
	const hub: V3 = [L * 0.1, h.top + 0.45, 0]
	strut(mm, [L * 0.1, cy + hw * 0.9, 0], hub, 0.14)
	revolve(mm, painted(POD, ROTOR), 10, { o: hub, ax: Y, ay: X, az: Z, sx: 0.35, sy: 0.35, sz: 0.35 })
	for (let k = 0; k < 4; k++) {
		const a = Math.PI / 4 + (k * Math.PI) / 2
		const d: V3 = [Math.cos(a), 0, Math.sin(a)]
		const t: V3 = [-Math.sin(a), 0, Math.cos(a)]
		const sec = (r: number): Section => ({ le: add(add(hub, mul(d, r)), mul(t, 0.24)), te: add(add(hub, mul(d, r)), mul(t, -0.24)), th: 0.07, up: Y })
		foil(mm, [sec(0.3), sec(m.span / 2)], { top: ROTOR, tip: true })
	}
	// Skids, on two cross tubes.
	for (const side of [1, -1]) {
		const z = side * hw * 1.05
		strut(mm, [L * 0.3, 0.1, z], [-L * 0.15, 0.1, z], 0.07)
		strut(mm, [L * 0.3, 0.1, z], [L * 0.36, 0.35, z], 0.07)
		for (const x of [L * 0.2, -L * 0.05]) strut(mm, [x, 0.1, z], [x, cy - hw * 0.8, z * 0.6], 0.06)
	}
}

// ─── The airframe ───────────────────────────────────────────────────────────────────────────────────────────────

/** The edges that might be inked: a crease, an open edge, or where two paints meet (inked if a livery tells them
 * apart). Each with its two sides' slots (−1 for none) and fixed colours. */
interface Edges {
	pos: Float32Array
	sa: Int8Array
	sb: Int8Array
	ca: Float32Array
	cb: Float32Array
	crease: Uint8Array
}

function edgesOf(mm: Mesher): Edges {
	const P = mm.pos, N = mm.nor
	const n = P.length / 3
	const ids = new Int32Array(n)
	const seen = new Map<string, number>()
	for (let i = 0; i < n; i++) {
		const k = `${Math.round(P[i * 3] * 200)},${Math.round(P[i * 3 + 1] * 200)},${Math.round(P[i * 3 + 2] * 200)}`
		let v = seen.get(k)
		if (v === undefined) seen.set(k, (v = seen.size))
		ids[i] = v
	}
	const limit = Math.cos((32 * Math.PI) / 180)
	const pos: number[] = [], sa: number[] = [], sb: number[] = [], ca: number[] = [], cb: number[] = [], crease: number[] = []
	const c = new THREE.Color()
	const push = (a: V3, b: V3, pa: Paint, pb: Paint | null, cr: boolean) => {
		pos.push(...a, ...b)
		sa.push(pa.s)
		c.set(pa.c)
		ca.push(c.r, c.g, c.b)
		sb.push(pb ? pb.s : -1)
		c.set(pb ? pb.c : '#000000')
		cb.push(c.r, c.g, c.b)
		crease.push(cr ? 1 : 0)
	}
	const v3 = (i: number): V3 => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]
	const nv = (i: number): V3 => [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]
	const same = (p: Paint, q: Paint) => p.s === q.s && (p.s > 0 || p.c === q.c)
	const open = new Map<number, { a: number; b: number; n: V3; t: number }>()
	for (let t = 0; t < n / 3; t++) {
		for (const [a, b] of [[t * 3, t * 3 + 1], [t * 3 + 1, t * 3 + 2], [t * 3 + 2, t * 3]]) {
			const ka = ids[a], kb = ids[b]
			if (ka === kb) continue
			const nrm = unit(add(nv(a), nv(b)))
			const key = ka < kb ? ka * 2 ** 26 + kb : kb * 2 ** 26 + ka
			const other = open.get(key)
			if (!other) {
				open.set(key, { a, b, n: nrm, t })
				continue
			}
			open.delete(key)
			const cr = dot(other.n, nrm) <= limit
			const pa = mm.paints[other.t], pb = mm.paints[t]
			if (!cr && same(pa, pb)) continue
			push(v3(a), v3(b), pa, pb, cr)
		}
	}
	// An open edge is inked, unless it is a decal's whose colour may match the surface under it.
	for (const { a, b, t } of open.values()) push(v3(a), v3(b), mm.paints[t], mm.backing[t], false)
	for (const s of mm.seams) push(s.a, s.b, s.pa, s.pb, true)
	return { pos: new Float32Array(pos), sa: new Int8Array(sa), sb: new Int8Array(sb), ca: new Float32Array(ca), cb: new Float32Array(cb), crease: new Uint8Array(crease) }
}

/**
 * Where on an airframe a livery's artwork goes (livery-art.ts), in its local axes: the fuselage's length and section,
 * its front door, the disc on its fin and its nacelles.
 */
export interface FinSide {
	y0: number
	y1: number
	le: [number, number]
	te: [number, number]
}

export interface Anchors {
	/** The nose's tip and the tail's end. */
	nose: number
	end: number
	/** The cabin's centre line, half height and half width. */
	cy: number
	hh: number
	hw: number
	/** The fuselage's centre line and half height at `x`, along its nose and tail cone too. */
	at(x: number): { cy: number; hh: number }
	/** The point on its side (`side` 1 right, −1 left) at height `y`, and the way out of it there; null off its side. */
	side(x: number, y: number, side: number): { p: [number, number, number]; n: [number, number, number] } | null
	/** The front passenger door. */
	door: number
	/** The disc on the fin: centre x, y and radius. */
	mark: [number, number, number] | null
	/** The fin's side above the fuselage, for art laid over all of it. */
	fin: FinSide | null
	/** Each nacelle: centre x, y, z, radius and length. */
	nacelles: [number, number, number, number, number][]
}

export interface Airframe {
	key: string
	/** The type's key (`Model.key`): its airframes, light or full, gear up or down, share their anchors. */
	type: string
	/** Null for a helicopter. */
	anchors: Anchors | null
	/** Every surface, with `color` (fixed colours), `slot` (the livery's, 0 for none) and `outline` normals. */
	solid: THREE.BufferGeometry
	edges: Edges
	/** The cabin windows, and their rows as strips. */
	panes: THREE.BufferGeometry
	strip: THREE.BufferGeometry
	/** Doors, control surfaces: fine lines, null if it has none. */
	detail: LineSegmentsGeometry | null
}

const frames = new Map<string, Airframe>()
const decor = new Map<string, Pick<Airframe, 'panes' | 'strip' | 'detail'>>()

/** Its landing gear is drawn: not on a light airframe, where its wheels would be a pixel or less. */
const gearDown = (m: Model, gear: boolean, lite: boolean) => m.kind !== 'heli' && !lite && (gear || m.key === 'LIGHT')

// A helicopter is small and its parts are painted by the side they face: it has one airframe.
const frameKey = (m: Model, gear: boolean, lite: boolean) =>
	m.kind === 'heli' ? m.key : lite ? `${m.key}|lite` : `${m.key}|${gearDown(m, gear, false) ? 'down' : 'up'}`

/** Whether `airframe` has this one already, and would not have to build it. */
export const built = (m: Model, gear: boolean, lite: boolean) => frames.has(frameKey(m, gear, lite))

/**
 * The airframe for a type with its landing gear down or up (shared by every aircraft of the type); `lite` with fewer
 * sides to its round parts and no landing gear, for when it is small on screen and for its shadow.
 */
export function airframe(m: Model, gear: boolean, lite = false): Airframe {
	const down = gearDown(m, gear, lite)
	const key = frameKey(m, gear, lite)
	const hit = frames.get(key)
	if (hit) return hit
	coarse = lite && m.kind !== 'heli'
	const mm = new Mesher()
	let d = decor.get(m.key)
	const lines = d ? null : new Lines()
	const panes = d ? null : new Panes()
	let anchors: Anchors | null = null
	if (m.kind === 'heli') helicopter(mm, m)
	else {
		const b = bodyOf(m)
		fuselage(mm, m, b)
		windscreen(mm, b, lines)
		const W = wings(mm, m, b, lines)
		tail(mm, m, b, lines)
		engines(mm, m, b, W)
		fairings(mm, m, b, W)
		if (down) landingGear(mm, m, b, W)
		if (panes && lines && m.key !== 'LIGHT') cabin(m, b, W, panes, lines)
		anchors = {
			nose: b.L / 2,
			end: -b.L / 2,
			cy: b.cy,
			hh: b.hh,
			hw: b.hw,
			at: (x) => b.at(x),
			side: (x, y, side) => onSide(b, x, y, side),
			door: doorsOf(m, b, W).doors[0],
			mark: mm.mark,
			fin: mm.fin,
			nacelles: mm.nacelles,
		}
	}
	if (!d) {
		d = {
			panes: geometryOf(panes!.panes),
			strip: geometryOf(panes!.strip),
			detail: lines!.pts.length ? new LineSegmentsGeometry().setPositions(lines!.pts) : null,
		}
		decor.set(m.key, d)
	}
	coarse = false
	const af: Airframe = { key, type: m.key, anchors, solid: mm.geometry(), edges: edgesOf(mm), ...d }
	frames.set(key, af)
	return af
}

const inks = new Map<string, LineSegmentsGeometry>()

/**
 * A livery's artwork as its ink sees it: the colour a livery slot is painted at a point (side view, as the art is
 * laid on), null for the slot's own colour; and lines of its own, where its colours meet (pairs of points, and an
 * RGB colour for each).
 */
export interface ArtInk {
	key: string
	colour(slot: number, x: number, y: number): THREE.Color | null
	lines: { pos: number[]; col: number[] }
}

/**
 * The ink for an airframe in a livery: every crease and open edge, and each edge between two paints that the livery
 * tells apart, coloured as its faces are (the two averaged). The line material darkens it.
 */
export function inkFor(af: Airframe, lv: Livery, art?: ArtInk): LineSegmentsGeometry {
	const key = `${af.key}|${lv.body}|${lv.belly}|${lv.tail}|${lv.mark}|${lv.engine}|${art?.key ?? ''}`
	const hit = inks.get(key)
	if (hit) return hit
	const pal = paletteOf(lv)
	const e = af.edges
	const pos: number[] = [], col: number[] = []
	const colour = (s: number, c: Float32Array, i: number): [number, number, number] => {
		if (s <= 0) return [c[i * 3], c[i * 3 + 1], c[i * 3 + 2]]
		const a = art?.colour(s, (e.pos[i * 6] + e.pos[i * 6 + 3]) / 2, (e.pos[i * 6 + 1] + e.pos[i * 6 + 4]) / 2) ?? pal[s - 1]
		return [a.r, a.g, a.b]
	}
	for (let i = 0; i < e.sa.length; i++) {
		const a = colour(e.sa[i], e.ca, i)
		let rgb = a
		if (e.sb[i] >= 0) {
			const b = colour(e.sb[i], e.cb, i)
			const differ = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])) > 0.09
			if (!e.crease[i] && !differ) continue
			rgb = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
		}
		for (let k = 0; k < 6; k++) pos.push(e.pos[i * 6 + k])
		col.push(...rgb, ...rgb)
	}
	if (art) {
		pos.push(...art.lines.pos)
		col.push(...art.lines.col)
	}
	const g = new LineSegmentsGeometry().setPositions(pos).setColors(col)
	inks.set(key, g)
	return g
}
