// The concourse (탑승동) read from its footprint, the way the building is put together (references/icn_concourse.webp):
// one long straight building with rounded ends, and in its middle the hall, much wider. The map has only the outline
// (one OSM polygon), so the parts are found from its shape: the long axis from its longest side; along it, every two
// metres, how far the outline reaches to either side; the wings where that is the building's usual width, and the
// hall where corners stand well out from the wings' sides.
// The map also lacks what stands against it, so that is made here as map features, to be drawn and shadowed like
// the rest: at each gate a fixed link out of the wall and a boarding bridge from it to the front door of an aircraft
// on the gate's stand; against the hall, on the side away from Terminal 1, the apron control tower; and at the head
// of the stands, between them and in front of the aircraft at the gates, the tall floodlight masts that light them
// at night (references/icn_concourse_night.png).
// Pure geometry, no three.js, so it can be checked on its own.
import { angleToTrack } from './geo.ts'
import type { Feature } from './map-data.ts'

export type Pt = [number, number]

/** A stretch of the building: from t0 to t1 along it, and from s0 to s1 across it. */
export interface Span {
	t0: number
	t1: number
	s0: number
	s1: number
}

export interface ConcoursePlan {
	/**
	 * Unit vectors along the building (pointing east of north) and across it (to the right of that: towards
	 * Terminal 1). A map point is t·u + s·n.
	 */
	u: Pt
	n: Pt
	/** The wings: their two straight sides, and the tips of the rounded ends, each a half circle. */
	wing: Span
	/** Where the hall stands out from the wings. */
	hall: Span | null
}

/** A feature made here: a map feature but for what the map gives each one as it is loaded. */
export type Part = Omit<Feature, 'i' | 'box'>

/** The fixed links' kind and height; the tower's kind, the radius of the footprint it shadows, and its height. */
export const LINK = 'concourse-link'
export const LINK_HEIGHT = 9
export const TOWER = 'concourse-tower'
export const TOWER_RADIUS = 7
export const TOWER_HEIGHT = 47.5
/** The boarding bridges made here, marked so that their windows can be lit with the concourse's. */
export const BRIDGE = 'concourse-bridge'
/**
 * The apron's floodlight masts: their kind and height (their lamps just clear of the roofs, as in the photograph);
 * how far out from the walls they may stand, best first (the noses of the aircraft at the gates stop 20–45 m out);
 * and at most how far either side of a stand.
 */
export const MAST = 'concourse-mast'
export const MAST_HEIGHT = 30
const MAST_OUT = [12, 15, 9, 18, 6]
const MAST_REACH = 45
/** How far the door a bridge reaches is behind an aircraft's stand point (its nose wheel) and out from its centreline. */
const DOOR_BACK = 1
const DOOR_OUT = 4.2

export const isConcourse = (f: Feature) => f.k === 'building' && f.kind === 'terminal' && /탑승동/.test(f.name ?? '')
/** Made here, and drawn with the concourse rather than raised from its outline. */
export const isConcoursePart = (f: Feature) => f.k === 'building' && (f.kind === LINK || f.kind === TOWER || f.kind === MAST)

const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1]
const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]

export const toMap = (p: ConcoursePlan, t: number, s: number): Pt => [p.u[0] * t + p.n[0] * s, p.u[1] * t + p.n[1] * s]
export const toPlan = (p: ConcoursePlan, q: Pt): Pt => [dot(q, p.u), dot(q, p.n)]

function points(ring: number[]): Pt[] {
	const out: Pt[] = []
	for (let i = 0; i < ring.length; i += 2) out.push([ring[i], ring[i + 1]])
	if (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop()
	return out
}

export function planConcourse(outline: number[]): ConcoursePlan | null {
	const ring = points(outline)
	if (ring.length < 4) return null
	let u: Pt = [1, 0], longest = 0
	for (let i = 0; i < ring.length; i++) {
		const a = ring[i], b = ring[(i + 1) % ring.length]
		const L = Math.hypot(b[0] - a[0], b[1] - a[1])
		if (L > longest) [longest, u] = [L, [(b[0] - a[0]) / L, (b[1] - a[1]) / L]]
	}
	if (angleToTrack(Math.atan2(u[1], u[0])) >= 180) u = [-u[0], -u[1]]
	// With y down the map, u turned clockwise on the screen: its right.
	const n: Pt = [-u[1], u[0]]
	const T = ring.map((p) => dot(p, u)), S = ring.map((p) => dot(p, n))
	const tMin = Math.min(...T), tMax = Math.max(...T)

	// How far the outline reaches either side, every two metres along.
	const rows: { s0: number; s1: number }[] = []
	for (let t = tMin + 1; t < tMax; t += 2) {
		const xs: number[] = []
		for (let i = 0; i < ring.length; i++) {
			const j = (i + 1) % ring.length
			if ((T[i] - t) * (T[j] - t) < 0) xs.push(S[i] + ((t - T[i]) / (T[j] - T[i])) * (S[j] - S[i]))
		}
		if (xs.length >= 2) rows.push({ s0: Math.min(...xs), s1: Math.max(...xs) })
	}
	if (rows.length < 20) return null
	// Most of its length is wing.
	const width = median(rows.map((r) => r.s1 - r.s0))
	const usual = rows.filter((r) => Math.abs(r.s1 - r.s0 - width) < 2)
	const wing: Span = { t0: tMin, t1: tMax, s0: median(usual.map((r) => r.s0)), s1: median(usual.map((r) => r.s1)) }

	const out = ring.map((_, i) => i).filter((i) => S[i] < wing.s0 - 4 || S[i] > wing.s1 + 4)
	const hall: Span | null = out.length >= 4
		? {
				t0: Math.min(...out.map((i) => T[i])),
				t1: Math.max(...out.map((i) => T[i])),
				s0: Math.min(wing.s0, ...out.map((i) => S[i])),
				s1: Math.max(wing.s1, ...out.map((i) => S[i])),
			}
		: null
	return { u, n, wing, hall }
}

/** The nearest point of a ring's edges to `p`, and how far it is. */
function nearestOn(ring: Pt[], p: Pt): { q: Pt; d: number } {
	let best = { q: ring[0], d: Infinity }
	for (let i = 0; i < ring.length; i++) {
		const a = ring[i], b = ring[(i + 1) % ring.length]
		const ex = b[0] - a[0], ey = b[1] - a[1]
		const k = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / (ex * ex + ey * ey || 1)))
		const q: Pt = [a[0] + ex * k, a[1] + ey * k]
		const d = Math.hypot(p[0] - q[0], p[1] - q[1])
		if (d < best.d) best = { q, d }
	}
	return best
}

const flat = (pts: Pt[]) => pts.flatMap((p) => p)

/** How far `p` is from a line of points. */
function fromLine(g: number[], p: Pt): number {
	let d = Infinity
	for (let i = 0; i < g.length - 2; i += 2) {
		const ex = g[i + 2] - g[i], ey = g[i + 3] - g[i + 1]
		const k = Math.max(0, Math.min(1, ((p[0] - g[i]) * ex + (p[1] - g[i + 1]) * ey) / (ex * ex + ey * ey || 1)))
		d = Math.min(d, Math.hypot(p[0] - g[i] - ex * k, p[1] - g[i + 1] - ey * k))
	}
	return d
}

/** Whether `p` is inside a ring. */
function inside(ring: Pt[], p: Pt): boolean {
	let c = false
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [xi, yi] = ring[i], [xj, yj] = ring[j]
		if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c
	}
	return c
}

/**
 * The floodlight masts down either side, at the head of the stands: between the building and the noses of the
 * aircraft at its gates, where nothing taxies, one between each two stands and one past each end of a row (or two
 * where stands are far apart). Each keeps clear of the walls, the service roads, the lines aircraft follow in, the
 * stands, the fixed links and the boarding bridges' reach; where there is no such room, it stands on the roof of
 * the nearest fixed link instead, over the start of its bridge, as some do in the photograph.
 */
function masts(plan: ConcoursePlan, ring: Pt[], features: Feature[], stands: Feature[], made: Part[]): Part[] {
	const lines = features.filter((f) => (f.k === 'taxiway' || f.k === 'taxilane' || f.k === 'road') && !Array.isArray(f.g[0]))
	const standPts: Pt[] = stands.map((f) => [f.g[0], f.g[1]])
	const bridges = made.filter((p) => p.kind === BRIDGE)
	const links = made.filter((p) => p.kind === LINK).map((p) => points(p.g[0]))
	const solids = [ring, ...made.filter((p) => p.kind === TOWER).map((p) => points(p.g[0]))]
	const clear = (p: Pt) =>
		solids.every((r) => !inside(r, p) && nearestOn(r, p).d > 4) &&
		links.every((r) => !inside(r, p) && nearestOn(r, p).d > 2.5) &&
		lines.every((l) => fromLine(l.g as number[], p) > (l.k === 'road' ? (l.w ?? 6) / 2 + 1.5 : l.k === 'taxilane' ? 10 : 40)) &&
		bridges.every((l) => fromLine(l.g as number[], p) > 5) &&
		standPts.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 14)
	// How far the building reaches to one side at `t` along it.
	const T = ring.map((q) => dot(q, plan.u)), S = ring.map((q) => dot(q, plan.n))
	const edge = (t: number, side: number) => {
		const xs: number[] = []
		for (let i = 0; i < ring.length; i++) {
			const j = (i + 1) % ring.length
			if ((T[i] - t) * (T[j] - t) < 0) xs.push(S[i] + ((t - T[i]) / (T[j] - T[i])) * (S[j] - S[i]))
		}
		return xs.length ? (side < 0 ? Math.min(...xs) : Math.max(...xs)) : null
	}
	const square = (c: Pt, extra: Partial<Part> = {}): Part => {
		const r = 0.6
		return { k: 'building', kind: MAST, h: MAST_HEIGHT, ...extra, g: [flat([[c[0] - r, c[1] - r], [c[0] + r, c[1] - r], [c[0] + r, c[1] + r], [c[0] - r, c[1] + r], [c[0] - r, c[1] - r]])] }
	}
	const parts: Part[] = []
	for (const side of [-1, 1]) {
		const wall = side < 0 ? plan.wing.s0 : plan.wing.s1
		const row = standPts
			.map((q) => toPlan(plan, q))
			.filter(([t, s]) => (s - wall) * side > 10 && (s - wall) * side < 60 && t > plan.wing.t0 - 40 && t < plan.wing.t1 + 40)
			.map(([t]) => t)
			.sort((a, b) => a - b)
		const at: number[] = []
		row.forEach((t, i) => {
			at.push(i ? t - Math.min(MAST_REACH, (t - row[i - 1]) / 2) : t - MAST_REACH)
			at.push(i < row.length - 1 ? t + Math.min(MAST_REACH, (row[i + 1] - t) / 2) : t + MAST_REACH)
		})
		const merged: number[] = []
		for (const t of at.sort((a, b) => a - b)) {
			if (merged.length && t - merged[merged.length - 1] < 10) merged[merged.length - 1] = (merged[merged.length - 1] + t) / 2
			else merged.push(t)
		}
		for (const t of merged) {
			let spot: Pt | undefined
			search: for (const dt of [0, -6, 6, -12, 12]) {
				const s0 = edge(t + dt, side)
				if (s0 == null) continue
				for (const out of MAST_OUT) {
					const q = toMap(plan, t + dt, s0 + side * out)
					if (clear(q)) {
						spot = q
						break search
					}
				}
			}
			if (spot) {
				parts.push(square(spot))
				continue
			}
			// No room on the ground: on the nearest fixed link's roof, a little in from its outer end.
			let best: { c: Pt; d: number } | null = null
			for (const r of links) {
				const c: Pt = [(r[1][0] + r[2][0]) / 2, (r[1][1] + r[2][1]) / 2]
				const [lt, ls] = toPlan(plan, c)
				if ((ls - wall) * side <= 0) continue
				const d = Math.abs(lt - t)
				if (d < 30 && (!best || d < best.d)) {
					const back: Pt = [(r[0][0] + r[3][0]) / 2, (r[0][1] + r[3][1]) / 2]
					const L = Math.hypot(c[0] - back[0], c[1] - back[1]) || 1
					best = { c: [c[0] - ((c[0] - back[0]) / L) * 1.5, c[1] - ((c[1] - back[1]) / L) * 1.5], d }
				}
			}
			if (best && !parts.some((p) => Math.hypot(p.g[0][0] - best!.c[0], p.g[0][1] - best!.c[1]) < 5)) parts.push(square(best.c, { base: LINK_HEIGHT }))
		}
	}
	return parts
}

/** The concourse's fixed links, boarding bridges and apron control tower, from the map's own features. */
export function concourseParts(features: Feature[]): Part[] {
	const c = features.find(isConcourse)
	const plan = c && planConcourse(c.g[0])
	if (!c || !plan) return []
	const ring = points(c.g[0])
	const stands = new Map(features.filter((f) => f.k === 'stand' && f.ref).map((f) => [f.ref!, f]))
	const parts: Part[] = []

	for (const g of features) {
		if (g.k !== 'gate') continue
		const p: Pt = [g.g[0], g.g[1]]
		const wall = nearestOn(ring, p)
		// The map puts the concourse's gates a few metres out from its walls, where the fixed links end.
		if (wall.d > 15 || wall.d < 0.5) continue
		const o: Pt = [(p[0] - wall.q[0]) / wall.d, (p[1] - wall.q[1]) / wall.d]
		const v: Pt = [-o[1], o[0]]
		const from: Pt = [wall.q[0] - o[0], wall.q[1] - o[1]]
		const to: Pt = [p[0] + o[0] * 1.5, p[1] + o[1] * 1.5]
		const corner = (q: Pt, side: number): Pt => [q[0] + v[0] * 3.5 * side, q[1] + v[1] * 3.5 * side]
		parts.push({ k: 'building', kind: LINK, h: LINK_HEIGHT, ref: g.ref, g: [flat([corner(from, 1), corner(to, 1), corner(to, -1), corner(from, -1), corner(from, 1)])] })

		// The bridge, from the link's end to the front door on the aircraft's left, which every gate here is beside.
		const stand = g.ref ? stands.get(g.ref) : undefined
		if (stand?.a == null) continue
		const fwd: Pt = [Math.cos(stand.a), Math.sin(stand.a)]
		const left: Pt = [Math.sin(stand.a), -Math.cos(stand.a)]
		const door: Pt = [stand.g[0] - fwd[0] * DOOR_BACK + left[0] * DOOR_OUT, stand.g[1] - fwd[1] * DOOR_BACK + left[1] * DOOR_OUT]
		const reach = Math.hypot(door[0] - to[0], door[1] - to[1])
		if (reach > 60 || dot([to[0] - stand.g[0], to[1] - stand.g[1]], left) < DOOR_OUT + 2) continue
		parts.push({ k: 'jet_bridge', kind: BRIDGE, ref: g.ref, g: [...to, ...door] })
	}

	if (plan.hall) {
		// In the photograph it stands against the hall's north-west face, a third of the way from its south-west end.
		const { t0, t1, s0 } = plan.hall
		const [cx, cy] = toMap(plan, t0 + 0.32 * (t1 - t0), s0 - TOWER_RADIUS + 1)
		const octagon: Pt[] = Array.from({ length: 9 }, (_, k) => [cx + Math.cos((k * Math.PI) / 4) * TOWER_RADIUS, cy + Math.sin((k * Math.PI) / 4) * TOWER_RADIUS])
		parts.push({ k: 'building', kind: TOWER, h: TOWER_HEIGHT, g: [flat(octagon)] })
	}
	parts.push(...masts(plan, ring, features, [...stands.values()], parts))
	return parts
}
