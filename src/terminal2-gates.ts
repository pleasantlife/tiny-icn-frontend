// Terminal 2's gates on the piers round the landside, the latest part of the building (opened in 2024), which the map
// has only as gate points: no stands, no lead-in lines, no boarding bridges, and its points there are out by up to
// 50 m. Where their fixed links leave the walls, which way they point and which gates board through each are read
// off the airport's indoor map (3rd floor; references/icn_terminal2_indoor_*.png), fitted to the map. Each gate
// boards from the stand of the same number. Down each pier's outer side from the hall the links stand 55–95 m apart,
// for wide-bodies; round its tip they fan out, and some serve two gates, each with its own stand (the flight board
// has both in use at once). Gates 226 and 273 are inside the hall with no link, and so have no stand here.
//   Down the outer side an aircraft stands square to the wall with the link on its left. The link there with two
//   gates (224 and 223, 275 and 274, by the hall) is taken for one wide-body's stand that two narrower aircraft may
//   share instead: the flight board puts wide-bodies on the first and nothing on the second, so both numbers are
//   given the one stand. Round the tip the stands fan out round the court in the middle of the tip, each turned
//   halfway from facing it towards the way its link points, a link's two gates one either side of it, each as near
//   its link as the aircraft beside it allows (an A321's wings: wide-bodies at neighbouring gates along the side may
//   still overlap at their wingtips), and its bridge reaches over from the link's end.
// At each gate, as at the concourse's (concourse-plan.ts), an aircraft nosed in, a line painted to lead it in, the
// fixed link out of the wall (longer than the concourse's, as the indoor map draws them, so the aircraft stand
// further out), and a boarding bridge from the link's end to the door nearer it. A stand the map has
// near its gate is left as the map has it; the map's 208–215 are a row of remote stands across the apron, numbered
// so before these piers were built, and the stands here take those numbers over (map-data.ts keeps the last stand of
// a number). Pure geometry, no three.js, so it can be checked on its own.
import type { Part } from './concourse-plan.ts'
import { toWorld, trackToAngle } from './geo.ts'
import type { Feature } from './map-data.ts'
import { hit, isTerminal2, planT2, type Pt, type T2Pier } from './terminal2-plan.ts'

/** The fixed links made here, drawn with Terminal 2 (terminal2.ts), and their height; the boarding bridges. */
export const T2_LINK = 't2-link'
export const T2_LINK_HEIGHT = 9
export const T2_BRIDGE = 't2-bridge'
/** Made here, and drawn with Terminal 2 rather than raised from its outline. */
export const isTerminal2Part = (f: Feature) => f.k === 'building' && f.kind === T2_LINK

/** A fixed link: where it leaves the wall, which way it points (true track, degrees), and the gates it serves. */
interface Link {
	at: [lat: number, lon: number]
	track: number
	gates: string[]
}

/**
 * Each pier's links, from the indoor map: down its outer side from the hall, then round its tip. Of a link's two
 * gates, along the side the first is the wide-body's; round the tip the first is on the side of the link before it.
 */
const PIERS: { side: Link[]; tip: Link[] }[] = [
	{
		side: [
			{ at: [37.466088, 126.431014], track: 225, gates: ['225'] },
			{ at: [37.466743, 126.430311], track: 231, gates: ['224', '223'] },
			{ at: [37.467302, 126.429772], track: 233, gates: ['222'] },
			{ at: [37.467842, 126.429199], track: 232, gates: ['221'] },
			{ at: [37.468323, 126.428705], track: 230, gates: ['220'] },
			{ at: [37.468745, 126.428273], track: 225, gates: ['219'] },
			{ at: [37.469263, 126.427666], track: 227, gates: ['218'] },
			{ at: [37.469686, 126.427134], track: 228, gates: ['217'] },
		],
		tip: [
			{ at: [37.469948, 126.427026], track: 270, gates: ['216'] },
			{ at: [37.470176, 126.427121], track: 291, gates: ['215', '214'] },
			{ at: [37.470342, 126.427253], track: 329, gates: ['213'] },
			{ at: [37.470471, 126.427539], track: 338, gates: ['212', '211'] },
			{ at: [37.470577, 126.427854], track: 337, gates: ['210'] },
			{ at: [37.470598, 126.428237], track: 15, gates: ['209', '208'] },
		],
	},
	{
		side: [
			{ at: [37.47076, 126.437099], track: 55, gates: ['275', '274'] },
			{ at: [37.471252, 126.436676], track: 54, gates: ['276'] },
			{ at: [37.471756, 126.436234], track: 56, gates: ['277'] },
			{ at: [37.472283, 126.435779], track: 56, gates: ['278'] },
			{ at: [37.472689, 126.435435], track: 61, gates: ['279'] },
			{ at: [37.473081, 126.435083], track: 61, gates: ['280'] },
			{ at: [37.473495, 126.434765], track: 60, gates: ['281'] },
			{ at: [37.474034, 126.434385], track: 63, gates: ['282'] },
		],
		tip: [
			{ at: [37.474211, 126.434156], track: 5, gates: ['283', '284'] },
			{ at: [37.474204, 126.433835], track: 355, gates: ['285', '286'] },
			{ at: [37.473957, 126.433417], track: 302, gates: ['287', '288'] },
			{ at: [37.473763, 126.433269], track: 308, gates: ['289'] },
			{ at: [37.473507, 126.433169], track: 268, gates: ['290', '291'] },
		],
	},
]

/** How far out from the wall an aircraft's nose wheel stops (further than at the concourse: the indoor map draws these
 * links 20–30 m long, and round a tip nine aircraft only fit about their links this far out); its lead-in line out
 * from there. */
const NOSE_OUT = 40
const LEAD = 55
/** How far to the side of a link its aircraft's centre line is: one with the link on its left, or each of two. */
const LINK_SIDE = 9
const PAIR_SIDE = 21
/** Round a tip: how far behind the nose wheel the wings are, and how far apart neighbours' wings and nose wheels
 * must be (an A321's span is 36 m); how far at a time stands are turned apart to make room, and how many times
 * they are drawn back towards their links and pushed apart again. */
const WING_BACK = 20
const WING_GAP = 38
const NOSE_GAP = 20
const NUDGE = 0.25 * (Math.PI / 180)
const ROUNDS = 60
/** How far round a tip an aircraft turns from facing the court's middle towards the way its link points. */
const LEAN = 0.5
/** A map stand of a gate's number this near where the gate's would be is the gate's own. */
const SAME_STAND = 120
/** A fixed link: how far it reaches out of the wall, and half its width. */
const LINK_OUT = 20
const LINK_HALF = 3.5
/** How far the door a bridge reaches is behind the nose wheel and out from the centre line (as at the concourse). */
const DOOR_BACK = 1
const DOOR_OUT = 4.2

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])
const round = (v: number) => Math.round(v * 10) / 10
const flat = (pts: Pt[]) => pts.flatMap(([x, y]) => [round(x), round(y)])
const along = (p: Pt, d: Pt, k: number): Pt => [p[0] + d[0] * k, p[1] + d[1] * k]
/** To the left of `out` turned round: an aircraft facing back along `out` has this on its left (y down the map). */
const leftOf = (out: Pt): Pt => [-out[1], out[0]]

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

/** Where a ray from `from` along unit `d` first meets the outline, or null. */
function wallHit(ring: Pt[], from: Pt, d: Pt): Pt | null {
	const h = hit(ring, from, d, -1)
	return h.edge < 0 ? null : [from[0] + d[0] * h.t, from[1] + d[1] * h.t]
}

/** A link on the map: its foot on the wall, the unit way out along it, and its gates. */
interface Placed {
	root: Pt
	out: Pt
	gates: string[]
}

/** A stand: its aircraft's nose wheel, the unit way from there back along it to its tail, and the link it boards from. */
interface Stand {
	ref: string
	nose: Pt
	out: Pt
	link: Placed
}

/** A link from the table, on the map, its foot moved along it onto the map's wall. */
function place(ring: Pt[], l: Link): Placed {
	const at = toWorld(l.at[0], l.at[1])
	const a = trackToAngle(l.track)
	const out: Pt = [Math.cos(a), Math.sin(a)]
	return { root: wallHit(ring, along(at, out, 40), [-out[0], -out[1]]) ?? at, out, gates: l.gates }
}

/**
 * Where each of a link's aircraft has its centre line meet the wall, near enough: beside the link with the link on its
 * left (along the side, both of its gates), or round the tip one either side of it, the first towards `before` (the
 * link before it, if any) or away from `after`.
 */
function feet(l: Placed, before: Placed | null, after: Placed | null, tip: boolean): Pt[] {
	if (l.gates.length === 1 || !tip) return l.gates.map(() => along(l.root, leftOf(l.out), -LINK_SIDE))
	let across = leftOf(l.out)
	const towards = before ? [before.root[0] - l.root[0], before.root[1] - l.root[1]] : after ? [l.root[0] - after.root[0], l.root[1] - after.root[1]] : [1, 0]
	if (across[0] * towards[0] + across[1] * towards[1] < 0) across = [-across[0], -across[1]]
	return [along(l.root, across, PAIR_SIDE), along(l.root, across, -PAIR_SIDE)]
}

/** A pier's stands: square to the wall down its outer side, fanned round its court at its tip. */
function pierStands(pier: T2Pier, ring: Pt[], links: { side: Placed[]; tip: Placed[] }): Stand[] {
	const stands: Stand[] = []
	const all = [...links.side, ...links.tip]
	links.side.forEach((l, i) => {
		feet(l, all[i - 1] ?? null, all[i + 1] ?? null, false).forEach((foot, k) => stands.push({ ref: l.gates[k], nose: along(foot, l.out, NOSE_OUT), out: l.out, link: l }))
	})
	const last = stands[stands.length - 1]
	if (!last || !links.tip.length) return stands

	// Round the tip, each stand on a line out from the court's middle (or the end of the pier's middle line), at first
	// where its foot by its link would be; then, again and again, drawn back towards there and pushed apart from its
	// neighbours until their wings and nose wheels clear (from the outer side's last, which stays, only away), so
	// where there is not room for all the fan spreads evenly about their links.
	const spine = pier.spine
	const tip = spine[spine.length - 1], back = spine[Math.max(0, spine.length - 4)]
	const T = dist(tip, back) || 1
	const u: Pt = [(tip[0] - back[0]) / T, (tip[1] - back[1]) / T]
	const c: Pt = pier.court
		? [pier.court.reduce((s, p) => s + p[0], 0) / pier.court.length, pier.court.reduce((s, p) => s + p[1], 0) / pier.court.length]
		: along(tip, u, -pier.half[pier.half.length - 1])
	// Angles from straight out along the pier, so they never wrap round; they run from the outer side's towards 0.
	const angle = (p: Pt) => {
		const x = p[0] - c[0], y = p[1] - c[1]
		return Math.atan2(u[0] * y - u[1] * x, u[0] * x + u[1] * y)
	}
	const turn = angle(last.nose) < 0 ? 1 : -1
	const ray = (th: number): Pt => [u[0] * Math.cos(th) - u[1] * Math.sin(th), u[0] * Math.sin(th) + u[1] * Math.cos(th)]
	// Its foot where the line at `th` meets the wall; from there it points halfway between that line and its link.
	const at = (th: number, link: Placed) => {
		const r = ray(th)
		const wall = wallHit(ring, c, r) ?? along(c, r, pier.half[pier.half.length - 1])
		const m: Pt = [r[0] * (1 - LEAN) + link.out[0] * LEAN, r[1] * (1 - LEAN) + link.out[1] * LEAN]
		const L = Math.hypot(m[0], m[1]) || 1
		const out: Pt = [m[0] / L, m[1] / L]
		return { nose: along(wall, out, NOSE_OUT), out }
	}
	const fan: { ref: string; th: number; link: Placed }[] = []
	links.tip.forEach((l, i) => {
		const j = links.side.length + i
		feet(l, all[j - 1] ?? null, all[j + 1] ?? null, true).forEach((foot, k) => fan.push({ ref: l.gates[k], th: angle(foot), link: l }))
	})
	const clear = (a: { nose: Pt; out: Pt }, b: { nose: Pt; out: Pt }) =>
		dist(a.nose, b.nose) >= NOSE_GAP && dist(along(a.nose, a.out, WING_BACK), along(b.nose, b.out, WING_BACK)) >= WING_GAP
	const want = fan.map((f) => f.th)
	const crowded = (i: number) => (i > 0 && (fan[i].th - fan[i - 1].th) * turn < 0) || !clear(i ? at(fan[i - 1].th, fan[i - 1].link) : last, at(fan[i].th, fan[i].link))
	for (let r = 0; r < ROUNDS; r++) {
		fan.forEach((f, i) => (f.th += (want[i] - f.th) * 0.3))
		for (let pass = 0, moved = true; moved && pass < 400; pass++) {
			moved = false
			for (let i = 0; i < fan.length; i++) {
				if (!crowded(i)) continue
				if (i) fan[i - 1].th -= (turn * NUDGE) / 2
				fan[i].th += (turn * NUDGE) / (i ? 2 : 1)
				moved = true
			}
		}
	}
	// Last, strictly: each clear of the one before.
	let prev: { nose: Pt; out: Pt } = last
	for (let i = 0; i < fan.length; i++) {
		if (i > 0 && (fan[i].th - fan[i - 1].th) * turn < 0) fan[i].th = fan[i - 1].th
		let s = at(fan[i].th, fan[i].link)
		for (let k = 0; k < 720 && !clear(prev, s); k++) s = at((fan[i].th += turn * NUDGE), fan[i].link)
		stands.push({ ref: fan[i].ref, nose: s.nose, out: s.out, link: fan[i].link })
		prev = s
	}
	return stands
}

/** Terminal 2's landside gates, as map features: stands, lead-in lines, gate points, fixed links and bridges. */
export function terminal2Parts(features: Feature[]): Part[] {
	const t2 = features.find(isTerminal2)
	if (!t2) return []
	const plan = planT2(t2.g as number[][])
	const land = plan.piers.filter((p) => p.side === 'land')
	if (!land.length) return []
	const points = new Set(features.filter((f) => f.k === 'gate' && f.ref).map((f) => f.ref!))
	const mapStands = features.filter((f) => f.k === 'stand' && f.ref)

	const parts: Part[] = []
	for (const table of PIERS) {
		const links = { side: table.side.map((l) => place(plan.ring, l)), tip: table.tip.map((l) => place(plan.ring, l)) }
		// The pier these links are on: the one whose middle line is nearest them.
		const own = [...links.side, ...links.tip].map((l) => l.root)
		const mid: Pt = [own.reduce((s, p) => s + p[0], 0) / own.length, own.reduce((s, p) => s + p[1], 0) / own.length]
		const pier = land.reduce((best, p) => (dist(nearestOnLine(p.spine, mid), mid) < dist(nearestOnLine(best.spine, mid), mid) ? p : best))

		// The links, out of the wall.
		for (const l of [...links.side, ...links.tip]) {
			const from = along(l.root, l.out, -1), to = along(l.root, l.out, LINK_OUT)
			const side = (q: Pt, s: number) => along(q, leftOf(l.out), LINK_HALF * s)
			parts.push({ k: 'building', kind: T2_LINK, h: T2_LINK_HEIGHT, ref: l.gates.join('/'), g: [flat([side(from, 1), side(to, 1), side(to, -1), side(from, -1), side(from, 1)])] })
		}

		for (const { ref, nose, out, link } of pierStands(pier, plan.ring, links)) {
			if (mapStands.some((s) => s.ref === ref && dist([s.g[0], s.g[1]], nose) < SAME_STAND)) continue
			// The aircraft faces the wall.
			const a = Math.atan2(-out[1], -out[0])
			parts.push({ k: 'stand', ref, g: [round(nose[0]), round(nose[1])], a: Math.round(a * 1000) / 1000 })
			parts.push({ k: 'stand_line', ref, g: flat([along(nose, out, LEAD), nose]) })
			// The bridge, from the link's end to whichever front door is nearer it.
			const end = along(link.root, link.out, LINK_OUT)
			const doors = [1, -1].map((s) => along(along(nose, out, DOOR_BACK), leftOf(out), DOOR_OUT * s))
			const door = dist(doors[0], end) <= dist(doors[1], end) ? doors[0] : doors[1]
			parts.push({ k: 'jet_bridge', kind: T2_BRIDGE, ref, g: flat([end, door]) })
			if (!points.has(ref)) parts.push({ k: 'gate', ref, g: [round(end[0]), round(end[1])] })
		}
	}
	return parts
}
