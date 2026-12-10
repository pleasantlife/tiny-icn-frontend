// Terminal 2's gates on the piers round the landside, the latest part of the building (opened in 2024), which the map
// has only as gate points: no stands, no lead-in lines, no boarding bridges. Their numbers and order are those of the
// airport's gate map (references/icn_terminal2_gate_map.png) and of the flight board, where each of these gates
// boards from the stand of the same number: on each pier ten gates down its outer side from the hall, then nine
// fanned round its tip, the two piers mirroring each other. The map's gate points set the outer side's row: evenly
// spaced along the line that best fits them and the map's gate points at the hall's corners (230 and 270, numbered
// as before these piers were built), where the gate map has 226 and 273, the first of each row. Round the tip the
// map's points are too close together for aircraft (10–20 m apart), so there the stands fan out round the glazed
// court from the end of that row, each where the one before leaves room for its wings (an A321's: wide-bodies at
// neighbouring gates, here or along the rows, may overlap at their wingtips). At each gate, as at the concourse's
// (concourse-plan.ts), an aircraft nosed in to the wall, a line painted to lead it in, a fixed link out of the wall
// and a boarding bridge from it to the front door on the aircraft's left. A stand the map has near its gate is left
// as the map has it; the map's 208–215 are a row of remote stands across the apron, numbered so before these piers
// were built, and the stands here take those numbers over (map-data.ts keeps the last stand of a number). Pure
// geometry, no three.js, so it can be checked on its own.
import type { Part } from './concourse-plan.ts'
import type { Feature } from './map-data.ts'
import { hit, isTerminal2, planT2, type Pt, type T2Pier } from './terminal2-plan.ts'

/** The fixed links made here, drawn with Terminal 2 (terminal2.ts), and their height; the boarding bridges. */
export const T2_LINK = 't2-link'
export const T2_LINK_HEIGHT = 9
export const T2_BRIDGE = 't2-bridge'
/** Made here, and drawn with Terminal 2 rather than raised from its outline. */
export const isTerminal2Part = (f: Feature) => f.k === 'building' && f.kind === T2_LINK

const range = (from: number, to: number) => Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => String(from + i * Math.sign(to - from)))

/**
 * Each pier's gates, from the hall out: down its outer side, then round its tip from the outer side to the inner;
 * and the map's gate point where the gate map has the first of them, at the corner with the hall (a gate the map
 * numbers as before these piers were built).
 */
const PIERS = [
	{ along: range(226, 217), tip: range(216, 208), corner: '230' },
	{ along: range(273, 282), tip: range(283, 291), corner: '270' },
]

/** How far out from the wall an aircraft's nose wheel stops; its lead-in line out from there. */
const NOSE_OUT = 30
const LEAD = 55
/** Round a tip: how far behind the nose wheel the wings are, and how far apart neighbours' wings and nose wheels
 * must be (an A321's span is 36 m). */
const WING_BACK = 20
const WING_GAP = 38
const NOSE_GAP = 20
/** A map stand of a gate's number this near where the gate's would be is the gate's own. */
const SAME_STAND = 120
/** A fixed link: how far it reaches out of the wall, how far to the aircraft's left of its centre line, half its width. */
const LINK_OUT = 10
const LINK_SIDE = 9
const LINK_HALF = 3.5
/** How far the door a bridge reaches is behind the nose wheel and out from the centre line (as at the concourse). */
const DOOR_BACK = 1
const DOOR_OUT = 4.2

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])
const round = (v: number) => Math.round(v * 10) / 10
const flat = (pts: Pt[]) => pts.flatMap(([x, y]) => [round(x), round(y)])

/** The nearest point on a line to `p`. */
function nearestOnLine(line: Pt[], p: Pt): Pt {
	let best = line[0], bestD = Infinity
	for (let i = 1; i < line.length; i++) {
		const a = line[i - 1], b = line[i]
		const ex = b[0] - a[0], ey = b[1] - a[1]
		const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / (ex * ex + ey * ey || 1)))
		const q: Pt = [a[0] + ex * t, a[1] + ey * t]
		const d = dist(p, q)
		if (d < bestD) (bestD = d), (best = q)
	}
	return best
}

/** The straight line `a + i·d` through points known at some indices i, by least squares; null with fewer than two. */
function fitRow(known: [number, Pt][]): { a: Pt; d: Pt } | null {
	if (known.length < 2) return null
	const n = known.length
	const mi = known.reduce((s, [i]) => s + i, 0) / n
	const mx = known.reduce((s, [, p]) => s + p[0], 0) / n
	const my = known.reduce((s, [, p]) => s + p[1], 0) / n
	let sii = 0, six = 0, siy = 0
	for (const [i, p] of known) (sii += (i - mi) ** 2), (six += (i - mi) * (p[0] - mx)), (siy += (i - mi) * (p[1] - my))
	if (!sii) return null
	const d: Pt = [six / sii, siy / sii]
	return { a: [mx - d[0] * mi, my - d[1] * mi], d }
}

/** A gate: the point on the wall the aircraft's centre line meets, and the way out from the wall there. */
interface Gate {
	ref: string
	wall: Pt
	out: Pt
}

/** Where a ray from `from` along unit `d` first meets the outline, or null. */
function wallHit(ring: Pt[], from: Pt, d: Pt): Pt | null {
	const h = hit(ring, from, d, -1)
	return h.edge < 0 ? null : [from[0] + d[0] * h.t, from[1] + d[1] * h.t]
}

/** A pier's gates, laid out from the map's gate points for its numbering. */
function pierGates(pier: T2Pier, ring: Pt[], numbering: (typeof PIERS)[number], points: Map<string, Pt>): Gate[] {
	const gates: Gate[] = []
	const spine = pier.spine

	// Down the outer side: evenly along the line that best fits the gate points there.
	const known = numbering.along.flatMap((ref, i) => (points.has(ref) ? [[i, points.get(ref)!] as [number, Pt]] : []))
	if (!points.has(numbering.along[0]) && points.has(numbering.corner)) known.push([0, points.get(numbering.corner)!])
	const row = fitRow(known)
	if (row) {
		const L = Math.hypot(row.d[0], row.d[1]) || 1
		let out: Pt = [-row.d[1] / L, row.d[0] / L]
		const mid: Pt = [row.a[0] + row.d[0] * 4.5, row.a[1] + row.d[1] * 4.5]
		const toMid = nearestOnLine(spine, mid)
		if ((mid[0] - toMid[0]) * out[0] + (mid[1] - toMid[1]) * out[1] < 0) out = [-out[0], -out[1]]
		numbering.along.forEach((ref, i) => {
			const p: Pt = [row.a[0] + row.d[0] * i, row.a[1] + row.d[1] * i]
			// In to the wall from well outside it, square to the row.
			const wall = wallHit(ring, [p[0] + out[0] * 60, p[1] + out[1] * 60], [-out[0], -out[1]])
			if (wall) gates.push({ ref, wall, out })
		})
	}

	// Round the tip, out from its court (or the end of its middle line): on from the outer side's last gate, a degree
	// at a time, each gate where its aircraft's wings and nose wheel clear the one before's.
	const last = gates[gates.length - 1]
	if (!last) return gates
	const tip = spine[spine.length - 1], before = spine[Math.max(0, spine.length - 4)]
	const T = dist(tip, before) || 1
	const u: Pt = [(tip[0] - before[0]) / T, (tip[1] - before[1]) / T]
	const c: Pt = pier.court
		? [pier.court.reduce((s, p) => s + p[0], 0) / pier.court.length, pier.court.reduce((s, p) => s + p[1], 0) / pier.court.length]
		: [tip[0] - u[0] * pier.half[pier.half.length - 1], tip[1] - u[1] * pier.half[pier.half.length - 1]]
	// Angles from straight out along the pier, so the fan never wraps round; it turns from the outer side's towards 0.
	const angle = (p: Pt) => {
		const x = p[0] - c[0], y = p[1] - c[1]
		return Math.atan2(u[0] * y - u[1] * x, u[0] * x + u[1] * y)
	}
	const from = angle(last.wall), turn = from < 0 ? 1 : -1
	const nose = (g: Gate, d = 0): Pt => [g.wall[0] + g.out[0] * (NOSE_OUT + d), g.wall[1] + g.out[1] * (NOSE_OUT + d)]
	let prev = last
	for (let k = 1, i = 0; i < numbering.tip.length && k < 270; k++) {
		const th = from + (turn * k * Math.PI) / 180
		const out: Pt = [u[0] * Math.cos(th) - u[1] * Math.sin(th), u[0] * Math.sin(th) + u[1] * Math.cos(th)]
		const wall = wallHit(ring, c, out)
		if (!wall) continue
		const g = { ref: numbering.tip[i], wall, out }
		if (dist(nose(g, WING_BACK), nose(prev, WING_BACK)) < WING_GAP || dist(nose(g), nose(prev)) < NOSE_GAP) continue
		gates.push(g)
		prev = g
		i++
	}
	return gates
}

/** Terminal 2's landside gates, as map features: stands, lead-in lines, gate points, fixed links and bridges. */
export function terminal2Parts(features: Feature[]): Part[] {
	const t2 = features.find(isTerminal2)
	if (!t2) return []
	const plan = planT2(t2.g as number[][])
	const land = plan.piers.filter((p) => p.side === 'land')
	if (!land.length) return []
	const points = new Map<string, Pt>(features.filter((f) => f.k === 'gate' && f.ref).map((f) => [f.ref!, [f.g[0], f.g[1]]]))
	const stands = features.filter((f) => f.k === 'stand' && f.ref)

	const parts: Part[] = []
	for (const numbering of PIERS) {
		// The pier this numbering's gate points are round: the one whose middle line is nearest them.
		const own = [...numbering.along, ...numbering.tip].flatMap((ref) => (points.has(ref) ? [points.get(ref)!] : []))
		if (own.length < 4) continue
		const at: Pt = [own.reduce((s, p) => s + p[0], 0) / own.length, own.reduce((s, p) => s + p[1], 0) / own.length]
		const pier = land.reduce((best, p) => (dist(nearestOnLine(p.spine, at), at) < dist(nearestOnLine(best.spine, at), at) ? p : best))

		for (const { ref, wall, out } of pierGates(pier, plan.ring, numbering, points)) {
			const stand: Pt = [wall[0] + out[0] * NOSE_OUT, wall[1] + out[1] * NOSE_OUT]
			if (stands.some((s) => s.ref === ref && dist([s.g[0], s.g[1]], stand) < SAME_STAND)) continue
			// The aircraft faces the wall; its left, with y down the map.
			const fwd: Pt = [-out[0], -out[1]]
			const a = Math.atan2(fwd[1], fwd[0])
			const left: Pt = [Math.sin(a), -Math.cos(a)]
			parts.push({ k: 'stand', ref, g: [round(stand[0]), round(stand[1])], a: Math.round(a * 1000) / 1000 })
			parts.push({ k: 'stand_line', ref, g: flat([[stand[0] + out[0] * LEAD, stand[1] + out[1] * LEAD], stand]) })

			// The fixed link, from just inside the wall out to where the bridge turns on it, to the aircraft's left (round a
			// tip the wall there is a little further in).
			const side0: Pt = [wall[0] + left[0] * LINK_SIDE + out[0] * 30, wall[1] + left[1] * LINK_SIDE + out[1] * 30]
			const base = wallHit(plan.ring, side0, [-out[0], -out[1]]) ?? [wall[0] + left[0] * LINK_SIDE, wall[1] + left[1] * LINK_SIDE]
			const from: Pt = [base[0] - out[0], base[1] - out[1]]
			const to: Pt = [base[0] + out[0] * LINK_OUT, base[1] + out[1] * LINK_OUT]
			const side = (q: Pt, s: number): Pt => [q[0] + left[0] * LINK_HALF * s, q[1] + left[1] * LINK_HALF * s]
			parts.push({ k: 'building', kind: T2_LINK, h: T2_LINK_HEIGHT, ref, g: [flat([side(from, 1), side(to, 1), side(to, -1), side(from, -1), side(from, 1)])] })
			if (!points.has(ref)) parts.push({ k: 'gate', ref, g: [round(to[0]), round(to[1])] })

			// The bridge, from the link's end to the front door.
			const door: Pt = [stand[0] - fwd[0] * DOOR_BACK + left[0] * DOOR_OUT, stand[1] - fwd[1] * DOOR_BACK + left[1] * DOOR_OUT]
			parts.push({ k: 'jet_bridge', kind: T2_BRIDGE, ref, g: flat([to, door]) })
		}
	}
	return parts
}
