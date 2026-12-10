// Terminal 2 read from its footprint, the way the building is put together (references/icn_terminal_2-1.jpg): a
// broad main hall facing the landside, and off its two ends four piers, two reaching out across the apron and two
// wrapping back round the landside (the latest, whose tips hold glazed courts, the outline's holes). The map has
// only the outline (one OSM polygon with its holes, no parts), so the parts are found from its shape: from each
// point along the outline a ray goes straight in, and where it meets the far side square on, the midpoint between
// is a point on the middle line of whatever the two sides bound, as wide as the ray is long. The narrow ones run
// down the piers' middles; the wide ones down the hall's. Pure geometry, no three.js, so it can be checked on its
// own.
import type { Feature } from './map-data.ts'

export type Pt = [number, number]

/** Is this the feature for Terminal 2? */
export const isTerminal2 = (f: Feature) => f.k === 'building' && f.kind === 'terminal' && /제2여객터미널/.test(f.name ?? '')

export interface T2Pier {
	/** Out across the apron, or back round the landside. */
	side: 'air' | 'land'
	/** Its middle line, from where it leaves the hall to the outline at its tip, and its half-width along it. */
	spine: Pt[]
	half: number[]
	/** The line across where it leaves the hall (points p where n·p = c), n pointing out along the pier. */
	cut: { n: Pt; c: number }
	/** The glazed court at its tip (one of the outline's holes), if it has one. */
	court: Pt[] | null
}

export interface T2Plan {
	ring: Pt[]
	holes: Pt[][]
	piers: T2Pier[]
	hall: T2Hall
}

export interface T2Hall {
	/** Its middle line, along its length, and its half-depth along it. */
	spine: Pt[]
	half: number[]
	/** Its own frame: a point on its middle line, the way along it, and the way across it towards the landside. */
	origin: Pt
	along: Pt
	toLand: Pt
	/** How far along (from `origin`) its two end walls are, and how far across its airside and landside faces are
	 * (the landside's furthest out). */
	ends: [number, number]
	air: number
	land: number
}

/** The outline is sampled this often, metres. */
const STEP = 2
/** Wider than this (half-width, metres) is the hall; narrower, a pier. */
const HALL_HALF = 42
/** Middle points nearer than this are on the same middle line. */
const LINK = 7
/** A middle line is binned and averaged over this length, metres. */
const BIN = 8

const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]]
const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1]
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])

function points(ring: number[]): Pt[] {
	const out: Pt[] = []
	for (let i = 0; i < ring.length; i += 2) out.push([ring[i], ring[i + 1]])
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

/** Each edge's inward normal. */
function inward(r: Pt[]): Pt[] {
	const s = area(r) > 0 ? -1 : 1
	return r.map((p, i) => {
		const q = r[(i + 1) % r.length]
		const L = dist(p, q) || 1
		return [((q[1] - p[1]) / L) * s, (-(q[0] - p[0]) / L) * s]
	})
}

/** The first edge a ray from `o` along unit `d` meets, and how far. */
export function hit(ring: Pt[], o: Pt, d: Pt, skip: number): { t: number; edge: number } {
	let best = Infinity, edge = -1
	for (let i = 0; i < ring.length; i++) {
		if (i === skip) continue
		const a = ring[i], e = sub(ring[(i + 1) % ring.length], a)
		const den = d[0] * e[1] - d[1] * e[0]
		if (Math.abs(den) < 1e-9) continue
		const w = sub(a, o)
		const t = (w[0] * e[1] - w[1] * e[0]) / den
		const s = (w[0] * d[1] - w[1] * d[0]) / den
		if (t > 0.01 && s >= 0 && s <= 1 && t < best) (best = t), (edge = i)
	}
	return { t: best, edge }
}

interface Mid {
	p: Pt
	half: number
}

/** The middle points: from every few metres along the outline, straight in to where the far side faces back. */
function middles(ring: Pt[]): Mid[] {
	const n = inward(ring)
	const out: Mid[] = []
	for (let i = 0; i < ring.length; i++) {
		const a = ring[i], b = ring[(i + 1) % ring.length]
		const L = dist(a, b)
		for (let s = STEP / 2; s < L; s += STEP) {
			const o: Pt = [a[0] + ((b[0] - a[0]) * s) / L, a[1] + ((b[1] - a[1]) * s) / L]
			const h = hit(ring, o, n[i], i)
			if (h.edge < 0 || h.t < 4 || dot(n[i], n[h.edge]) > -0.85) continue
			out.push({ p: [o[0] + (n[i][0] * h.t) / 2, o[1] + (n[i][1] * h.t) / 2], half: h.t / 2 })
		}
	}
	return out
}

/** Groups of points, each linked to the next within `LINK`. */
function groups(ms: Mid[]): Mid[][] {
	const parent = ms.map((_, i) => i)
	const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])))
	for (let i = 0; i < ms.length; i++)
		for (let j = i + 1; j < ms.length; j++) if (dist(ms[i].p, ms[j].p) < LINK) parent[find(i)] = find(j)
	const by = new Map<number, Mid[]>()
	ms.forEach((m, i) => {
		const r = find(i)
		const g = by.get(r)
		if (g) g.push(m)
		else by.set(r, [m])
	})
	return [...by.values()]
}

/** A group of middle points as one line from end to end, binned, averaged and smoothed: from the point furthest
 * from where it starts, by the shortest way through the group (it may bend). */
function lineOf(ms: Mid[]): { spine: Pt[]; half: number[] } {
	const far = (from: Pt) => ms.reduce((best, m) => (dist(m.p, from) > dist(best.p, from) ? m : best), ms[0])
	const start = far(far(ms[0].p).p)
	// The distance of each point from `start` through the group (Dijkstra over links).
	const d = ms.map((m) => (m === start ? 0 : Infinity))
	const done = ms.map(() => false)
	for (let k = 0; k < ms.length; k++) {
		let i = -1
		for (let j = 0; j < ms.length; j++) if (!done[j] && (i < 0 || d[j] < d[i])) i = j
		if (i < 0 || d[i] === Infinity) break
		done[i] = true
		for (let j = 0; j < ms.length; j++) {
			if (done[j]) continue
			const l = dist(ms[i].p, ms[j].p)
			if (l < LINK && d[i] + l < d[j]) d[j] = d[i] + l
		}
	}
	const bins: { x: number; y: number; h: number; n: number }[] = []
	ms.forEach((m, i) => {
		if (d[i] === Infinity) return
		const k = Math.floor(d[i] / BIN)
		while (bins.length <= k) bins.push({ x: 0, y: 0, h: 0, n: 0 })
		bins[k].x += m.p[0]
		bins[k].y += m.p[1]
		bins[k].h += m.half
		bins[k].n++
	})
	const raw = bins.filter((b) => b.n).map((b) => ({ p: [b.x / b.n, b.y / b.n] as Pt, h: b.h / b.n }))
	const spine = raw.map((_, i) => {
		let x = 0, y = 0, n = 0
		for (let k = Math.max(0, i - 2); k <= Math.min(raw.length - 1, i + 2); k++) (x += raw[k].p[0]), (y += raw[k].p[1]), n++
		return [x / n, y / n] as Pt
	})
	return { spine, half: raw.map((r) => r.h) }
}

function lengthOf(line: Pt[]) {
	let L = 0
	for (let i = 1; i < line.length; i++) L += dist(line[i - 1], line[i])
	return L
}

/** Terminal 2's parts from its rings (the outline first, then its holes). */
export function planT2(rings: number[][]): T2Plan {
	const ring = points(rings[0])
	const holes = rings.slice(1).map(points).filter((h) => h.length >= 3)
	const ms = middles(ring)

	// The hall: the wide middle points, as one line along it.
	const wide = groups(ms.filter((m) => m.half >= HALL_HALF)).sort((a, b) => b.length - a.length)[0] ?? []
	const line = wide.length > 4 ? lineOf(wide) : { spine: [ring[0], ring[1]], half: [0, 0] }
	const hallMid: Pt = line.spine[Math.floor(line.spine.length / 2)]
	const hall = { spine: line.spine.length > 1 ? line.spine : [], half: line.half }

	// The piers: each long group of narrow middle points, from its end nearer the hall to its tip.
	const piers: T2Pier[] = []
	for (const g of groups(ms.filter((m) => m.half < HALL_HALF))) {
		if (g.length < 20) continue
		let { spine, half } = lineOf(g)
		if (lengthOf(spine) < 120) continue
		const nearest = (p: Pt) => Math.min(...(hall.spine.length ? hall.spine : [hallMid]).map((q) => dist(p, q)))
		if (nearest(spine[0]) > nearest(spine[spine.length - 1])) (spine = spine.reverse()), (half = half.reverse())
		// Out to the outline at the tip, straight on from the line's last stretch.
		const a = spine[Math.max(0, spine.length - 4)], b = spine[spine.length - 1]
		const L = dist(a, b) || 1
		const u: Pt = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]
		const h = hit(ring, b, u, -1)
		if (h.edge >= 0) {
			spine.push([b[0] + u[0] * h.t, b[1] + u[1] * h.t])
			half.push(half[half.length - 1])
		}
		// The cut across where it leaves the hall, square to its first stretch.
		const r0 = spine[0], r1 = spine[Math.min(3, spine.length - 1)]
		const R = dist(r0, r1) || 1
		const n: Pt = [(r1[0] - r0[0]) / R, (r1[1] - r0[1]) / R]
		// Its court: a hole near its tip.
		const tip = spine[spine.length - 1]
		const court = holes.find((hole) => hole.some((p) => dist(p, tip) < 60)) ?? null
		piers.push({ side: 'air', spine, half, cut: { n, c: dot(n, r0) }, court })
	}

	// The hall's frame: along the line through its middle line's ends; across, towards the side the piers with
	// courts reach out to (the landside).
	const a = line.spine[0], z = line.spine[line.spine.length - 1]
	const L = dist(a, z) || 1
	const along: Pt = [(z[0] - a[0]) / L, (z[1] - a[1]) / L]
	const across = (p: Pt) => along[0] * (p[1] - a[1]) - along[1] * (p[0] - a[0])
	const landward = piers.filter((p) => p.court).reduce((sum, p) => sum + Math.sign(across(p.spine[p.spine.length - 1])), 0)
	const sign = landward < 0 ? -1 : 1
	const toLand: Pt = [-along[1] * sign, along[0] * sign]
	for (const p of piers) p.side = across(p.spine[p.spine.length - 1]) * sign > 0 ? 'land' : 'air'
	const mid: Pt = [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2]
	const sMid = L / 2
	const back = hit(ring, mid, [-along[0], -along[1]], -1).t, on = hit(ring, mid, along, -1).t
	const ends: [number, number] = [sMid - (isFinite(back) ? back : sMid), sMid + (isFinite(on) ? on : sMid)]
	const air = hit(ring, mid, [-toLand[0], -toLand[1]], -1).t
	// The landside face, by rays out from the middle line all along it (clear of the piers at its ends).
	let land = 0
	for (let s = ends[0] + 80; s <= ends[1] - 80; s += 10) {
		const t = hit(ring, [a[0] + along[0] * s, a[1] + along[1] * s], toLand, -1).t
		if (isFinite(t)) land = Math.max(land, t)
	}
	return { ring, holes, piers, hall: { ...hall, origin: a, along, toLand, ends, air: isFinite(air) ? air : 0, land } }
}
