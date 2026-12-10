// The departure road at Terminal 1 (공항제1터미널고가도로) read from the map: two one-way roads up on a viaduct at the
// departure floor, side by side the whole length of the terminal's landside face, the one by the kerb and the one
// outside it; at each end a ramp from the ground (or down to it), and off the outer road two ramps of its own. The
// map has them as lines: the viaduct's ways (tagged as bridges, with their layer and name), the ramps off it (the
// other bridges that meet it), and the ramps at its ends (the roads on the ground that meet its ends). Here they are
// laid out as ribbons, cross-section by cross-section, for departure-road.ts to build; and as the shadows they cast,
// which are drawn on the ground with the buildings'. Pure geometry, no three.js.
import type { Feature } from './map-data.ts'
import { isTerminal1 } from './terminal1-plan.ts'

export type Pt = [number, number]

/** The deck's surface, metres up (under the porches over the kerb, terminal1.ts), and the slab under it. */
export const DECK = 7
export const SLAB = 1.5
/** Half a road's width on the deck (three lanes and their edges), and half a ramp's (one lane and its edges). */
export const ROAD_HALF = 6
export const RAMP_HALF = 3.6
/** A ramp from the deck's end comes down to the ground over this far (or its road's length, if that is shorter),
 * and narrows from the deck's road to its own lane over this far. */
const RAMP = 180
const TAPER = 40
/** The ribbons' cross-sections apart, metres. */
const STEP = 3
/** How near two roads' points must be to meet, metres. */
const MEET = 1
/** Where the kerb is nearer the terminal's wall than this, the deck reaches the wall (a pavement along the kerb);
 * further than this, it ends at the road's edge; between, it draws in. */
const WALL_NEAR = 20
const WALL_FAR = 30
/** The outer road counts as beside the kerb's within this. */
const BESIDE = 32
/** The strip down each edge of a road on its own, between it and its parapet. */
const EDGE = 0.8
/** A ramp's ribbon ends this high, where its road goes on along the ground. */
const LOWEST = 0.3
/** Shadows are cut into pieces of this many cross-sections, so a tile looks only at the pieces over it. */
const CHUNK = 20

const NAME = /제1터미널고가도로/

/** What a stretch across a ribbon is: pavement (the kerb, the island between the roads) or road. */
export type Zone = 'walk' | 'road'

/**
 * A cross-section of a ribbon: its middle, the way across it (`n`, unit), how high its surface is, where across it
 * (as offsets along `n`, ascending) its edges and the borders between its zones are, and on which of its two edges
 * a parapet stands (none where the deck meets the terminal's wall, or a ramp joins it).
 */
export interface Station {
	p: Pt
	n: Pt
	y: number
	cuts: number[]
	parapet: [boolean, boolean]
}

/** A ribbon: its cross-sections in order, what each stretch between its cuts is, and at which of its two ends it
 * carries straight on into another (so has no end face there). */
export interface Ribbon {
	stations: Station[]
	zones: Zone[]
	open: [boolean, boolean]
}

export interface DeparturePlan {
	ribbons: Ribbon[]
	/** The map's roads the ribbons raise off the ground, which are not painted on it. */
	raised: Feature[]
}

const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]]
const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1]
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

function pointsOf(f: Feature): Pt[] {
	const g = f.g as number[]
	const out: Pt[] = []
	for (let i = 0; i < g.length; i += 2) out.push([g[i], g[i + 1]])
	return out
}

function lengthOf(line: Pt[]) {
	let L = 0
	for (let i = 1; i < line.length; i++) L += dist(line[i - 1], line[i])
	return L
}

/** The nearest point on a line to `p`, how far it is, and how far along the line. */
function nearest(line: Pt[], p: Pt): { d: number; at: Pt; s: number } {
	let best = Infinity, at: Pt = line[0], along = 0, run = 0
	for (let i = 1; i < line.length; i++) {
		const a = line[i - 1], e = sub(line[i], a)
		const L = Math.hypot(e[0], e[1])
		const t = clamp(dot(sub(p, a), e) / (L * L || 1), 0, 1)
		const q: Pt = [a[0] + e[0] * t, a[1] + e[1] * t]
		const d = dist(p, q)
		if (d < best) (best = d), (at = q), (along = run + L * t)
		run += L
	}
	return { d: best, at, s: along }
}

/** The point `s` metres along a line. */
function pointAt(line: Pt[], s: number): Pt {
	for (let i = 1; i < line.length; i++) {
		const L = dist(line[i - 1], line[i])
		if (s <= L || i === line.length - 1) {
			const t = L ? clamp(s / L, 0, 1) : 0
			return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t]
		}
		s -= L
	}
	return line[line.length - 1]
}

/** Points every `STEP` metres along a line, from `from` to `to` (its end, if further), with the way along it there
 * (over a few metres either side, so a kink in the line does not kink the ribbon). */
function stationsAlong(line: Pt[], from = 0, to = Infinity): { p: Pt; s: number; d: Pt }[] {
	const L = Math.min(to, lengthOf(line))
	const out: { p: Pt; s: number; d: Pt }[] = []
	const steps = Math.max(1, Math.round((L - from) / STEP))
	for (let k = 0; k <= steps; k++) {
		const s = from + ((L - from) * k) / steps
		const a = pointAt(line, Math.max(0, s - STEP)), b = pointAt(line, s + STEP)
		const len = dist(a, b) || 1
		out.push({ p: pointAt(line, s), s, d: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] })
	}
	return out
}

/** Lines joined where one ends at another's start. */
function chains(lines: Pt[][]): Pt[][] {
	const out = lines.map((l) => [...l])
	for (let joined = true; joined; ) {
		joined = false
		search: for (let i = 0; i < out.length; i++)
			for (let j = 0; j < out.length; j++)
				if (i !== j && dist(out[i][out[i].length - 1], out[j][0]) < MEET) {
					out[i] = [...out[i], ...out[j].slice(1)]
					out.splice(j, 1)
					joined = true
					break search
				}
	}
	return out
}

/** A ramp down from the deck's end along `line` (from the deck), over `RAMP` or the line's length. */
function endRamp(line: Pt[]): Ribbon {
	const L = Math.min(RAMP, lengthOf(line))
	// Level where it leaves the deck and where it meets the ground, steepest halfway.
	const y = (s: number) => (DECK / 2) * (1 + Math.cos((Math.PI * s) / L))
	const end = (L / Math.PI) * Math.acos((2 * LOWEST) / DECK - 1)
	const stations = stationsAlong(line, 0, end).map(({ p, s, d }) => {
		const half = ROAD_HALF + (RAMP_HALF - EDGE - ROAD_HALF) * clamp(s / TAPER, 0, 1)
		const cuts = [-half - EDGE, -half, half, half + EDGE]
		return { p, n: [-d[1], d[0]] as Pt, y: y(s), cuts, parapet: [true, true] as [boolean, boolean] }
	})
	return { stations, zones: ['walk', 'road', 'walk'], open: [false, false] }
}

/** A road on its own on the viaduct, with a narrow strip down either edge. */
const single = (stations: { p: Pt; n: Pt }[]): Ribbon => ({
	stations: stations.map(({ p, n }) => ({ p, n, y: DECK, cuts: [-ROAD_HALF - EDGE, -ROAD_HALF, ROAD_HALF, ROAD_HALF + EDGE], parapet: [true, true] })),
	zones: ['walk', 'road', 'walk'],
	open: [false, false],
})

/** The departure road's plan from the map's features, or null if the map has no such road. */
export function planDepartureRoad(features: Feature[]): DeparturePlan | null {
	const roads = features.filter((f) => f.k === 'road')
	const viaduct = roads.filter((f) => f.bridge && NAME.test(f.name ?? ''))
	if (!viaduct.length) return null
	const t1 = features.find(isTerminal1)
	const wall = t1 ? [...pointsOf({ ...t1, g: t1.g[0] }), pointsOf({ ...t1, g: t1.g[0] })[0]] : null

	// The two roads, the kerb's nearer the terminal.
	const meanToWall = (line: Pt[]) => {
		if (!wall) return 0
		const st = stationsAlong(line)
		return st.reduce((s, { p }) => s + nearest(wall, p).d, 0) / st.length
	}
	const lines = chains(viaduct.map(pointsOf))
		.sort((a, b) => lengthOf(b) - lengthOf(a))
		.slice(0, 2)
		.sort((a, b) => meanToWall(a) - meanToWall(b))
	const [kerb, outer] = lines

	// The deck, along the kerb's road: from the terminal's wall (or the kerb road's edge) to the outer road's edge.
	// Which way across is out, away from the terminal towards the outer road?
	const along = stationsAlong(kerb)
	let side = 0
	for (const { p, d } of along) {
		const n: Pt = [-d[1], d[0]]
		if (outer) side += Math.sign(dot(sub(nearest(outer, p).at, p), n))
		else if (wall) side -= Math.sign(dot(sub(nearest(wall, p).at, p), n))
	}
	const flip = side < 0 ? -1 : 1
	const near: boolean[] = []
	const all: Station[] = along.map(({ p, d }) => {
		const n: Pt = [-d[1] * flip, d[0] * flip]
		let a0 = ROAD_HALF + 1, a1 = ROAD_HALF + 1
		if (outer) {
			const q = nearest(outer, p)
			const off = dot(sub(q.at, p), n)
			if (q.d < BESIDE && off > ROAD_HALF * 2) (a0 = off - ROAD_HALF), (a1 = off + ROAD_HALF)
		}
		let toWall = Infinity
		if (wall) {
			const w = nearest(wall, p)
			if (dot(sub(w.at, p), n) < 0) toWall = w.d
		}
		const k = clamp((toWall - WALL_NEAR) / (WALL_FAR - WALL_NEAR), 0, 1)
		const inner = toWall < WALL_FAR ? Math.max(ROAD_HALF + EDGE, (toWall - 0.3) * (1 - k) + (ROAD_HALF + EDGE) * k) : ROAD_HALF + EDGE
		near.push(toWall < WALL_FAR && a1 > a0)
		return { p, n, y: DECK, cuts: [-inner, -ROAD_HALF, ROAD_HALF, a0, a1], parapet: [toWall - inner > 1, true] }
	})
	// One deck, with the island between the roads, along the terminal; elsewhere the two roads each on its own.
	const i0 = near.indexOf(true), i1 = near.lastIndexOf(true)
	const ribbons: Ribbon[] = []
	const deck = i0 < 0 ? [] : all.slice(i0, i1 + 1)
	if (deck.length > 1) ribbons.push({ stations: deck, zones: ['walk', 'road', 'walk', 'road'], open: [false, false] })
	const kerbParts = i0 < 0 ? [all] : [all.slice(0, i0 + 1), all.slice(i1)]
	for (const part of kerbParts) if (part.length > 1) ribbons.push(single(part))
	if (outer) {
		const L = lengthOf(outer)
		const sAt = (st: Station) => nearest(outer, [st.p[0] + st.n[0] * (st.cuts[3] + st.cuts[4]) / 2, st.p[1] + st.n[1] * (st.cuts[3] + st.cuts[4]) / 2]).s
		const spans: [number, number][] = i0 < 0 ? [[0, L]] : [[0, sAt(all[i0])], [sAt(all[i1]), L]]
		for (const [from, to] of spans) if (to - from > STEP) ribbons.push(single(stationsAlong(outer, from, to).map(({ p, d }) => ({ p, n: [-d[1], d[0]] as Pt }))))
	}
	const mains = [...ribbons]

	// At each end of each road, the ramp: the road on the ground that meets it there, the one that carries on most
	// nearly the way it goes.
	const grounded = roads.filter((f) => !f.bridge && !f.tunnel)
	for (const line of lines)
		for (const [end, inward] of [
			[line[0], sub(line[0], line[1])],
			[line[line.length - 1], sub(line[line.length - 1], line[line.length - 2])],
		] as [Pt, Pt][]) {
			let best: Pt[] | null = null, bestDot = -Infinity
			for (const f of grounded) {
				const pts = pointsOf(f)
				const ramp = dist(pts[0], end) < MEET ? pts : dist(pts[pts.length - 1], end) < MEET ? [...pts].reverse() : null
				if (!ramp || ramp.length < 2) continue
				const out = sub(ramp[1], ramp[0])
				const k = dot(out, inward) / ((Math.hypot(...out) || 1) * (Math.hypot(...inward) || 1))
				if (k > bestDot) (bestDot = k), (best = ramp)
			}
			if (!best || bestDot <= 0) continue
			// It starts on the viaduct's last cross-section there, exactly (it is as wide), so the two join seamlessly.
			const ramp = endRamp(best)
			const last = mains.flatMap((m) => [m.stations[0], m.stations[m.stations.length - 1]]).find((st) => dist(st.p, end) < MEET)
			const first = ramp.stations[0]
			if (last) (first.p = last.p), (first.n = dot(first.n, last.n) < 0 ? [-last.n[0], -last.n[1]] : last.n)
			ribbons.push(ramp)
		}

	// The ramps off the outer road: the other bridges that meet the deck's roads, from where they meet it. While a
	// ramp runs beside the deck it is cut off at the deck's edge (so the two do not overlap) and stays at the deck's
	// height; once clear, it comes down to the ground at its far end.
	const raised = [...viaduct]
	for (const f of roads) {
		if (!f.bridge || viaduct.includes(f)) continue
		const pts = pointsOf(f)
		const meets = (p: Pt) => lines.some((l) => nearest(l, p).d < MEET)
		const line = meets(pts[0]) ? pts : meets(pts[pts.length - 1]) ? [...pts].reverse() : null
		if (!line) continue
		raised.push(f)
		const L = lengthOf(line)
		let clear = -1
		const stations: Station[] = []
		for (const { p, s, d } of stationsAlong(line)) {
			// The viaduct's nearest cross-section, which side of it this is, and the way across pointing away from it.
			let host = mains[0], k = 0
			for (const m of mains) for (let i = 0; i < m.stations.length; i++) if (dist(m.stations[i].p, p) < dist(host.stations[k].p, p)) (host = m), (k = i)
			const ds = host.stations[k]
			const off = dot(sub(p, ds.p), ds.n)
			const out = off >= 0 ? 1 : -1
			let n: Pt = [-d[1], d[0]]
			if (dot(n, ds.n) * out < 0) n = [-n[0], -n[1]]
			// Where across this ramp the deck's edge is: a step across moves it this much further from the deck.
			const c = dot(n, ds.n) * out
			const edge = out > 0 ? ds.cuts[ds.cuts.length - 1] : -ds.cuts[0]
			const at = c > 0.2 ? (edge - off * out) / c : -Infinity
			const lo = Math.max(-RAMP_HALF, at)
			if (lo > RAMP_HALF - 1) continue
			const beside = lo > -RAMP_HALF
			if (!beside && clear < 0) clear = s
			if (beside) for (const i of [k - 1, k, k + 1]) if (host.stations[i]) host.stations[i].parapet[out > 0 ? 1 : 0] = false
			stations.push({ p, n, y: s, cuts: [lo, RAMP_HALF], parapet: [!beside, true] })
		}
		if (clear < 0) clear = L
		for (const st of stations) st.y = st.y <= clear ? DECK : DECK - ((DECK - LOWEST) * (st.y - clear)) / Math.max(1, L - clear)
		if (stations.length > 1) ribbons.push({ stations, zones: ['road'], open: [false, false] })
	}

	// Where one ribbon carries straight on into another from the same cross-section, neither has an end face there.
	const ends = ribbons.flatMap((r) => [{ r, e: 0, st: r.stations[0] }, { r, e: 1, st: r.stations[r.stations.length - 1] }])
	for (const a of ends)
		for (const b of ends)
			if (a.r !== b.r && dist(a.st.p, b.st.p) < 0.01 && Math.abs(a.st.y - b.st.y) < 0.01) a.r.open[a.e] = true
	return { ribbons, raised }
}

const plans = new WeakMap<Feature[], DeparturePlan | null>()

/** The departure road's plan, worked out once per map. */
export function departureRoadPlan(features: Feature[]): DeparturePlan | null {
	if (!plans.has(features)) plans.set(features, planDepartureRoad(features))
	return plans.get(features)!
}

/**
 * What the departure road adds to the map, and takes off its ground: its roads are marked raised (so they are not
 * painted on the ground), and its ribbons' shadows are added as features (`raised`, each two rings: its outline
 * cast from its surface and from its underside, by `shadow` per metre up), drawn with the buildings' shadows.
 */
export function departureRoadParts(features: Feature[], shadow: [number, number]): Feature[] {
	const plan = departureRoadPlan(features)
	if (!plan) return []
	for (const f of plan.raised) f.raised = true
	const parts: Feature[] = []
	for (const r of plan.ribbons)
		for (let i = 0; i < r.stations.length - 1; i += CHUNK) {
			const chunk = r.stations.slice(i, i + CHUNK + 1)
			const ring = (h: (st: Station) => number) => {
				const out: number[] = []
				const put = (st: Station, off: number) => out.push(st.p[0] + st.n[0] * off + h(st) * shadow[0], st.p[1] + st.n[1] * off + h(st) * shadow[1])
				for (const st of chunk) put(st, st.cuts[0])
				for (let k = chunk.length - 1; k >= 0; k--) put(chunk[k], chunk[k].cuts[chunk[k].cuts.length - 1])
				return out
			}
			parts.push({ k: 'raised', g: [ring((st) => st.y), ring((st) => Math.max(0, st.y - SLAB))] } as Feature)
		}
	return parts
}
