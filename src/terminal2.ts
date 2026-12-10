// Terminal 2 drawn in the illustration's manner, as Terminal 1 is (terminal1.ts), after the architects' rendering
// of the finished building (references/icn_terminal_2-1.jpg) and, for how it really looks, the aerial photograph of
// its first phase (icn_terminal_2.jpg, before the piers round the landside were built), on the footprint the map
// gives (its parts found by terminal2-plan.ts). Glass curtain walls on a darker ground floor under a white eave
// band, and over everything one roof, smooth and rounded at its eaves (shell.ts). Over the main hall it stands a
// storey higher, a long cushion of blue-grey steel crossed by seams bay by bay, a row of dark solar panels down its
// middle and two rows of round roof lights either side; the mint roofs of the piers out across the apron sweep up
// onto it from both ends as wings, lying over the steel, reaching in a third of its length along its airside face
// and curving back to its landside corners, a pale lip along their edge. Those piers have a pale glazed strip down
// their middles and at their tips white fritted glass in a triangle opening towards the tip; the piers round the
// landside are roofed in the hall's steel, their tips holding glazed courts. Out of their walls the fixed links to
// their gates (terminal2-gates.ts), in the same glass, band and steel. Lit like every other building, its creases
// inked and, close in, its mullions, seams and glazing bars drawn as fine lines (lined-mesh.ts).
import type * as THREE from 'three'
import { Builder } from './buildings.ts'
import { LinedMesh } from './lined-mesh.ts'
import type { MapData } from './map-data.ts'
import { buildShell, grow, inside, outward, type Pt, ringOf, shellOver } from './shell.ts'
import { T2_LINK } from './terminal2-gates.ts'
import { isTerminal2, planT2, type T2Hall, type T2Pier } from './terminal2-plan.ts'

// The palette: blue-grey steel, mint, white trim and frit, blue-green glass, blue-grey ink.
const STEEL = '#a3b5c5'
const MINT = '#93cbbd'
const LIP = '#d3ebe3'
const STRIP = '#d6ece5'
const FRIT = '#e9f1ee'
const COURT_GLASS = '#3f5f6e'
const SOLAR = '#2d3b51'
const ROOF_LIGHT = '#3a4c64'
const EDGE = '#e6efec'
const SOFFIT = '#3a4a54'
const GLASS = '#55788a'
const BASE = '#6f7b80'
const INK = '#2c3e48'

/** The walls: the ground floor's top, the eave's height (the piers'; the hall's is higher by its rise) and how
 * deep its white band is, and how far the roof overhangs them. */
const BASE_TOP = 5
const EAVE = 18
const EDGE_DEPTH = 2.5
const OVERHANG = 3
/** The roof's section, by how far in from the eave: its rounded edge (how high, over how far), and the gentle crown
 * of a pier. */
const ROUND_UP = 2.8
const ROUND_IN = 9
const CROWN_UP = 1.4
const CROWN_IN = 24
/** The hall's roof: how much higher it stands, and how much more it arches along its middle; how far past its
 * landside face it comes down to the piers'. Towards the piers out across the apron it comes down too, under the
 * wings, over this far: from an edge that runs out past its airside face and at each end sweeps round (over this
 * share of its length) to this share of its landside depth past its middle line. */
const HALL_UP = 10
const ARCH = 3
const LAND_FALL = 40
const FOOT = 45
const FOOT_REACH = 0.22
const FOOT_BACK = 0.15
/** The wings over it: their edge meets its airside face this share of its length in from each end, and its
 * landside face this share; they lie this much over the steel, and their lip is this wide. */
const WING_AIR = 0.36
const WING_LAND = 0.04
const WING_UP = 1.8
const WING_LIP = 3
/** The hall's bays (seam to seam), its solar panels (one a bay: how far in from the seams, and from where to where
 * across, in metres from its middle line, landside positive) and its round roof lights (how big, and how far out
 * as shares of its airside and landside depths). */
const BAY = 27
const SOLAR_IN = 3.5
const SOLAR_ACROSS: [number, number] = [-16, 8]
const LIGHT_R = 1.7
const LIGHT_ROWS = [-0.55, 0.6]
/** The glazed strip down a pier: its half-width, and where it starts past the hall. */
const STRIP_HALF = 4
const STRIP_FROM = 10
/** A tip's fritted triangle: how far back from the tip its apex is, and the roof's rim left round it. */
const TIP_BACK = 60
const RIM = 3.5
/** The plain roof left between a pier's strip and the court at its tip. */
const COURT_GAP = 8
/** A fixed link's white band under its roof, and its mullions apart. */
const LINK_BAND = 1.2
const LINK_MULLION = 3
/** Fine lines: mullions on the walls, seams across the piers' roofs, glazing bars across the strips, the frit's
 * lattice, apart. */
const MULLION = 7.5
const SEAM = 16
const GLAZING = 4.5
const LATTICE = 5

type V3 = [number, number, number]

const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1]
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** The nearest point on a line to `p`: how far, and how far along the line. */
function toLine(line: Pt[], p: Pt): { d: number; s: number } {
	let best = Infinity, along = 0, run = 0
	for (let i = 1; i < line.length; i++) {
		const a = line[i - 1], b = line[i]
		const ex = b[0] - a[0], ey = b[1] - a[1]
		const L = Math.hypot(ex, ey)
		const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / (L * L))) : 0
		const d = Math.hypot(p[0] - a[0] - ex * t, p[1] - a[1] - ey * t)
		if (d < best) (best = d), (along = run + L * t)
		run += L
	}
	return { d: best, s: along }
}

function lengthOf(line: Pt[]) {
	let L = 0
	for (let i = 1; i < line.length; i++) L += dist(line[i - 1], line[i])
	return L
}

/** The part of a line from `s0` to `s1` metres along it. */
function slice(line: Pt[], s0: number, s1: number): Pt[] {
	const out: Pt[] = []
	let run = 0
	const at = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
	for (let i = 1; i < line.length; i++) {
		const a = line[i - 1], b = line[i], L = dist(a, b)
		if (run + L >= s0 && run <= s1) {
			if (!out.length) out.push(at(a, b, L ? Math.max(0, (s0 - run) / L) : 0))
			out.push(at(a, b, L ? Math.min(1, (s1 - run) / L) : 1))
		}
		run += L
	}
	return out
}

/** The point `s` metres along a line, and the unit direction there. */
function pointAt(line: Pt[], s: number): { p: Pt; u: Pt } {
	let run = 0
	for (let i = 1; i < line.length; i++) {
		const a = line[i - 1], b = line[i], L = dist(a, b)
		if (run + L >= s || i === line.length - 1) {
			const t = L ? Math.max(0, Math.min(1, (s - run) / L)) : 0
			return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], u: [(b[0] - a[0]) / (L || 1), (b[1] - a[1]) / (L || 1)] }
		}
		run += L
	}
	return { p: line[0], u: [1, 0] }
}

/** How far inside a ring a point is (negative outside). */
function signedIn(ring: Pt[], p: Pt) {
	let d = Infinity
	for (let i = 0; i < ring.length; i++) {
		const a = ring[i], b = ring[(i + 1) % ring.length]
		const ex = b[0] - a[0], ey = b[1] - a[1]
		const L2 = ex * ex + ey * ey || 1
		const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / L2))
		d = Math.min(d, Math.hypot(p[0] - a[0] - ex * t, p[1] - a[1] - ey * t))
	}
	return inside(ring, p) ? d : -d
}

const smoothstep = (a: number, b: number, x: number) => {
	const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
	return t * t * (3 - 2 * t)
}

/** The roof's section: its height over the eave at `d` metres in from it, and its slope there (a rounded edge, then
 * a crown that levels off where a pier's middle is). */
function section(d: number): [number, number] {
	const r = Math.min(1, d / ROUND_IN)
	const c = Math.min(1, d / CROWN_IN)
	const h = ROUND_UP * (1 - (1 - r) ** 3) + CROWN_UP * c * c * (3 - 2 * c)
	const slope = ((3 * ROUND_UP) / ROUND_IN) * (1 - r) ** 2 + (d < CROWN_IN ? (6 * CROWN_UP * c * (1 - c)) / CROWN_IN : 0)
	return [h, slope]
}

/**
 * The hall's roof in its own frame (s along it, v across, landside positive): where the wings' edge over it is (it
 * is steel on the landside of that), and how much higher than the piers' it stands at a point.
 */
function hallRoof(hall: T2Hall) {
	const { origin, along, toLand, ends, air, land } = hall
	const frame = (p: Pt): [number, number] => {
		const x = p[0] - origin[0], y = p[1] - origin[1]
		return [x * along[0] + y * along[1], x * toLand[0] + y * toLand[1]]
	}
	const length = ends[1] - ends[0]
	// Where its rise gives out towards the airside piers: past the airside face along most of it; at each end
	// sweeping round to past the middle line.
	const foot = (s: number) => {
		const reach = FOOT_REACH * length
		const k = Math.max(smoothstep(ends[0] + reach, ends[0], s), smoothstep(ends[1] - reach, ends[1], s))
		return -air - 20 + (air + 20 + FOOT_BACK * land) * k
	}
	// The wings' edge: out past the airside face in the middle; from a third of the way in, sweeping back to past
	// the landside face (and past where the hall comes down to the landside piers) at the ends.
	const edge = (s: number) => {
		const e = Math.min(s - ends[0], ends[1] - s)
		return -air - 20 + (air + land + 20 + OVERHANG + LAND_FALL + 20) * smoothstep(WING_AIR * length, WING_LAND * length, e)
	}
	const up = (s: number, v: number) => {
		const rise = HALL_UP + ARCH * Math.max(0, 1 - (v / land) ** 2)
		const wing = WING_UP * smoothstep(0, WING_LIP, edge(s) - v)
		return (rise * smoothstep(0, FOOT, v - foot(s)) + wing) * (1 - smoothstep(land + OVERHANG + 2, land + OVERHANG + 2 + LAND_FALL, v))
	}
	const lift = (p: Pt): [number, number, number] => {
		const [s, v] = frame(p)
		// Its slope, by differences half a metre apart, turned back from the hall's frame to the map's.
		const ds = up(s + 0.5, v) - up(s - 0.5, v), dv = up(s, v + 0.5) - up(s, v - 0.5)
		return [up(s, v), ds * along[0] + dv * toLand[0], ds * along[1] + dv * toLand[1]]
	}
	/** Is the hall's roof at its full height at s, v, and its steel clear of the wings? */
	const full = (s: number, v: number) => up(s, v) >= HALL_UP - 0.01 && v - edge(s) > 6
	const point = (s: number, v: number): Pt => [origin[0] + along[0] * s + toLand[0] * v, origin[1] + along[1] * s + toLand[1] * v]
	return { frame, edge, lift, full, point }
}

/** A pier's parts on the roof: its glazed strip, and its tip (a fritted triangle, or its court). */
interface PierRoof {
	pier: T2Pier
	reach: number
	/** How far along it its roof is plain, before its tip's glazing (the frit, or the court). */
	plain: number
	strip: Pt[]
	tip: { at: Pt; u: Pt; half: number } | null
	/** How far from its middle line it reaches, and the box that holds it. */
	width: number
	box: [number, number, number, number]
}

function pierRoof(pier: T2Pier, ring: Pt[], near: (v: Pt) => T2Pier): PierRoof {
	const reach = lengthOf(pier.spine)
	const plain = pier.court ? Math.min(...pier.court.map((v) => toLine(pier.spine, v).s)) - COURT_GAP : reach - TIP_BACK
	const strip = slice(pier.spine, STRIP_FROM, Math.max(STRIP_FROM + 1, pier.court ? plain : plain + 8))
	let tip: PierRoof['tip'] = null
	if (!pier.court) {
		const { u } = pointAt(pier.spine, reach - 10)
		tip = { at: pier.spine[pier.spine.length - 1], u, half: Math.max(...pier.half.slice(-6)) }
	}
	// As far out as the outline's corners on its side of where it leaves the hall and nearer it than the others.
	let width = Math.max(...pier.half)
	for (const v of ring) if (dot(pier.cut.n, v) >= pier.cut.c && near(v) === pier) width = Math.max(width, toLine(pier.spine, v).d)
	width += OVERHANG + 6
	const xs = pier.spine.map((p) => p[0]), ys = pier.spine.map((p) => p[1])
	const box: PierRoof['box'] = [Math.min(...xs) - width, Math.min(...ys) - width, Math.max(...xs) + width, Math.max(...ys) + width]
	return { pier, reach, plain, strip, tip, width, box }
}

/** Is `p` near this pier's middle line (on its side of where it leaves the hall, give or take)? */
const onPier = (r: PierRoof, p: Pt) =>
	p[0] >= r.box[0] && p[1] >= r.box[1] && p[0] <= r.box[2] && p[1] <= r.box[3] && dot(r.pier.cut.n, p) >= r.pier.cut.c - 6 && toLine(r.pier.spine, p).d < r.width

/** Lines across a region in two directions (a diamond lattice), clipped to where `f` is positive, a hair above the
 * roof. */
function lattice(points: number[], f: (p: Pt) => number, centre: Pt, u: Pt, size: number, height: (p: Pt) => number) {
	for (const ang of [Math.PI / 3, -Math.PI / 3]) {
		const c = Math.cos(ang), s = Math.sin(ang)
		const d: Pt = [u[0] * c - u[1] * s, u[0] * s + u[1] * c]
		const n: Pt = [-d[1], d[0]]
		for (let off = -size; off <= size; off += LATTICE) {
			let prev: Pt | null = null
			for (let t = -size; t <= size; t += 1) {
				const p: Pt = [centre[0] + n[0] * off + d[0] * t, centre[1] + n[1] * off + d[1] * t]
				const ok = f(p) > 0.15
				if (ok && prev) points.push(prev[0], height(prev) + 0.1, prev[1], p[0], height(p) + 0.1, p[1])
				prev = ok ? p : null
			}
		}
	}
}

/** A fixed link out to a gate: the darker ground floor, glass, the white band and a steel roof, as the piers are. */
function link(b: Builder, seg: (a: V3, c: V3) => void, ring: Pt[], h: number) {
	const normals = outward(ring)
	const v3 = (p: Pt, y: number): V3 => [p[0], y, p[1]]
	for (let i = 0; i < ring.length; i++) {
		const p = ring[i], q = ring[(i + 1) % ring.length], nn = normals[i]
		const n: V3 = [nn[0], 0, nn[1]]
		for (const [z0, z1, color] of [[0, BASE_TOP, BASE], [BASE_TOP, h - LINK_BAND, GLASS], [h - LINK_BAND, h, EDGE]] as const)
			b.quad(v3(p, z0), v3(q, z0), v3(q, z1), v3(p, z1), n, color)
		const L = dist(p, q)
		const off = (s: number, y: number): V3 => [p[0] + ((q[0] - p[0]) * s) / L + nn[0] * 0.08, y, p[1] + ((q[1] - p[1]) * s) / L + nn[1] * 0.08]
		for (let s = LINK_MULLION / 2; s < L; s += LINK_MULLION) seg(off(s, BASE_TOP), off(s, h - LINK_BAND))
		seg(off(0, BASE_TOP), off(L, BASE_TOP))
	}
	for (let i = 1; i < ring.length - 1; i++) b.tri(v3(ring[0], h), v3(ring[i], h), v3(ring[i + 1], h), [0, 1, 0], STEEL)
}

/** Terminal 2 in `material` (the other buildings'), or null if the map has no Terminal 2. */
export function terminal2(map: MapData, material: THREE.Material): LinedMesh | null {
	const f = map.features.find(isTerminal2)
	if (!f) return null
	const plan = planT2(f.g as number[][])
	const { ring } = plan
	if (ring.length < 4 || !plan.piers.length || plan.hall.spine.length < 2) return null
	const b = new Builder()
	const lines: number[] = []
	const seg = (a: V3, c: V3) => lines.push(a[0], a[1], a[2], c[0], c[1], c[2])
	const hall = hallRoof(plan.hall)

	// The walls: a darker ground floor, glass up to the eave (higher round the hall), the soffit under the overhang
	// and the white band; cut every few metres so their top follows the eave.
	const normals = outward(ring)
	const eave = grow(ring, OVERHANG)
	const v3 = (p: Pt, y: number): V3 => [p[0], y, p[1]]
	const eaveAt = (p: Pt) => EAVE + hall.lift(p)[0]
	const lerp = (a: Pt, c: Pt, t: number): Pt => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]
	let run = 0
	for (let i = 0; i < ring.length; i++) {
		const j = (i + 1) % ring.length
		const n: V3 = [normals[i][0], 0, normals[i][1]]
		const L = dist(ring[i], ring[j])
		const pieces = Math.max(1, Math.ceil(L / 4))
		for (let k = 0; k < pieces; k++) {
			const [t0, t1] = [k / pieces, (k + 1) / pieces]
			const [w0, w1] = [lerp(ring[i], ring[j], t0), lerp(ring[i], ring[j], t1)]
			const [e0, e1] = [lerp(eave[i], eave[j], t0), lerp(eave[i], eave[j], t1)]
			const [h0, h1] = [eaveAt(e0), eaveAt(e1)]
			const [g0, g1] = [h0 - EDGE_DEPTH, h1 - EDGE_DEPTH]
			b.quad(v3(w0, 0), v3(w1, 0), v3(w1, BASE_TOP), v3(w0, BASE_TOP), n, BASE)
			b.quad(v3(w0, BASE_TOP), v3(w1, BASE_TOP), v3(w1, g1), v3(w0, g0), n, GLASS)
			b.quad(v3(w0, g0), v3(w1, g1), v3(e1, g1), v3(e0, g0), [0, -1, 0], SOFFIT)
			// The band reaches a hair over the roof's edge, so no light shows between them where the eave curves.
			b.quad(v3(e0, g0), v3(e1, g1), v3(e1, h1 + 0.1), v3(e0, h0 + 0.1), n, EDGE)
		}
		// The mullions, evenly spaced all the way round, a hair out from the glass, and the floors' lines.
		const p = ring[i], q = ring[j], nn = normals[i]
		const off = (s: number, y: number): V3 => [p[0] + ((q[0] - p[0]) * s) / L + nn[0] * 0.08, y, p[1] + ((q[1] - p[1]) * s) / L + nn[1] * 0.08]
		const top = (s: number) => eaveAt(lerp(eave[i], eave[j], s / L)) - EDGE_DEPTH
		for (let s = (MULLION - (run % MULLION)) % MULLION; s < L; s += MULLION) seg(off(s, BASE_TOP), off(s, top(s)))
		seg(off(0, BASE_TOP), off(L, BASE_TOP))
		seg(off(0, (BASE_TOP + EAVE - EDGE_DEPTH) / 2), off(L, (BASE_TOP + EAVE - EDGE_DEPTH) / 2))
		run += L
	}

	// The roof, over the eave's outline.
	const shell = shellOver(eave, { eave: EAVE, rise: 0, reach: 1, power: 1, soften: 8, curve: section, lift: hall.lift })
	const height = (p: Pt) => shell.height(p)
	const nearestPier = (v: Pt) => plan.piers.reduce((best, q) => (toLine(q.spine, v).d < toLine(best.spine, v).d ? q : best))
	const piers = plan.piers.map((p) => pierRoof(p, ring, nearestPier))
	// Which pier's middle line a point is near, looked up by the 4 m square it is in (the edge of that is well
	// outside the roof); whether it is past where the pier leaves the hall, exactly.
	const near = new Map<number, PierRoof | null>()
	const pierAt = (p: Pt) => {
		const key = Math.floor(p[0] / 4) * 65536 + Math.floor(p[1] / 4)
		let r = near.get(key)
		if (r === undefined) {
			const c: Pt = [(Math.floor(p[0] / 4) + 0.5) * 4, (Math.floor(p[1] / 4) + 0.5) * 4]
			near.set(key, (r = piers.find((q) => onPier(q, c)) ?? piers.find((q) => onPier(q, p)) ?? null))
		}
		return r && dot(r.pier.cut.n, p) >= r.pier.cut.c ? r : undefined
	}

	// The steel: the hall's roof (on the landside of the wings' edge) and the landside piers'; and the wings' lip.
	const steel = (p: Pt) => {
		const r = pierAt(p)
		if (r) return r.pier.side === 'land' ? 10 : -10
		const [s, v] = hall.frame(p)
		return Math.max(-10, Math.min(10, v - hall.edge(s)))
	}
	const overLip = (p: Pt) => {
		const r = pierAt(p)
		if (r) return r.pier.side === 'land' ? -10 : 10
		const [s, v] = hall.frame(p)
		return Math.max(-10, Math.min(10, hall.edge(s) - v - WING_LIP))
	}
	// What is glazed on the piers, each as a field positive inside it.
	const stripField = (r: PierRoof, p: Pt) => STRIP_HALF - toLine(r.strip, p).d
	const tipField = (r: PierRoof, p: Pt) => {
		if (!r.tip) return -Infinity
		const { at, u, half } = r.tip
		const back = (at[0] - p[0]) * u[0] + (at[1] - p[1]) * u[1]
		const across = Math.abs((p[0] - at[0]) * u[1] - (p[1] - at[1]) * u[0])
		return Math.min(shell.inset(p) - RIM, ((TIP_BACK - back) * (half + OVERHANG + 4)) / TIP_BACK - across)
	}
	const courtField = (r: PierRoof, p: Pt) => (r.pier.court ? signedIn(r.pier.court, p) : -Infinity)
	type Glass = [number, string]
	const glassAt = (p: Pt): Glass => {
		const r = pierAt(p)
		if (!r) return [-10, STEEL]
		const all: Glass[] = [[stripField(r, p), STRIP], [tipField(r, p), FRIT], [courtField(r, p), COURT_GLASS]]
		return all.reduce((best, g) => (g[0] > best[0] ? g : best))
	}
	buildShell(b, eave, shell, 5, {
		color: (p, [isSteel, isOver, isGlass]) => (isGlass ? glassAt(p)[1] : isSteel ? STEEL : isOver ? MINT : LIP),
		fields: [steel, overLip, (p) => glassAt(p)[0]],
		cuts: plan.piers.map((p) => p.cut),
		lines,
	})

	// Laid on the hall's roof, a hand's breadth above it: patches following its curve.
	const patch = (corner: (a: number, c: number) => Pt, n: number, m: number, color: string) => {
		const top = (p: Pt): V3 => [p[0], height(p) + 0.2, p[1]]
		for (let i = 0; i < n; i++)
			for (let j = 0; j < m; j++) {
				const [p, q, r, s] = [corner(i / n, j / m), corner((i + 1) / n, j / m), corner((i + 1) / n, (j + 1) / m), corner(i / n, (j + 1) / m)]
				if (dist(p, q) > 1e-3) b.triSmooth(top(p), top(q), top(r), shell.normal(p), shell.normal(q), shell.normal(r), color)
				if (dist(r, s) > 1e-3) b.triSmooth(top(p), top(r), top(s), shell.normal(p), shell.normal(r), shell.normal(s), color)
			}
	}
	const { ends, air, land } = plan.hall
	const bays = Math.floor((ends[1] - ends[0]) / BAY)
	const first = (ends[0] + ends[1]) / 2 - (bays * BAY) / 2
	for (let k = 0; k <= bays; k++) {
		const s = first + k * BAY
		// The seam: across from its airside eave to its landside eave, over the wings as well as the steel (but not
		// over the wings' lip).
		let prev: Pt | null = null
		for (let v = -air - OVERHANG - 2; v <= land + OVERHANG + 2; v += 1) {
			const p = hall.point(s, v)
			const lip = Math.abs(hall.edge(s) - v - WING_LIP / 2) < WING_LIP / 2 + 0.6
			const ok = shell.inset(p) > 1 && !lip && !pierAt(p)
			if (ok && prev) seg([prev[0], height(prev) + 0.08, prev[1]], [p[0], height(p) + 0.08, p[1]])
			prev = ok ? p : null
		}
		if (k === bays) break
		// The bay's solar panel, where the roof is at its full height all over it.
		const [s0, s1] = [s + SOLAR_IN, s + BAY - SOLAR_IN]
		const [v0, v1] = SOLAR_ACROSS
		if ([s0, s1].every((x) => [v0, v1].every((y) => hall.full(x, y))))
			patch((a, c) => hall.point(s0 + (s1 - s0) * a, v0 + (v1 - v0) * c), 6, 6, SOLAR)
		// Its round roof lights.
		for (const share of LIGHT_ROWS) {
			const v = share * (share < 0 ? air : land), mid = s + BAY / 2
			if (!hall.full(mid, v)) continue
			const c = hall.point(mid, v)
			patch((a, r) => {
				const ang = a * Math.PI * 2, rad = LIGHT_R * (1 - r)
				return [c[0] + Math.cos(ang) * rad, c[1] + Math.sin(ang) * rad]
			}, 12, 1, ROOF_LIGHT)
		}
	}

	// Fine lines on the piers' roofs: glazing bars across each strip, seams across either side of it, the frit's
	// and the courts' lattices.
	const on = (p: Pt, lift = 0.1): V3 => [p[0], height(p) + lift, p[1]]
	const across = (c: Pt, u: Pt, s0: number, s1: number) => {
		const n: Pt = [-u[1], u[0]]
		let prev: Pt | null = null
		for (let s = s0; s <= s1 + 1e-6; s += Math.max(0.5, (s1 - s0) / 6)) {
			const p: Pt = [c[0] + n[0] * s, c[1] + n[1] * s]
			if (prev) seg(on(prev), on(p))
			prev = p
		}
	}
	for (const r of piers) {
		const L = lengthOf(r.strip)
		for (let s = GLAZING / 2; s < L; s += GLAZING) {
			const { p, u } = pointAt(r.strip, s)
			across(p, u, -STRIP_HALF, STRIP_HALF)
		}
		for (let s = SEAM; s < r.plain; s += SEAM) {
			const { p, u } = pointAt(r.pier.spine, s)
			const n: Pt = [-u[1], u[0]]
			for (const side of [-1, 1]) {
				// Out from the strip to just short of the eave.
				let w = STRIP_HALF + 0.5
				while (shell.inset([p[0] + n[0] * side * (w + 1), p[1] + n[1] * side * (w + 1)]) > 1.5 && w < 60) w += 1
				if (side < 0) across(p, u, -w, -STRIP_HALF - 0.5)
				else across(p, u, STRIP_HALF + 0.5, w)
			}
		}
		if (r.tip) lattice(lines, (p) => tipField(r, p), r.tip.at, r.tip.u, TIP_BACK + 10, height)
		if (r.pier.court) {
			const c = r.pier.court
			const mid: Pt = [c.reduce((s, p) => s + p[0], 0) / c.length, c.reduce((s, p) => s + p[1], 0) / c.length]
			lattice(lines, (p) => courtField(r, p), mid, [1, 0], 40, height)
		}
	}
	// The fixed links out to the gates round the landside.
	for (const f of map.features) if (f.k === 'building' && f.kind === T2_LINK) link(b, seg, ringOf((f.g as number[][])[0]), f.h ?? EAVE / 2)
	return new LinedMesh(b.geometry(), material, { ink: [0.45, 0.72], crease: 40, smooth: true, detail: { points: lines, color: INK } })
}

export { isTerminal2 }
