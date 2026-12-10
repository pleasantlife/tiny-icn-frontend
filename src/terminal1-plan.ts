// Terminal 1 read from its footprint, the way the building is put together (references/terminal1.jpg): a crescent
// whose convex side faces the apron, two straight piers off that side, and the crescent's thick middle, the great
// hall, roofed with a row of barrel vaults that run across it. The map has only the outline (one OSM polygon, no
// parts), so the parts are found from its shape:
//   piers     two long straight edges facing each other a pier's width apart;
//   crescent  a circle fitted to the rest of the outline, and along it, ray by ray from its centre, how far in the
//             landside face and how far out the airside face are;
//   hall      where the crescent is much deeper than the airside band that runs its whole length.
// Pure geometry, no three.js, so it can be checked on its own.
import type { Feature } from './map-data.ts'

export type Pt = [number, number]

/** Is this the feature for Terminal 1? */
export const isTerminal1 = (f: Feature) => f.k === 'building' && f.kind === 'terminal' && /제1여객터미널/.test(f.name ?? '')

export interface Pier {
	root: Pt
	tip: Pt
	/** The outline's vertices that are this pier's (its sides past the root, and its end), by index. */
	vertices: Set<number>
	/** Unit vector from root to tip. */
	u: Pt
	half: number
}

export interface ArcSample {
	a: number
	/** Distances from the centre to the landside face and to the airside face. */
	rIn: number
	rOut: number
}

export interface T1Plan {
	piers: Pier[]
	centre: Pt
	arc: ArcSample[]
	/** The run of `arc` (first and last index) under the hall's vaults. */
	hall: [number, number] | null
}

/** How deep the airside band is, the part along the whole crescent roofed like the piers, metres. */
export const BAND = 52

const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]]
const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1]
const len = (a: Pt) => Math.hypot(a[0], a[1])

function points(ring: number[]): Pt[] {
	const out: Pt[] = []
	for (let i = 0; i < ring.length; i += 2) out.push([ring[i], ring[i + 1]])
	if (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop()
	return out
}

/** Where a ray from `o` along unit `d` crosses the ring, as distances along it, nearest first. */
export function crossings(ring: Pt[], o: Pt, d: Pt): number[] {
	const out: number[] = []
	for (let i = 0; i < ring.length; i++) {
		const a = ring[i], b = ring[(i + 1) % ring.length]
		const e = sub(b, a)
		const den = d[0] * e[1] - d[1] * e[0]
		if (Math.abs(den) < 1e-9) continue
		const w = sub(a, o)
		const t = (w[0] * e[1] - w[1] * e[0]) / den
		const s = (w[0] * d[1] - w[1] * d[0]) / den
		if (t > 0 && s >= 0 && s < 1) out.push(t)
	}
	return out.sort((x, y) => x - y)
}

function centroid(ring: Pt[]): Pt {
	let a = 0, x = 0, y = 0
	for (let i = 0; i < ring.length; i++) {
		const p = ring[i], q = ring[(i + 1) % ring.length]
		const c = p[0] * q[1] - q[0] * p[1]
		a += c
		x += (p[0] + q[0]) * c
		y += (p[1] + q[1]) * c
	}
	return [x / (3 * a), y / (3 * a)]
}

/** The circle through a set of points, by least squares. */
function fitCircle(pts: Pt[]): [Pt, number] {
	let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, sz = 0
	for (const [x, y] of pts) {
		const z = x * x + y * y
		sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sxz += x * z; syz += y * z; sz += z
	}
	const M = [[sxx, sxy, sx, sxz], [sxy, syy, sy, syz], [sx, sy, pts.length, sz]]
	for (let i = 0; i < 3; i++) for (let k = i + 1; k < 3; k++) {
		const f = M[k][i] / M[i][i]
		for (let j = i; j < 4; j++) M[k][j] -= f * M[i][j]
	}
	const s = [0, 0, 0]
	for (let i = 2; i >= 0; i--) {
		let v = M[i][3]
		for (let j = i + 1; j < 3; j++) v -= M[i][j] * s[j]
		s[i] = v / M[i][i]
	}
	const c: Pt = [s[0] / 2, s[1] / 2]
	return [c, Math.sqrt(s[2] + c[0] * c[0] + c[1] * c[1])]
}

/** The convex hull of a set of points (monotone chain). */
function hull(pts: Pt[]): Pt[] {
	const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
	const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
	const lower: Pt[] = [], upper: Pt[] = []
	for (const q of p) {
		while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop()
		lower.push(q)
	}
	for (const q of p.reverse()) {
		while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop()
		upper.push(q)
	}
	return lower.slice(0, -1).concat(upper.slice(0, -1))
}

/** Two long straight edges running opposite ways a pier's width apart: a pier between them. */
function findPiers(ring: Pt[]): Pier[] {
	const mid = centroid(ring)
	const n = ring.length
	const edges = ring.map((a, i) => {
		const b = ring[(i + 1) % n]
		const L = len(sub(b, a))
		return { i, a, b, L, u: [(b[0] - a[0]) / L, (b[1] - a[1]) / L] as Pt }
	}).filter((e) => e.L > 100)
	const piers: Pier[] = []
	for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++) {
		const A = edges[i], B = edges[j]
		if (dot(A.u, B.u) > -0.98) continue
		const half = Math.abs(dot(sub(B.a, A.a), [-A.u[1], A.u[0]])) / 2
		if (half < 10 || half > 40) continue
		// Each edge's end nearer the middle of the building is where the pier leaves it.
		const innerA = len(sub(A.a, mid)) < len(sub(A.b, mid)) ? A.a : A.b
		const innerB = len(sub(B.a, mid)) < len(sub(B.b, mid)) ? B.a : B.b
		const outerA = innerA === A.a ? A.b : A.a
		const root: Pt = [(innerA[0] + innerB[0]) / 2, (innerA[1] + innerB[1]) / 2]
		const u0 = sub(outerA, innerA)
		const u: Pt = [u0[0] / len(u0), u0[1] / len(u0)]
		const reach = crossings(ring, root, u)[0] ?? len(u0)
		// Its vertices: those along the outline from one side's far end round the tip to the other side's, the
		// shorter way round (the other way is the rest of the building).
		const run = (from: number, to: number) => {
			const out = new Set<number>()
			for (let k = from; k !== to; k = (k + 1) % n) out.add(k)
			out.add(to)
			return out
		}
		const one = run((A.i + 1) % n, B.i), other = run((B.i + 1) % n, A.i)
		const vertices = one.size < other.size ? one : other
		piers.push({ root, tip: [root[0] + u[0] * reach, root[1] + u[1] * reach], u, half, vertices })
	}
	return piers
}

/** Whether a point is in a pier, past where it leaves the crescent (a pier may widen a little towards its tip). */
function inPier(p: Pt, piers: Pier[]) {
	return piers.some((q) => {
		const t = dot(sub(p, q.root), q.u)
		const s = Math.abs(dot(sub(p, q.root), [-q.u[1], q.u[0]]))
		return t > 2 && s < q.half + 10
	})
}

export function planT1(outline: number[]): T1Plan {
	const ring = points(outline)
	const piers = findPiers(ring)
	const rest = ring.filter((_, i) => !piers.some((q) => q.vertices.has(i)))
	// The crescent's centre: the circle of its airside face, the convex one, which the outline's hull follows
	// (the landside face is hollow, and deeper in the hall than along the wings, so it is left out).
	const [centre] = fitCircle(hull(rest))
	// The crescent's span of directions from the centre, unwrapped about its middle.
	const mean = Math.atan2(...(rest.reduce((s, p) => [s[0] + p[1] - centre[1], s[1] + p[0] - centre[0]], [0, 0]) as [number, number]))
	const rel = (p: Pt) => {
		const a = Math.atan2(p[1] - centre[1], p[0] - centre[0]) - mean
		return Math.atan2(Math.sin(a), Math.cos(a))
	}
	const lo = Math.min(...rest.map(rel)), hi = Math.max(...rest.map(rel))
	const radius = rest.reduce((s, p) => s + len(sub(p, centre)), 0) / rest.length
	const step = 6 / radius
	const arc: ArcSample[] = []
	for (let r = lo + step / 2; r < hi; r += step) {
		const a = mean + r
		const d: Pt = [Math.cos(a), Math.sin(a)]
		// Where the ray crosses the crescent's own faces, not a pier's sides.
		const t = crossings(ring, centre, d).filter((x) => !inPier([centre[0] + d[0] * x, centre[1] + d[1] * x], piers))
		if (!t.length) continue
		// The outermost stretch of the ray inside the outline: past the end of the hall a ray can cross the hall,
		// leave it through its end wall and only then come into the wing; the wing is the crescent there. A ray that
		// runs on into a pier never crosses the airside face: that is filled in from either side below.
		if (t.length === 1) arc.push({ a, rIn: t[0], rOut: NaN })
		else arc.push({ a, rIn: t[t.length - 2], rOut: t[t.length - 1] })
	}
	for (let i = 0; i < arc.length; i++) {
		if (!Number.isNaN(arc[i].rOut)) continue
		let j = i
		while (j < arc.length && Number.isNaN(arc[j].rOut)) j++
		const before = arc[i - 1]?.rOut ?? arc[j]?.rOut
		const after = arc[j]?.rOut ?? before
		for (let k = i; k < j; k++) arc[k].rOut = before + ((after - before) * (k - i + 1)) / (j - i + 1)
		i = j
	}
	// The hall: the longest run where the crescent is much deeper than its airside band.
	let hall: [number, number] | null = null
	for (let i = 0; i < arc.length; i++) {
		if (arc[i].rOut - arc[i].rIn < BAND + 60) continue
		let j = i
		while (j + 1 < arc.length && arc[j + 1].rOut - arc[j + 1].rIn >= BAND + 60) j++
		if (!hall || j - i > hall[1] - hall[0]) hall = [i, j]
		i = j
	}
	return { piers, centre, arc, hall }
}
