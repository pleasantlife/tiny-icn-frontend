// A boarding bridge's parts along its line, as in references/icn_boarding_bridge.jpg and icn_boarding_bridge_2.jpeg
// (an apron-drive bridge): a rotunda on a column where it leaves the building or its fixed link, a glass tunnel
// telescoped out of it in two or three sections (each a little bigger than the one it slides over, the way from the
// rotunda out), the cab with its hood of folded canvas at the aircraft's door, and under the outer tunnel the lift
// columns on their two-wheeled bogie. A bridge on the map is a line from its root to the door; the map's own lines run
// either way, so they are first turned to run so (orientBridges). Pure geometry, no three.js: the solid
// (bridges.ts) and its lit windows (window-lights.ts) are both laid out from this.
import type { Feature } from './map-data.ts'

export type Pt = [number, number]

/** A box along the bridge: from `s0` to `s1` metres out from its root, `hw` either side of its line, `z0` to `z1` up. */
export interface Span {
	s0: number
	s1: number
	hw: number
	z0: number
	z1: number
}

export interface BridgePlan {
	root: Pt
	/** The unit way out along it, and the unit way to its left (y down the map). */
	u: Pt
	left: Pt
	len: number
	/** The rotunda's middle (metres out), the radius of the circle its eight sides stand round, its floor and roof. */
	rotunda: { s: number; r: number; z0: number; z1: number } | null
	/** The tunnel's sections from the rotunda out, each a little bigger than the one before. */
	tunnels: Span[]
	cab: Span
	hood: Span
	/** How far out the lift columns stand, under the outer tunnel; null if it is too short to have them. */
	drive: number | null
}

/** A tunnel's or the rotunda's glass, between the skirt along its floor and the band under its roof. */
export const SKIRT = 0.55
export const HEAD = 0.4
/** The posts at either end of a tunnel section's glass. */
export const POST = 0.25

/** The outer tunnel's size; each one in from it is `STEP` smaller all round. */
const TUNNEL = { hw: 1.75, z0: 3.42, z1: 6.58 }
const STEP = 0.14
const CAB = { len: 3, hw: 2, z0: 3.3, z1: 6.75 }
const HOOD = { len: 1.2, hw: 1.72, z0: 3.45, z1: 6.35 }
const ROTUNDA = { r: 2.4, z0: 3.3, z1: 6.9 }
/** How long a bridge must be to have a rotunda, and its tunnel to be in two or three sections. */
const ROTUNDA_FROM = 12
const TWO_FROM = 6
const THREE_FROM = 14
/** How far in from the cab the lift columns stand. */
const DRIVE_BACK = 2

/** A bridge's parts, from its line `g` ([x, y, …] on the map, root first), taken straight from its root to its door. */
export function planBridge(g: number[]): BridgePlan | null {
	const n = g.length
	if (n < 4) return null
	const root: Pt = [g[0], g[1]]
	const dx = g[n - 2] - g[0], dy = g[n - 1] - g[1]
	const len = Math.hypot(dx, dy)
	if (len < 3) return null
	const u: Pt = [dx / len, dy / len]
	const left: Pt = [u[1], -u[0]]

	// From the door in: the hood, then the cab (both shorter on a bridge too short for them whole).
	const hoodLen = Math.min(HOOD.len, len * 0.1)
	const cabLen = Math.min(CAB.len, len * 0.25)
	const hood: Span = { s0: len - hoodLen, s1: len, hw: HOOD.hw, z0: HOOD.z0, z1: HOOD.z1 }
	const cab: Span = { s0: hood.s0 - cabLen, s1: hood.s0, hw: CAB.hw, z0: CAB.z0, z1: CAB.z1 }

	// From the root out: the rotunda, the tunnel starting from its middle.
	const rotunda = len >= ROTUNDA_FROM ? { s: ROTUNDA.r * 0.67, r: ROTUNDA.r, z0: ROTUNDA.z0, z1: ROTUNDA.z1 } : null
	const t0 = rotunda ? rotunda.s : 0
	const run = cab.s0 - t0
	const count = run >= THREE_FROM ? 3 : run >= TWO_FROM ? 2 : 1
	const tunnels: Span[] = []
	for (let i = 0; i < count; i++) {
		const k = count - 1 - i
		tunnels.push({ s0: t0 + (run * i) / count, s1: t0 + (run * (i + 1)) / count, hw: TUNNEL.hw - STEP * k, z0: TUNNEL.z0 + STEP * k, z1: TUNNEL.z1 - STEP * k })
	}
	const outer = tunnels[tunnels.length - 1]
	const drive = outer.s1 - outer.s0 >= 2.5 ? Math.max(outer.s0 + 1, cab.s0 - DRIVE_BACK) : null
	return { root, u, left, len, rotunda, tunnels, cab, hood, drive }
}

/** Where a point `s` out along the bridge and `l` to its left lies on the map. */
export function onMap(p: BridgePlan, s: number, l: number): Pt {
	return [p.root[0] + p.u[0] * s + p.left[0] * l, p.root[1] + p.u[1] * s + p.left[1] * l]
}

/** How near a building's outline a bridge's end must be to be taken for its root. */
const AT_BUILDING = 3

/**
 * Turns the map's own boarding bridges (those not made here, which have no kind) to run from their root to the
 * aircraft's door: the end that touches a building (a fixed link) where only one does, else the end further from
 * the nearest stand, whose point is where an aircraft's nose wheel stops, beside its door.
 */
export function orientBridges(features: Feature[]) {
	const stands = features.filter((f) => f.k === 'stand')
	const buildings = features.filter((f) => f.k === 'building')
	const toStand = (x: number, y: number) => stands.reduce((d, s) => Math.min(d, Math.hypot(s.g[0] - x, s.g[1] - y)), Infinity)
	const atBuilding = (x: number, y: number) =>
		buildings.some((b) => {
			const [x0, y0, x1, y1] = b.box
			if (x < x0 - AT_BUILDING || x > x1 + AT_BUILDING || y < y0 - AT_BUILDING || y > y1 + AT_BUILDING) return false
			return (b.g as number[][]).some((r) => {
				for (let i = 0; i < r.length - 2; i += 2) if (toSegment(x, y, r[i], r[i + 1], r[i + 2], r[i + 3]) < AT_BUILDING) return true
				return false
			})
		})
	for (const f of features) {
		if (f.k !== 'jet_bridge' || f.kind) continue
		const g = f.g as number[], n = g.length
		const a = atBuilding(g[0], g[1]), b = atBuilding(g[n - 2], g[n - 1])
		const firstIsRoot = a !== b ? a : toStand(g[0], g[1]) >= toStand(g[n - 2], g[n - 1])
		if (!firstIsRoot) {
			const out: number[] = []
			for (let i = n - 2; i >= 0; i -= 2) out.push(g[i], g[i + 1])
			f.g = out
		}
	}
}

function toSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
	const ex = bx - ax, ey = by - ay
	const t = Math.max(0, Math.min(1, ((px - ax) * ex + (py - ay) * ey) / (ex * ex + ey * ey || 1)))
	return Math.hypot(px - ax - ex * t, py - ay - ey * t)
}
