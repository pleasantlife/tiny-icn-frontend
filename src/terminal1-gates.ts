// Terminal 1's fixed links: at each gate a block out of the wall, through which the boarding bridges board (as in
// references/terminal1.jpg, where one stands out of the building at every gate), and the bridges from its end. The
// map has the bridges, parked, their roots 20–30 m out from the wall, but the links only at gates 45–50, and those
// as tall as the terminal. Most of its bridges lie along the wall, both ends as far from it, so the root of each is
// taken to be the end further from the nearest stand (whose point is where an aircraft's nose wheel stops, beside
// its door), as bridge-plan.ts takes it. Here the bridges are grouped by gate (their roots near each other), and at
// each gate a link is made square out of the wall towards its roots, all of one size: about as wide as the map's own
// (9 m), and half as long out from the wall as the one that reached gate 32's roots (28 m), as the user asked. Each
// bridge's root is then moved to the link's end, its door end left where the map has it; or, at a gate with two,
// the two laid side by side, parallel, clear of each other, each as far as its door lies (their door ends moved a
// little aside), as the map's own end up crossing or lying over each other once both start at the link. Any stops
// short of an aircraft's fuselage. The map's own links are reshaped to the same.
//   At gates 1–11, round its east end, the map has stands but no bridges at all: there they are made, laid out at
// each stand as the map's own lie at theirs (taken in the aircraft's frame, the middle of each measure over its
// gates): parked beside the aircraft's nose on its left, where its doors are; two at a stand near the wall and one,
// further forward, at one far from it (as at the map's own: those with two stand 21–36 m from the wall, those with
// one 40–58 m); and links made to them, and their roots moved, as at the others.
//   The map's own bridges and links are changed in place (map-data.ts finds their extents again). Drawn with
// Terminal 1 (terminal1.ts), the bridges with every other (bridges.ts). Pure geometry, no three.js.
import type { Part } from './concourse-plan.ts'
import type { Feature } from './map-data.ts'
import { isTerminal1, type Pt } from './terminal1-plan.ts'

/** The fixed links, drawn with Terminal 1 rather than raised from their outlines, and their height. */
export const T1_LINK = 't1-link'
export const T1_LINK_HEIGHT = 10
export const isTerminal1Part = (f: Feature) => f.k === 'building' && f.kind === T1_LINK
/** The boarding bridges made here, root first. */
export const T1_BRIDGE = 't1-bridge'

/** How near the wall a bridge's root must be to be one of its gates'; how near each other roots are at one gate. */
const REACH = 40
const SAME_GATE = 14
/** A link: how far out from the wall it reaches, its width, and how far into the wall it starts. */
const LINK_OUT = 14
const WIDTH = 9
const INTO = 3
/**
 * A gate's bridges lie side by side, parallel (as in references/icn_boarding_bridge.jpg), this far apart between
 * their middle lines, for nothing of one to touch the other (a cab's half-width, 2 m, and the other's with its
 * stair, 3 m, and a little). They start across the link's end face, as near its middle as keeps them so (in steps of
 * `STEP`, its corners at most); where they run so much along the wall that it cannot, one starts on the side face
 * they head to, as near the end as keeps them so, at most `SIDE_BACK` back (as the T-shaped heads of the links in
 * references/terminal1.jpg carry them).
 */
const CLEAR = 5.5
const STEP = 0.5
const SIDE_BACK = 8
/** A bridge stops short where its cab would come nearer an aircraft's middle line than this (a wide-body's half,
 * some 3 m, and room); the stretch of a stand's line its fuselage takes, from just ahead of its nose wheel. */
const OFF_AIRCRAFT = 7
const FUSELAGE: [number, number] = [-6, 60]
/** The map's own links: the most floor one may cover, m², and how near a root of a gate's it is. */
const MAX_OWN = 1500
const OWN_LINK = 12
/**
 * Where bridges are made: at a stand this near the wall, the wall ahead of it, with no bridge's end this near its
 * point; one of them where the wall is further than `FAR`, else two. Their roots and doors, in the aircraft's frame
 * (how far behind its nose wheel, how far out to its left; ahead, if less than 0), as the map's own are parked at
 * Terminal 1: the middle of each over its gates with one bridge, and over those with two (the front one's door
 * ahead of the nose, the rear one's behind it). The roots only find the gate's link; the bridges start from its end.
 */
const STAND_FROM_WALL = 60
const HAS_BRIDGE = 25
const FAR = 38
const PARKED: { root: Pt; door: Pt }[][] = [
	[{ root: [-17.8, 21.7], door: [2.2, 11.3] }],
	[
		{ root: [-5.2, 25.7], door: [-3.7, 9] },
		{ root: [0.1, 25.6], door: [5.2, 9.3] },
	],
]

const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1]
const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]]
const along = (p: Pt, d: Pt, k: number): Pt => [p[0] + d[0] * k, p[1] + d[1] * k]
const round = (v: number) => Math.round(v * 10) / 10
const flat = (pts: Pt[]) => pts.flatMap(([x, y]) => [round(x), round(y)])

function nearest(ring: number[], p: Pt): { q: Pt; d: number } {
	let q: Pt = [ring[0], ring[1]], d = Infinity
	for (let i = 0; i < ring.length - 2; i += 2) {
		const a: Pt = [ring[i], ring[i + 1]], e = sub([ring[i + 2], ring[i + 3]], a)
		const t = Math.max(0, Math.min(1, dot(sub(p, a), e) / (dot(e, e) || 1)))
		const c = along(a, e, t), dc = Math.hypot(p[0] - c[0], p[1] - c[1])
		if (dc < d) (d = dc), (q = c)
	}
	return { q, d }
}

/** A gate's bridge: the map's own (`f`) or one to be made at a stand (`ref`), where its root is first taken to be,
 * and its door end. */
interface Bridge {
	f?: Feature
	ref?: string
	root: Pt
	door: Pt
}

/**
 * Where on a link's end (in its frame: how far out from the wall, how far across) bridges running one way, whose
 * cosines with across and out are `ua` and `uo`, start so that the outermost two are `span` apart between their
 * middle lines: across its end face, centred, if that keeps them so; else one at the corner they head to and one on
 * the side face that way, back from the end; the rest between.
 */
function rootsAcross(ua: number, uo: number, span: number): Pt[] {
	const count = Math.round(span / CLEAR) + 1
	const share = (p: Pt, q: Pt): Pt[] => Array.from({ length: count }, (_, i) => [p[0] + ((q[0] - p[0]) * i) / (count - 1), p[1] + ((q[1] - p[1]) * i) / (count - 1)])
	// Across the end face, `w` apart: `w·|uo|` between their lines.
	for (let w = Math.min(span, WIDTH); w <= WIDTH + 1e-6; w += STEP) {
		const half = Math.min(w, WIDTH) / 2
		if ((2 * half * Math.abs(uo)) >= span - 1e-6) return share([LINK_OUT, -half], [LINK_OUT, half])
	}
	// The corner they head to and the side face behind it, `back` from it: `back·|ua| + 0` between their lines, less
	// what the corner's own place across gives back.
	const f = ua < 0 ? -1 : 1, a = (f * WIDTH) / 2
	let back = STEP
	while (back < SIDE_BACK && back * Math.abs(ua) < span) back += STEP
	return share([LINK_OUT, a], [LINK_OUT - back, a])
}

/** Terminal 1's fixed links, and its boarding bridges where the map has none, as map features; the map's own links
 * and bridges are reshaped in place. */
export function terminal1Parts(features: Feature[]): Part[] {
	const t1 = features.find(isTerminal1)
	if (!t1) return []
	const ring = (t1.g as number[][])[0]

	// The map's bridges at its gates, root first.
	const stands = features.filter((f) => f.k === 'stand')
	const toStand = (p: Pt) => stands.reduce((d, s) => Math.min(d, Math.hypot(s.g[0] - p[0], s.g[1] - p[1])), Infinity)
	const bridges: Bridge[] = []
	const ends: Pt[] = []
	for (const f of features) {
		if (f.k !== 'jet_bridge' || f.kind) continue
		const g = f.g as number[], n = g.length
		const a: Pt = [g[0], g[1]], b: Pt = [g[n - 2], g[n - 1]]
		ends.push(a, b)
		if (Math.min(nearest(ring, a).d, nearest(ring, b).d) > REACH) continue
		const [root, door] = toStand(a) >= toStand(b) ? [a, b] : [b, a]
		bridges.push({ f, root, door })
	}

	// Where the map has none: at its stands facing the wall, bridges laid out as its own are.
	for (const s of stands) {
		if (s.a == null) continue
		const p: Pt = [s.g[0], s.g[1]]
		const wall = nearest(ring, p)
		const fwd: Pt = [Math.cos(s.a), Math.sin(s.a)], left: Pt = [Math.sin(s.a), -Math.cos(s.a)]
		if (wall.d > STAND_FROM_WALL || dot(sub(wall.q, p), fwd) <= 0) continue
		if (ends.some((e) => Math.hypot(e[0] - p[0], e[1] - p[1]) < HAS_BRIDGE)) continue
		const at = ([back, out]: Pt): Pt => along(along(p, fwd, -back), left, out)
		for (const { root, door } of PARKED[wall.d > FAR ? 0 : 1]) bridges.push({ ref: s.ref, root: at(root), door: at(door) })
	}

	// In groups by gate.
	const groups: Bridge[][] = []
	for (const br of bridges) {
		const near = groups.filter((g) => g.some((o) => Math.hypot(o.root[0] - br.root[0], o.root[1] - br.root[1]) < SAME_GATE))
		const merged = near.flat().concat(br)
		for (const g of near) groups.splice(groups.indexOf(g), 1)
		groups.push(merged)
	}

	// The map's own links (small, unnamed, touching the terminal): each reshaped to its gate's.
	const own = features.filter((f) => {
		if (f === t1 || f.k !== 'building' || f.name || (f.area ?? Infinity) > MAX_OWN) return false
		const r = (f.g as number[][])[0]
		for (let i = 0; i < r.length; i += 2) if (nearest(ring, [r[i], r[i + 1]]).d < 1) return true
		return false
	})
	for (const f of own) {
		f.kind = T1_LINK
		f.h = T1_LINK_HEIGHT
	}

	const parts: Part[] = []
	for (const group of groups) {
		// Square out of the nearest point of the wall towards the roots, to its end.
		const c: Pt = [group.reduce((s, br) => s + br.root[0], 0) / group.length, group.reduce((s, br) => s + br.root[1], 0) / group.length]
		const w = nearest(ring, c).q
		const D = Math.hypot(c[0] - w[0], c[1] - w[1])
		if (D < 1) continue
		const out: Pt = [(c[0] - w[0]) / D, (c[1] - w[1]) / D]
		const across: Pt = [-out[1], out[0]]
		const corner = (k: number, a: number) => along(along(w, out, k), across, a)
		const outline = flat([corner(-INTO, -WIDTH / 2), corner(LINK_OUT, -WIDTH / 2), corner(LINK_OUT, WIDTH / 2), corner(-INTO, WIDTH / 2), corner(-INTO, -WIDTH / 2)])
		const mine = own.find((f) => group.some((br) => (f.g as number[][]).some((r) => nearest(r, br.root).d < OWN_LINK)))
		if (mine) mine.g = [outline]
		else parts.push({ k: 'building', kind: T1_LINK, h: T1_LINK_HEIGHT, g: [outline] })

		// Its bridges from its end: one from the middle of its end face, to its door; more side by side, all one way
		// (from the end's middle to the middle of their doors), each as far as its door lies that way, in the order
		// their doors lie across it.
		const end = corner(LINK_OUT, 0)
		const runs: { root: Pt; to: Pt; br: Bridge }[] = []
		if (group.length === 1) runs.push({ root: end, to: group[0].door, br: group[0] })
		else {
			const mid: Pt = [group.reduce((s, br) => s + br.door[0], 0) / group.length, group.reduce((s, br) => s + br.door[1], 0) / group.length]
			const m = Math.hypot(mid[0] - end[0], mid[1] - end[1]) || 1
			const u: Pt = [(mid[0] - end[0]) / m, (mid[1] - end[1]) / m], n: Pt = [-u[1], u[0]]
			const span = (group.length - 1) * CLEAR
			const roots = rootsAcross(dot(u, across), dot(u, out), span).map(([k, a]) => corner(k, a))
			roots.sort((p, q) => dot(sub(p, end), n) - dot(sub(q, end), n))
			const order = [...group].sort((p, q) => dot(sub(p.door, end), n) - dot(sub(q.door, end), n))
			order.forEach((br, i) => runs.push({ root: roots[i], to: along(roots[i], u, Math.max(dot(sub(br.door, roots[i]), u), 4)), br }))
		}
		for (const run of runs) {
			const { root, br } = run
			let to = run.to
			// Short of any aircraft it would reach in on.
			const L = Math.hypot(to[0] - root[0], to[1] - root[1])
			const u: Pt = [(to[0] - root[0]) / L, (to[1] - root[1]) / L]
			let t = L
			for (const s of stands) {
				if (s.a == null) continue
				const fwd: Pt = [Math.cos(s.a), Math.sin(s.a)], left: Pt = [Math.sin(s.a), -Math.cos(s.a)]
				const back = -dot(sub(to, s.g as Pt), fwd), side = dot(sub(to, s.g as Pt), left)
				if (back < FUSELAGE[0] || back > FUSELAGE[1] || Math.abs(side) >= OFF_AIRCRAFT) continue
				const from = dot(sub(root, s.g as Pt), left), rate = dot(u, left)
				if (Math.abs(from) < OFF_AIRCRAFT || Math.abs(rate) < 0.05) continue
				const k = (Math.sign(from) * OFF_AIRCRAFT - from) / rate
				if (k > 4) t = Math.min(t, k)
			}
			to = along(root, u, t)
			const g = flat([root, to])
			if (br.f) br.f.g = g
			else parts.push({ k: 'jet_bridge', kind: T1_BRIDGE, ref: br.ref, g })
		}
	}
	return parts
}
