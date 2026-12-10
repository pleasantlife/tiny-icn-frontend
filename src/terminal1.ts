// Terminal 1 drawn the way the illustration of the airport draws it (references/icn_bird_view.png), on the footprint
// the map gives (its parts found by terminal1-plan.ts): silver roofs with rounded edges over glass curtain walls on a
// darker ground floor; a glazed skylight down the middle of the airside band and of each pier, ending at each tip in
// a round glass lantern; over the great hall one broad roof that swells up from the landside eave to a crest along
// the band, with a row of narrow skylights running up it, a glazed strip along its crest and a glass clerestory down
// to the band; and porches over the departure kerb. It is lit like every other building, its creases drawn in ink
// and, close in, its mullions, roof seams and skylight frames as fine lines (lined-mesh.ts).
import * as THREE from 'three'
import { Builder } from './buildings.ts'
import { LinedMesh } from './lined-mesh.ts'
import type { Feature, MapData } from './map-data.ts'
import { BAND, isTerminal1, planT1, type T1Plan, type Pt } from './terminal1-plan.ts'

// The illustration's palette: silver roofs, blue-green glass, white trim, blue-grey ink.
const ROOF = '#c8d8db'
const BEVEL = '#b6cacf'
const EDGE = '#e8efee'
const SOFFIT = '#3a4a54'
const GLASS = '#5a7b88'
const BASE = '#6f7b80'
/** The hall's roof is painted lighter towards its crest, in steps, the way the illustration shades it. */
const HALL_LOW = '#b2c7cd'
const HALL_HIGH = '#d5e2e4'
const SKY_GLASS = '#6b93a1'
const SKY_FRAME = '#e1e9e9'
const PORCH_GLASS = '#88a9b3'
const PORCH_FRAME = '#dfe6e6'
const INK = '#2c3e48'

/** The roof edge: how far it overhangs the walls and how deep its white band is; then how far inside the walls and
 * how high the rounded edge above it rises to the roof proper. */
const OVERHANG = 2.5
const EDGE_DEPTH = 3
const BEVEL_IN = 1.5
const BEVEL_UP = 1.2
/** The ground floor, darker than the glass over it. */
const BASE_TOP = 4.5
/** The skylight down the band and each pier: its frame's width and height, its glass's width and rise. */
const FRAME_W = 12
const FRAME_UP = 0.35
const SKY_W = 9
const SKY_RISE = 1.3
/** The lantern at a tip: its radius as a share of the half-width there, and its rise. */
const LANTERN = 0.55
const LANTERN_RISE = 2.6
/** The great hall's roof: how far its crest rises over the eave, and the skylights on it (where along its depth,
 * from the eave at 0 to the crest at 1, and how wide; one slit every so many samples of the crescent). */
const HALL_RISE = 10
const HALL_STEPS = 12
const SLIT_EVERY = 6
const SLIT_W = 3.2
const SLIT: [number, number] = [0.12, 0.74]
const CREST: [number, number] = [0.84, 0.95]
const CREST_RUN = 9
/** The porches over the departure kerb: one every so many samples, how far out from the wall, how wide, how high. */
const PORCH_EVERY = 11
const PORCH_OUT = 13
const PORCH_HALF = 8
const PORCH_LOW = 11.2
const PORCH_HIGH = 13
/** Fine lines: mullions on the curtain walls, seams across the roofs, glazing bars across the skylights, apart. */
const MULLION = 7.5
const SEAM = 16
const GLAZING = 4.5

export { isTerminal1 }

type V3 = [number, number, number]

const ring2 = (r: number[]): Pt[] => {
	const out: Pt[] = []
	for (let i = 0; i < r.length; i += 2) out.push([r[i], r[i + 1]])
	if (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop()
	return out
}

function area(r: Pt[]) {
	let a = 0
	for (let i = 0; i < r.length; i++) {
		const p = r[i], q = r[(i + 1) % r.length]
		a += p[0] * q[1] - q[0] * p[1]
	}
	return a / 2
}

/** Each edge's outward normal (with y down the map, a positive-area ring has its outside on the left of travel). */
function outward(r: Pt[]): Pt[] {
	const s = area(r) > 0 ? 1 : -1
	return r.map((p, i) => {
		const q = r[(i + 1) % r.length]
		const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
		return [((q[1] - p[1]) / L) * s, (-(q[0] - p[0]) / L) * s]
	})
}

/** The ring pushed out by `d` metres (in, if negative), corners mitred (and the sharpest clipped). */
function grow(r: Pt[], d: number): Pt[] {
	const n = outward(r)
	return r.map((p, i) => {
		const a = n[(i + r.length - 1) % r.length], b = n[i]
		let mx = a[0] + b[0], my = a[1] + b[1]
		const L = Math.hypot(mx, my) || 1
		mx /= L
		my /= L
		const k = d / Math.max(0.5, mx * b[0] + my * b[1])
		return [p[0] + mx * k, p[1] + my * k]
	})
}

const v3 = (p: Pt, y: number): V3 => [p[0], y, p[1]]

function faceNormal(a: V3, b: V3, c: V3): V3 {
	const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
	const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
	const n: V3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
	const L = Math.hypot(...n) || 1
	return [n[0] / L, n[1] / L, n[2] / L]
}

/** The normal of the face through a, b, c that points up. */
const upward = (a: V3, b: V3, c: V3): V3 => {
	const n = faceNormal(a, b, c)
	return n[1] < 0 ? [-n[0], -n[1], -n[2]] : n
}

/** The normal of the face through a, b, c that points away from `from`. */
const awayFrom = (from: V3, a: V3, b: V3, c: V3): V3 => {
	const n = faceNormal(a, b, c)
	const m = [(a[0] + b[0] + c[0]) / 3 - from[0], (a[1] + b[1] + c[1]) / 3 - from[1], (a[2] + b[2] + c[2]) / 3 - from[2]]
	return n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0 ? [-n[0], -n[1], -n[2]] : n
}

/** Fine lines, as pairs of points. */
class Lines {
	readonly points: number[] = []
	seg(a: V3, b: V3) {
		this.points.push(a[0], a[1], a[2], b[0], b[1], b[2])
	}
	poly(ps: V3[]) {
		for (let i = 0; i < ps.length - 1; i++) this.seg(ps[i], ps[i + 1])
	}
}

/**
 * A solid swept along a path on the roof: `profile` is its cross-section, [across, up] pairs from one side's foot
 * over the top to the other's, laid square to the path at each point. Ends are closed.
 */
function sweep(b: Builder, path: Pt[], base: number, profile: Pt[], top: string, ends: string) {
	if (path.length < 2) return
	const rows: V3[][] = path.map((p, i) => {
		const a = path[Math.max(0, i - 1)], c = path[Math.min(path.length - 1, i + 1)]
		const L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1
		const across: Pt = [-(c[1] - a[1]) / L, (c[0] - a[0]) / L]
		return profile.map(([s, h]) => [p[0] + across[0] * s, base + h, p[1] + across[1] * s] as V3)
	})
	for (let i = 0; i < rows.length - 1; i++) {
		const mid = v3([(path[i][0] + path[i + 1][0]) / 2, (path[i][1] + path[i + 1][1]) / 2], base)
		for (let j = 0; j < profile.length - 1; j++) {
			const a = rows[i][j], c = rows[i][j + 1], d = rows[i + 1][j + 1], e = rows[i + 1][j]
			b.quad(a, c, d, e, awayFrom(mid, a, c, d), top)
		}
	}
	// The ends: fans from the middle of each foot.
	for (const [row, p, q] of [[rows[0], path[0], path[1]], [rows[rows.length - 1], path[path.length - 1], path[path.length - 2]]] as const) {
		const L = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1
		const n: V3 = [(p[0] - q[0]) / L, 0, (p[1] - q[1]) / L]
		const foot = v3(p, base)
		for (let j = 0; j < row.length - 1; j++) b.tri(foot, row[j], row[j + 1], n, ends)
	}
}

/** A rounded cross-section `width` wide rising `rise`, its sides steep, in `segments` facets. */
function arch(width: number, rise: number, segments: number, steep = 0.65): Pt[] {
	const out: Pt[] = []
	for (let k = 0; k <= segments; k++) {
		const s = -width / 2 + (width * k) / segments
		out.push([s, rise * Math.pow(Math.max(0, 1 - ((2 * s) / width) ** 2), steep)])
	}
	return out
}

/** Calls `at` every `every` metres along a path, with the point and the unit direction there. */
function walk(path: Pt[], every: number, at: (p: Pt, u: Pt) => void) {
	let next = every / 2
	let done = 0
	for (let i = 0; i < path.length - 1; i++) {
		const a = path[i], b = path[i + 1]
		const L = Math.hypot(b[0] - a[0], b[1] - a[1])
		if (L < 1e-6) continue
		const u: Pt = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]
		while (next <= done + L) {
			const t = next - done
			at([a[0] + u[0] * t, a[1] + u[1] * t], u)
			next += every
		}
		done += L
	}
}

/** The glazed skylight down the middle of a roof: a white frame, a rounded glass top, glazing bars across it. */
function skylight(b: Builder, lines: Lines, path: Pt[], base: number) {
	const frame: Pt[] = [[-FRAME_W / 2, 0], [-FRAME_W / 2, FRAME_UP], [FRAME_W / 2, FRAME_UP], [FRAME_W / 2, 0]]
	const glass = arch(SKY_W, SKY_RISE, 6, 0.5)
	sweep(b, path, base, frame, SKY_FRAME, SKY_FRAME)
	sweep(b, path, base + FRAME_UP, glass, SKY_GLASS, SKY_GLASS)
	walk(path, GLAZING, (p, u) => {
		lines.poly(glass.map(([s, h]) => [p[0] - u[1] * s, base + FRAME_UP + h + 0.05, p[1] + u[0] * s] as V3))
	})
}

/** A round glass lantern on the roof at `c`: a low dome of glass on a white ring, its ribs drawn in. */
function lantern(b: Builder, lines: Lines, c: Pt, r: number, base: number) {
	const N = 24, RINGS = 5
	const ring = (rad: number, y: number) => Array.from({ length: N }, (_, k) => {
		const a = (k / N) * Math.PI * 2
		return [c[0] + Math.cos(a) * rad, y, c[1] + Math.sin(a) * rad] as V3
	})
	const centre = v3(c, base)
	const foot = ring(r + 1.8, base), rim = ring(r + 1.8, base + FRAME_UP), inner = ring(r, base + FRAME_UP)
	for (let k = 0; k < N; k++) {
		const j = (k + 1) % N
		b.quad(foot[k], foot[j], rim[j], rim[k], awayFrom(centre, foot[k], foot[j], rim[j]), SKY_FRAME)
		b.quad(rim[k], rim[j], inner[j], inner[k], [0, 1, 0], SKY_FRAME)
	}
	const dome = Array.from({ length: RINGS + 1 }, (_, i) => {
		const th = (i / RINGS) * (Math.PI / 2)
		return ring(r * Math.cos(th), base + FRAME_UP + LANTERN_RISE * Math.sin(th))
	})
	for (let i = 0; i < RINGS; i++)
		for (let k = 0; k < N; k++) {
			const j = (k + 1) % N
			const [p, q, s, t] = [dome[i][k], dome[i][j], dome[i + 1][j], dome[i + 1][k]]
			if (i === RINGS - 1) b.tri(p, q, s, awayFrom(centre, p, q, s), SKY_GLASS)
			else b.quad(p, q, s, t, awayFrom(centre, p, q, s), SKY_GLASS)
		}
	const lift = (p: V3): V3 => [c[0] + (p[0] - c[0]) * 1.01, p[1] + 0.05, c[1] + (p[2] - c[1]) * 1.01]
	for (let k = 0; k < N; k += 2) lines.poly(dome.map((rg) => lift(rg[k])))
	for (const i of [2, 4]) lines.poly([...dome[i], dome[i][0]].map(lift))
}

/** The great hall: its swelling roof with its skylights, the clerestory and end walls under it, and the porches. */
function greatHall(b: Builder, lines: Lines, plan: T1Plan, H: number) {
	const { centre, arc, hall } = plan
	if (!hall) return
	// The samples at the hall's two ends are where its end walls cut across the crescent: start one in from each.
	const i0 = hall[0] + 1, i1 = hall[1] - 1
	if (i1 - i0 < 8) return
	const mean = (get: (k: number) => number, i: number, w: number) => {
		let sum = 0, n = 0
		for (let k = Math.max(i0, i - w); k <= Math.min(i1, i + w); k++) (sum += get(k)), n++
		return sum / n
	}
	const rows: { a: number; wall: number; r0: number; r1: number }[] = []
	for (let i = i0; i <= i1; i++) {
		const wall = mean((k) => arc[k].rIn, i, 2)
		rows.push({ a: arc[i].a, wall, r0: wall - OVERHANG, r1: mean((k) => arc[k].rOut, i, 3) - BAND + 2 })
	}
	// From the eave (t = 0) it rises steeply, then levels off towards its crest along the band (t = 1).
	const rise = (t: number) => H + HALL_RISE * (1 - (1 - t) ** 3)
	const at = (row: (typeof rows)[number], t: number, lift = 0, side = 0): V3 => {
		const r = row.r0 + (row.r1 - row.r0) * t
		const a = row.a + side / r
		return [centre[0] + Math.cos(a) * r, rise(t) + lift, centre[1] + Math.sin(a) * r]
	}
	const ts = Array.from({ length: HALL_STEPS + 1 }, (_, j) => j / HALL_STEPS)
	const low = new THREE.Color(HALL_LOW), high = new THREE.Color(HALL_HIGH)
	const shade = ts.slice(1).map((t) => '#' + low.clone().lerp(high, Math.pow(t - 0.5 / HALL_STEPS, 0.8)).getHexString())

	for (let i = 0; i < rows.length - 1; i++) {
		const A = rows[i], B = rows[i + 1]
		// The roof.
		for (let j = 0; j < HALL_STEPS; j++) {
			const p = at(A, ts[j]), q = at(B, ts[j]), s = at(B, ts[j + 1]), t = at(A, ts[j + 1])
			b.quad(p, q, s, t, upward(p, q, s), shade[j])
		}
		// The clerestory: glass from the crest down to the band's roof, facing the apron.
		const top0 = at(A, 1), top1 = at(B, 1)
		const am = (A.a + B.a) / 2
		b.quad([top0[0], H + BEVEL_UP, top0[2]], [top1[0], H + BEVEL_UP, top1[2]], top1, top0, [Math.cos(am), 0, Math.sin(am)], GLASS)
		if (i % 2 === 0) lines.seg([top0[0], H + BEVEL_UP, top0[2]], top0)
		// The glazed strip along the crest, in runs with a gap of roof between.
		if (i % CREST_RUN !== CREST_RUN - 1) {
			const p = at(A, CREST[0], 0.25), q = at(B, CREST[0], 0.25), s = at(B, CREST[1], 0.25), t = at(A, CREST[1], 0.25)
			b.quad(p, q, s, t, upward(p, q, s), SKY_GLASS)
		}
	}
	// The end walls, glass, under the roof's profile.
	for (const [row, sign] of [[rows[0], -1], [rows[rows.length - 1], 1]] as const) {
		const n: V3 = [-Math.sin(row.a) * sign, 0, Math.cos(row.a) * sign]
		for (let j = 0; j < HALL_STEPS; j++) {
			const p = at(row, ts[j]), q = at(row, ts[j + 1])
			b.quad([p[0], H, p[2]], [q[0], H, q[2]], q, p, n, GLASS)
		}
	}
	// The slits running up the roof, with rounded ends, and seams between them.
	const STEPS = 8
	for (let i = 2; i < rows.length - 2; i++) {
		const row = rows[i]
		if (i % SLIT_EVERY !== Math.floor(SLIT_EVERY / 2)) {
			// A seam halfway between each two slits.
			if (i % SLIT_EVERY === 0) lines.poly(ts.map((t) => at(row, t, 0.06)))
			continue
		}
		const t = (k: number) => SLIT[0] + ((SLIT[1] - SLIT[0]) * k) / STEPS
		const left = (k: number) => at(row, t(k), 0.25, -SLIT_W / 2)
		const right = (k: number) => at(row, t(k), 0.25, SLIT_W / 2)
		for (let k = 0; k < STEPS; k++) b.quad(left(k), right(k), right(k + 1), left(k + 1), upward(left(k), right(k), right(k + 1)), SKY_GLASS)
		const cap = (SLIT_W / 2) / (row.r1 - row.r0)
		const tip0 = at(row, SLIT[0] - cap, 0.25), tip1 = at(row, SLIT[1] + cap, 0.25)
		b.tri(left(0), right(0), tip0, upward(left(0), right(0), tip0), SKY_GLASS)
		b.tri(left(STEPS), right(STEPS), tip1, upward(left(STEPS), right(STEPS), tip1), SKY_GLASS)
	}
	// The porches over the departure kerb: a glass roof sloping down from the wall on a white frame, on two posts.
	for (let i = 5; i < rows.length - 5; i += PORCH_EVERY) {
		const { a, wall } = rows[i]
		const d: Pt = [Math.cos(a), Math.sin(a)], tg: Pt = [-Math.sin(a), Math.cos(a)]
		const P = (r: number, s: number, y: number): V3 => [centre[0] + d[0] * r + tg[0] * s, y, centre[1] + d[1] * r + tg[1] * s]
		const rIn = wall + 1, rOut = wall - PORCH_OUT
		const top = [P(rIn, -PORCH_HALF, PORCH_HIGH), P(rIn, PORCH_HALF, PORCH_HIGH), P(rOut, PORCH_HALF, PORCH_LOW), P(rOut, -PORCH_HALF, PORCH_LOW)]
		const bot = top.map((p) => [p[0], p[1] - 0.8, p[2]] as V3)
		const mid = P((rIn + rOut) / 2, 0, (PORCH_LOW + PORCH_HIGH) / 2 - 0.4)
		b.quad(top[0], top[1], top[2], top[3], upward(top[0], top[1], top[2]), PORCH_FRAME)
		b.quad(bot[0], bot[1], bot[2], bot[3], [0, -1, 0], PORCH_FRAME)
		for (const [k, l] of [[1, 2], [2, 3], [3, 0]]) b.quad(bot[k], bot[l], top[l], top[k], awayFrom(mid, bot[k], bot[l], top[l]), PORCH_FRAME)
		const g = [P(rIn - 1, -PORCH_HALF + 1, PORCH_HIGH + 0.08), P(rIn - 1, PORCH_HALF - 1, PORCH_HIGH + 0.08), P(rOut + 1, PORCH_HALF - 1, PORCH_LOW + 0.08), P(rOut + 1, -PORCH_HALF + 1, PORCH_LOW + 0.08)]
		b.quad(g[0], g[1], g[2], g[3], upward(g[0], g[1], g[2]), PORCH_GLASS)
		for (const s of [-PORCH_HALF + 1, PORCH_HALF - 1]) {
			const c = P(rOut + 1, s, 0)
			const post = (dx: number, dz: number, y: number): V3 => [c[0] + dx, y, c[2] + dz]
			const corners: [number, number][] = [[-0.35, -0.35], [0.35, -0.35], [0.35, 0.35], [-0.35, 0.35]]
			for (let k = 0; k < 4; k++) {
				const [ax, az] = corners[k], [bx, bz] = corners[(k + 1) % 4]
				const lo0 = post(ax, az, 0), lo1 = post(bx, bz, 0), hi1 = post(bx, bz, PORCH_LOW - 0.8)
				b.quad(lo0, lo1, hi1, post(ax, az, PORCH_LOW - 0.8), awayFrom(post(0, 0, 0), lo0, lo1, hi1), PORCH_FRAME)
			}
		}
		// Glazing bars across its glass.
		for (let s = -PORCH_HALF + 1 + 2.8; s < PORCH_HALF - 1; s += 2.8) lines.seg(P(rIn - 1, s, PORCH_HIGH + 0.14), P(rOut + 1, s, PORCH_LOW + 0.14))
	}
}

function buildGeometry(f: Feature): { geometry: THREE.BufferGeometry; lines: Lines } | null {
	const outline = (f.g as number[][])[0]
	const plan = planT1(outline)
	const ring = ring2(outline)
	if (ring.length < 4) return null
	const H = f.h ?? 20
	const wallTop = H - EDGE_DEPTH
	const roofAt = H + BEVEL_UP
	const b = new Builder()
	const lines = new Lines()
	const normals = outward(ring)
	const eave = grow(ring, OVERHANG)
	const crown = grow(ring, -BEVEL_IN)

	// The walls: a darker ground floor, glass up to the roof edge, the soffit under its overhang, the white edge band,
	// and the rounded edge up to the roof.
	for (let i = 0; i < ring.length; i++) {
		const j = (i + 1) % ring.length
		const n: V3 = [normals[i][0], 0, normals[i][1]]
		b.quad(v3(ring[i], 0), v3(ring[j], 0), v3(ring[j], BASE_TOP), v3(ring[i], BASE_TOP), n, BASE)
		b.quad(v3(ring[i], BASE_TOP), v3(ring[j], BASE_TOP), v3(ring[j], wallTop), v3(ring[i], wallTop), n, GLASS)
		b.quad(v3(ring[i], wallTop), v3(ring[j], wallTop), v3(eave[j], wallTop), v3(eave[i], wallTop), [0, -1, 0], SOFFIT)
		b.quad(v3(eave[i], wallTop), v3(eave[j], wallTop), v3(eave[j], H), v3(eave[i], H), n, EDGE)
		const e0 = v3(eave[i], H), e1 = v3(eave[j], H), c1 = v3(crown[j], roofAt)
		b.quad(e0, e1, c1, v3(crown[i], roofAt), upward(e0, e1, c1), BEVEL)
	}
	// The mullions, evenly spaced all the way round, a hair out from the glass, and the line where the glass begins.
	let run = 0
	for (let i = 0; i < ring.length; i++) {
		const p = ring[i], q = ring[(i + 1) % ring.length], n = normals[i]
		const L = Math.hypot(q[0] - p[0], q[1] - p[1])
		const off = (s: number, y: number): V3 => [p[0] + ((q[0] - p[0]) * s) / L + n[0] * 0.08, y, p[1] + ((q[1] - p[1]) * s) / L + n[1] * 0.08]
		for (let s = (MULLION - (run % MULLION)) % MULLION; s < L; s += MULLION) lines.seg(off(s, BASE_TOP), off(s, wallTop))
		lines.seg(off(0, BASE_TOP), off(L, BASE_TOP))
		lines.seg(off(0, (BASE_TOP + wallTop) / 2), off(L, (BASE_TOP + wallTop) / 2))
		run += L
	}

	// The roof proper, inside the rounded edge.
	const contour = crown.map((p) => new THREE.Vector2(p[0], p[1]))
	for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, [])) b.tri(v3(crown[i], roofAt), v3(crown[j], roofAt), v3(crown[k], roofAt), [0, 1, 0], ROOF)

	const { centre, arc } = plan
	// The airside band: its skylight down the middle, the crescent's length, to a lantern short of each end; and
	// seams across its roof either side of it.
	if (arc.length > 12) {
		const mid = arc.map((s) => s.rOut - BAND / 2)
		const smooth = mid.map((_, i) => {
			let sum = 0, n = 0
			for (let k = Math.max(0, i - 3); k <= Math.min(mid.length - 1, i + 3); k++) (sum += mid[k]), n++
			return sum / n
		})
		const path: Pt[] = []
		for (let i = 6; i < arc.length - 6; i += 2) path.push([centre[0] + Math.cos(arc[i].a) * smooth[i], centre[1] + Math.sin(arc[i].a) * smooth[i]])
		skylight(b, lines, path, roofAt)
		for (const end of [path[0], path[path.length - 1]]) lantern(b, lines, end, (BAND / 2) * LANTERN, roofAt)
		for (let i = 8; i < arc.length - 8; i += Math.max(1, Math.round(SEAM / 6))) {
			const { a, rOut } = arc[i]
			const d: Pt = [Math.cos(a), Math.sin(a)]
			const P = (r: number): V3 => [centre[0] + d[0] * r, roofAt + 0.04, centre[1] + d[1] * r]
			lines.seg(P(rOut - BAND + BEVEL_IN + 1), P(smooth[i] - FRAME_W / 2))
			lines.seg(P(smooth[i] + FRAME_W / 2), P(rOut - BEVEL_IN - 1))
		}
	}
	// Each pier: its skylight from the band out to a lantern near its tip, and seams across its roof.
	for (const p of plan.piers) {
		const reach = Math.hypot(p.tip[0] - p.root[0], p.tip[1] - p.root[1]) - p.half
		const from: Pt = [p.root[0] - p.u[0] * (BAND / 2), p.root[1] - p.u[1] * (BAND / 2)]
		const to: Pt = [p.root[0] + p.u[0] * reach, p.root[1] + p.u[1] * reach]
		skylight(b, lines, [from, to], roofAt)
		lantern(b, lines, to, p.half * LANTERN, roofAt)
		const across: Pt = [-p.u[1], p.u[0]]
		walk([p.root, to], SEAM, (c) => {
			const P = (s: number): V3 => [c[0] + across[0] * s, roofAt + 0.04, c[1] + across[1] * s]
			const w = p.half - BEVEL_IN - 1
			lines.seg(P(-w), P(-FRAME_W / 2))
			lines.seg(P(FRAME_W / 2), P(w))
		})
	}

	greatHall(b, lines, plan, H)
	return { geometry: b.geometry(), lines }
}

/** Terminal 1 in `material` (the other buildings'), or null if the map has no Terminal 1. */
export function terminal1(map: MapData, material: THREE.Material): LinedMesh | null {
	const f = map.features.find(isTerminal1)
	const built = f && buildGeometry(f)
	return built ? new LinedMesh(built.geometry, material, { ink: [0.42, 0.72], detail: { points: built.lines.points, color: INK } }) : null
}
