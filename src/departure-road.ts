// The departure road at Terminal 1 built up off the ground from its plan (departure-road-plan.ts), the way the
// illustration draws its viaducts (references/icn_bird_view.png): a grey deck on a pale concrete slab with a white
// parapet down each edge, on rows of round piers under cap beams; the pavement along the kerb and the island between
// the two roads paler than the roads; long glass canopies down the island along the terminal; the ramps sloping
// down to the ground at its ends. Lit like every other building, its edges inked; close in, its lanes' white lines
// drawn as fine lines (lined-mesh.ts).
import * as THREE from 'three'
import { Builder } from './buildings.ts'
import { departureRoadPlan, type Ribbon, SLAB, type Station } from './departure-road-plan.ts'
import { LinedMesh } from './lined-mesh.ts'
import type { MapData } from './map-data.ts'

const ROAD = '#8f9593'
const WALK = '#c9ccc5'
const FASCIA = '#d9dcd6'
const PARAPET = '#f1f3ef'
const SOFFIT = '#a9b0b0'
const PIER = '#ced2cd'
const CANOPY_GLASS = '#88a9b3'
const CANOPY_FRAME = '#dfe6e6'
const LANE = '#f6f6ef'

/** The parapets: how high and how thick. */
const PARAPET_H = 1
const PARAPET_T = 0.4
/** The piers: one row every so far along, about one every so far across, how thick, and their cap beams' depth
 * and width. */
const PIER_GAP = 30
const PIER_ACROSS = 11
const PIER_R = 0.8
const CAP_DEPTH = 1.1
const CAP_WIDTH = 1.8
/** A lane's width, and the dashes between lanes: drawn, then left out. */
const LANE_W = 3.5
const DASH = 3
const GAP = 6
/** The canopies down the island: how high their roofs, how thick, how far in from the island's edges, how many
 * cross-sections each one spans and how many between them, and their posts' spacing (in cross-sections) and size. */
const CANOPY_UP = 4.6
const CANOPY_T = 0.45
const CANOPY_IN = 0.9
const CANOPY_RUN = 12
const CANOPY_GAP = 2
const CANOPY_POST_EVERY = 4
const CANOPY_POST = 0.35

type V3 = [number, number, number]

const at = (st: Station, off: number, y: number): V3 => [st.p[0] + st.n[0] * off, y, st.p[1] + st.n[1] * off]
const under = (st: Station) => Math.max(0, st.y - SLAB)
/** The normal of the triangle a, b, c, turned to face `toward`. */
function facing(a: V3, b: V3, c: V3, toward: V3): V3 {
	const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
	let n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
	const L = Math.hypot(...n) || 1
	n = [n[0] / L, n[1] / L, n[2] / L]
	return n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0 ? [-n[0], -n[1], -n[2]] : n
}
/** A four-sided face that may have narrowed to a point at one end: a quad, or the triangle left of it. */
function face(b: Builder, p0: V3, p1: V3, p2: V3, p3: V3, toward: V3, color: string) {
	const near = (a: V3, c: V3) => Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]) < 0.02
	if (near(p0, p1)) b.tri(p1, p2, p3, facing(p1, p2, p3, toward), color)
	else if (near(p2, p3)) b.tri(p0, p1, p2, facing(p0, p1, p2, toward), color)
	else b.quad(p0, p1, p2, p3, facing(p0, p1, p2, toward), color)
}

/** A ribbon's deck: its surface zone by zone, its slab's edges and underside, its parapets and ends. */
function deck(b: Builder, r: Ribbon) {
	const S = r.stations
	const last = (st: Station) => st.cuts.length - 1
	for (let i = 0; i < S.length - 1; i++) {
		const a = S[i], c = S[i + 1]
		const across: V3 = [(a.n[0] + c.n[0]) / 2, 0, (a.n[1] + c.n[1]) / 2]
		for (let z = 0; z < r.zones.length; z++) {
			if (a.cuts[z + 1] - a.cuts[z] < 0.02 && c.cuts[z + 1] - c.cuts[z] < 0.02) continue
			face(b, at(a, a.cuts[z], a.y), at(a, a.cuts[z + 1], a.y), at(c, c.cuts[z + 1], c.y), at(c, c.cuts[z], c.y), [0, 1, 0], r.zones[z] === 'road' ? ROAD : WALK)
		}
		// The underside, where the slab is off the ground.
		if (under(a) > 0.05 || under(c) > 0.05)
			face(b, at(a, a.cuts[0], under(a)), at(a, a.cuts[last(a)], under(a)), at(c, c.cuts[last(c)], under(c)), at(c, c.cuts[0], under(c)), [0, -1, 0], SOFFIT)
		// Each edge: the slab's side, and a parapet on it.
		for (const e of [0, 1] as const) {
			const sign = e ? 1 : -1
			const out: V3 = [across[0] * sign, 0, across[2] * sign]
			const ka = e ? last(a) : 0, kc = e ? last(c) : 0
			const [oa, oc] = [a.cuts[ka], c.cuts[kc]]
			face(b, at(a, oa, under(a)), at(c, oc, under(c)), at(c, oc, c.y), at(a, oa, a.y), out, FASCIA)
			if (!(a.parapet[e] && c.parapet[e])) continue
			const [ia, ic] = [oa - sign * PARAPET_T, oc - sign * PARAPET_T]
			const [ua, uc] = [a.y + PARAPET_H, c.y + PARAPET_H]
			face(b, at(a, oa, a.y), at(c, oc, c.y), at(c, oc, uc), at(a, oa, ua), out, PARAPET)
			face(b, at(a, oa, ua), at(c, oc, uc), at(c, ic, uc), at(a, ia, ua), [0, 1, 0], PARAPET)
			face(b, at(a, ia, ua), at(c, ic, uc), at(c, ic, c.y), at(a, ia, a.y), [-out[0], 0, -out[2]], PARAPET)
			// Its ends, where it starts or stops.
			for (const [st, prev, dir, end] of [[a, S[i - 1], -1, 0], [c, S[i + 2], 1, 1]] as [Station, Station | undefined, number, 0 | 1][]) {
				if (prev ? prev.parapet[e] : r.open[end]) continue
				const o = st.cuts[e ? last(st) : 0], inner = o - sign * PARAPET_T
				const along: V3 = [(c.p[0] - a.p[0]) * dir, 0, (c.p[1] - a.p[1]) * dir]
				face(b, at(st, o, st.y), at(st, inner, st.y), at(st, inner, st.y + PARAPET_H), at(st, o, st.y + PARAPET_H), along, PARAPET)
			}
		}
	}
	// The ribbon's two ends, where they stand above the ground and it does not carry on into another.
	for (const [st, next, e] of [[S[0], S[1], 0], [S[S.length - 1], S[S.length - 2], 1]] as [Station, Station, 0 | 1][]) {
		if (st.y < 0.05 || r.open[e]) continue
		const away: V3 = [st.p[0] - next.p[0], 0, st.p[1] - next.p[1]]
		face(b, at(st, st.cuts[0], under(st)), at(st, st.cuts[last(st)], under(st)), at(st, st.cuts[last(st)], st.y), at(st, st.cuts[0], st.y), away, FASCIA)
	}
}

/** A box between two points along a ribbon's way, from `y0` to `y1`, `half` wide either side of the line between
 * them: its sides and bottom (its top is under the slab). */
function beam(b: Builder, p: V3, q: V3, half: number, y0: number, y1: number, color: string) {
	const d = [q[0] - p[0], q[2] - p[2]], L = Math.hypot(d[0], d[1]) || 1
	const w = [(-d[1] / L) * half, (d[0] / L) * half]
	const c = (pt: V3, s: number, y: number): V3 => [pt[0] + w[0] * s, y, pt[2] + w[1] * s]
	const mid: V3 = [(p[0] + q[0]) / 2, (y0 + y1) / 2, (p[2] + q[2]) / 2]
	const out = (a: V3, b2: V3, c2: V3) => facing(a, b2, c2, [(a[0] + c2[0]) / 2 - mid[0], (a[1] + c2[1]) / 2 - mid[1], (a[2] + c2[2]) / 2 - mid[2]])
	const quads: V3[][] = [
		[c(p, -1, y0), c(q, -1, y0), c(q, -1, y1), c(p, -1, y1)],
		[c(p, 1, y0), c(q, 1, y0), c(q, 1, y1), c(p, 1, y1)],
		[c(p, -1, y0), c(p, 1, y0), c(p, 1, y1), c(p, -1, y1)],
		[c(q, -1, y0), c(q, 1, y0), c(q, 1, y1), c(q, -1, y1)],
		[c(p, -1, y0), c(q, -1, y0), c(q, 1, y0), c(p, 1, y0)],
	]
	for (const [a, b2, c2, d2] of quads) b.quad(a, b2, c2, d2, out(a, b2, c2), color)
}

/** A round pier (eight-sided) from the ground up to `top`. */
function pier(b: Builder, x: number, z: number, top: number) {
	const N = 8
	for (let k = 0; k < N; k++) {
		const a0 = (k / N) * Math.PI * 2, a1 = ((k + 1) / N) * Math.PI * 2
		const p: V3 = [x + Math.cos(a0) * PIER_R, 0, z + Math.sin(a0) * PIER_R], q: V3 = [x + Math.cos(a1) * PIER_R, 0, z + Math.sin(a1) * PIER_R]
		const am = (a0 + a1) / 2
		b.quad(p, q, [q[0], top, q[2]], [p[0], top, p[2]], [Math.cos(am), 0, Math.sin(am)], PIER)
	}
}

/** The piers under a ribbon: a row every `PIER_GAP` metres where its underside is well off the ground, each a cap
 * beam across under the slab on round piers. */
function piers(b: Builder, r: Ribbon) {
	const S = r.stations
	let run = PIER_GAP / 2
	for (let i = 1; i < S.length - 1; i++) {
		run += Math.hypot(S[i].p[0] - S[i - 1].p[0], S[i].p[1] - S[i - 1].p[1])
		if (run < PIER_GAP) continue
		const st = S[i]
		const top = under(st)
		if (top - CAP_DEPTH < 1.5) continue
		run = 0
		const lo = st.cuts[0], hi = st.cuts[st.cuts.length - 1]
		const count = Math.max(1, Math.round((hi - lo) / PIER_ACROSS))
		beam(b, at(st, lo + 0.8, 0), at(st, hi - 0.8, 0), CAP_WIDTH / 2, top - CAP_DEPTH, top, PIER)
		for (let k = 0; k < count; k++) {
			const off = count === 1 ? (lo + hi) / 2 : lo + 2.5 + ((hi - lo - 5) * k) / (count - 1)
			const p = at(st, off, 0)
			pier(b, p[0], p[2], top - CAP_DEPTH)
		}
	}
}

/** The white lines on a ribbon's roads: a solid line down each edge, dashed lines between the lanes. */
function lanes(lines: number[], r: Ribbon) {
	const S = r.stations
	let s = 0
	for (let i = 0; i < S.length - 1; i++) {
		const a = S[i], c = S[i + 1]
		const step = Math.hypot(c.p[0] - a.p[0], c.p[1] - a.p[1])
		const dashed = (s % (DASH + GAP)) < DASH
		s += step
		const seg = (oa: number, oc: number) => {
			const p = at(a, oa, a.y + 0.05), q = at(c, oc, c.y + 0.05)
			lines.push(...p, ...q)
		}
		r.zones.forEach((zone, z) => {
			if (zone !== 'road') return
			const [a0, a1, c0, c1] = [a.cuts[z], a.cuts[z + 1], c.cuts[z], c.cuts[z + 1]]
			if (a1 - a0 < 2 || c1 - c0 < 2) return
			seg(a0 + 0.3, c0 + 0.3)
			seg(a1 - 0.3, c1 - 0.3)
			const n = Math.round((Math.min(a1 - a0, c1 - c0) - 0.6) / LANE_W)
			if (n >= 2 && dashed) for (let k = 1; k < n; k++) seg(a0 + ((a1 - a0) * k) / n, c0 + ((c1 - c0) * k) / n)
		})
	}
}

/** The glass canopies down the island between the roads, along the stretch where the deck reaches the terminal. */
function canopies(b: Builder, r: Ribbon) {
	const S = r.stations
	const island = r.zones.findIndex((z, k) => z === 'walk' && k > 0)
	if (island < 0) return
	const along = (st: Station) => !st.parapet[0] && st.cuts[island + 1] - st.cuts[island] > CANOPY_IN * 2 + 2
	for (let i = 0; i < S.length; ) {
		if (!along(S[i])) {
			i++
			continue
		}
		let j = i
		while (j + 1 < S.length && j - i < CANOPY_RUN && along(S[j + 1])) j++
		if (j - i >= 3) {
			const run = S.slice(i, j + 1)
			const y = (st: Station) => st.y + CANOPY_UP
			for (let k = 0; k < run.length - 1; k++) {
				const a = run[k], c = run[k + 1]
				const [a0, a1, c0, c1] = [a.cuts[island] + CANOPY_IN, a.cuts[island + 1] - CANOPY_IN, c.cuts[island] + CANOPY_IN, c.cuts[island + 1] - CANOPY_IN]
				face(b, at(a, a0, y(a) + CANOPY_T), at(a, a1, y(a) + CANOPY_T), at(c, c1, y(c) + CANOPY_T), at(c, c0, y(c) + CANOPY_T), [0, 1, 0], CANOPY_GLASS)
				face(b, at(a, a0, y(a)), at(a, a1, y(a)), at(c, c1, y(c)), at(c, c0, y(c)), [0, -1, 0], CANOPY_FRAME)
				for (const [oa, oc, sign] of [[a0, c0, -1], [a1, c1, 1]] as [number, number, number][])
					face(b, at(a, oa, y(a)), at(c, oc, y(c)), at(c, oc, y(c) + CANOPY_T), at(a, oa, y(a) + CANOPY_T), [a.n[0] * sign, 0, a.n[1] * sign], CANOPY_FRAME)
			}
			for (const [st, nb] of [[run[0], run[1]], [run[run.length - 1], run[run.length - 2]]] as [Station, Station][]) {
				const o0 = st.cuts[island] + CANOPY_IN, o1 = st.cuts[island + 1] - CANOPY_IN
				face(b, at(st, o0, y(st)), at(st, o1, y(st)), at(st, o1, y(st) + CANOPY_T), at(st, o0, y(st) + CANOPY_T), [st.p[0] - nb.p[0], 0, st.p[1] - nb.p[1]], CANOPY_FRAME)
			}
			for (let k = 1; k < run.length - 1; k += CANOPY_POST_EVERY) {
				const st = run[k]
				const mid = (st.cuts[island] + st.cuts[island + 1]) / 2
				const p = at(st, mid, 0)
				const d: V3 = [run[k + 1].p[0] - st.p[0], 0, run[k + 1].p[1] - st.p[1]]
				const L = Math.hypot(d[0], d[2]) || 1
				const half = CANOPY_POST / 2
				beam(b, [p[0] - (d[0] / L) * half, 0, p[2] - (d[2] / L) * half], [p[0] + (d[0] / L) * half, 0, p[2] + (d[2] / L) * half], half, st.y, y(st), CANOPY_FRAME)
			}
		}
		i = j + 1 + CANOPY_GAP
	}
}

/** The departure road in `material` (the buildings'), or null if the map has none. */
export function departureRoad(map: MapData, material: THREE.Material): LinedMesh | null {
	const plan = departureRoadPlan(map.features)
	if (!plan) return null
	const b = new Builder()
	const lines: number[] = []
	for (const r of plan.ribbons) {
		deck(b, r)
		piers(b, r)
		lanes(lines, r)
	}
	for (const r of plan.ribbons) if (r.zones.length === 4) canopies(b, r)
	return new LinedMesh(b.geometry(), material, { ink: [0.55, 0.8], detail: { points: lines, color: LANE } })
}
