// The Transportation Center (교통센터) in the crescent's hollow in front of Terminal 1, built the way its pictures show
// it (references/icn_traffic_center.jpeg and icn_traffic_center_topview.png from above, and a photograph from the
// ground): one smooth silver shell rising steeply from the ground into a broad mound over the body and running out
// along the two long wings that follow the terminal's curve, its wings cut off at their ends in arches of glass. On
// the mound, a great field of pale glass over the side towards the terminal, crossed by white ribs along the wings,
// with a row of dark windows down the eave below it; a funnel-shaped skylight standing up on a leaning neck, its
// dish a tilted oval of glass; and over the head, towards the car parks, a shield of glass ribbed the same way.
// Beside the wings, the dark glass vaults over the sunken gardens, capped in metal at both ends. The map has its
// footprint as one polygon, and the gardens' roofs as two unnamed buildings beside the wings. Lit like every other
// building, its edges inked and, close in, the edges of its glass and its mullions drawn as fine lines
// (lined-mesh.ts).
import * as THREE from 'three'
import { Builder } from './buildings.ts'
import { LinedMesh } from './lined-mesh.ts'
import type { Feature, MapData } from './map-data.ts'
import { buildShell, inside, outward, poleOf, type Pt, ringArea, ringOf, type Shell, shellOver } from './shell.ts'
import { isTerminal1 } from './terminal1.ts'

const SHELL = '#d5dfe5'
const UNDERSIDE = '#c3ced5'
const BASE = '#3f5a6c'
const ARCH_GLASS = '#4a6f86'
const GLASS = '#a6ccd3'
const RIB = '#f3f6f6'
const EAVE_GLASS = '#3d5869'
const FUNNEL_GLASS = '#97bfb8'
const RIM = '#f2f5f4'
const GARDEN_GLASS = '#56788b'
const GARDEN_CAP = '#c9d4db'
const GARDEN_RIM = '#dde4e4'
const INK = '#2c3e48'

/** The shell: the eave's height at its foot, how much higher the mound rises and how far in it gets there, how
 * steeply it rises from the edge, how far in its foot eases, and how far the distance in is smoothed (rounding the
 * wings' ridges). */
const MAIN = { eave: 1.2, rise: 24, reach: 55, power: 0.5, toe: 3, soften: 6 }
/** A wing's rounded tip is cut off square this far back from its end, and the cut glazed. */
const CUT = 6
/** Distances below are measured from the crown, across the wings (towards the terminal) and along them. The glass
 * field on the terminal's side: kept this far in from the edge; its near edge this far out at the middle and
 * receding up the sides (a rounded point towards the funnel); its white ribs, along the wings, this far apart and
 * this wide. */
const FIELD = { margin: 12, near: 10, recede: 0.4, round: 14, pitch: 9, rib: 1 }
/** The shield of glass over the head: its middle this far out (towards the head), its half-sizes along the wings
 * and across them, kept this far in from the edge; its ribs. */
const SHIELD = { at: -58, along: 22, across: 20, margin: 7, pitch: 7, rib: 0.8 }
/** The funnel skylight, this far out (towards the head): its neck's radius, how high it stands and how far it leans
 * (towards the terminal); its dish's half-sizes along the wings and across them, its depth, and how much higher its
 * terminal end stands than its middle. */
const FUNNEL = { at: -12, neck: 4.5, up: 10, lean: 4, along: 12, across: 17, deep: 4, tilt: 2.2 }
/** The dark windows down the eave facing the terminal: their size, how far apart, and how far in from the edge;
 * none on an edge that faces the terminal less squarely than this, or lies less far out towards it. */
const EAVE_WINDOW = { size: 2.6, pitch: 4.4, inset: 3.8, facing: 0.55, out: 30 }
/** The gardens' glass vaults, and how much of each one's length is metal cap, at either end. */
const GARDEN = { eave: 1.2, rise: 6, reach: 14, power: 0.6, toe: 1.5, soften: 3 }
const CAP = 0.13
/** Fine lines apart: mullions in the arches, the diamond grid on the gardens' glass. */
const MULLION = 2.5
const GRID = 3

type V3 = [number, number, number]

/** Is this the feature for the Transportation Center? */
export const isTrafficCenter = (f: Feature) => f.k === 'building' && f.name === '교통센터'

const box = (r: Pt[]) => {
	let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
	for (const [x, y] of r) (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y))
	return [x0, y0, x1, y1]
}
const dot = (p: Pt, q: Pt) => p[0] * q[0] + p[1] * q[1]

/** The sunken gardens' roofs: unnamed buildings that lie within the center's own bounds, beside its wings. */
function gardensOf(map: MapData, main: Pt[]): Feature[] {
	const [x0, y0, x1, y1] = box(main)
	return map.features.filter((f) => {
		if (f.k !== 'building' || f.name || isTrafficCenter(f)) return false
		const [a, b, c, d] = box(ringOf(f.g[0]))
		return a > x0 - 20 && b > y0 - 20 && c < x1 + 20 && d < y1 + 20 && Math.abs(ringArea(ringOf(f.g[0]))) < 10000
	})
}

/**
 * The outline with each wing's rounded tip cut off square, `CUT` back from it, the cut edges (glazed, open to the
 * roof), and the way along the wings from one tip to the other: the tip furthest from the middle, and the furthest
 * on the far side.
 */
function cutWings(ring: Pt[], middle: Pt): { ring: Pt[]; open: Set<number>; along: Pt } {
	const n = ring.length
	const dist = ring.map((p) => Math.hypot(p[0] - middle[0], p[1] - middle[1]))
	const dir = (p: Pt) => Math.atan2(p[1] - middle[1], p[0] - middle[0])
	const a = dist.indexOf(Math.max(...dist))
	let b = -1
	ring.forEach((p, i) => {
		const diff = Math.abs(Math.atan2(Math.sin(dir(p) - dir(ring[a])), Math.cos(dir(p) - dir(ring[a]))))
		if (diff > (2 * Math.PI) / 3 && (b < 0 || dist[i] > dist[b])) b = i
	})
	// For each tip, the run of points within the cut, and the two points where the cut crosses the outline.
	const dropped = new Array<number>(n).fill(-1)
	const cuts: { from: number; points: [Pt, Pt] }[] = []
	for (const t of [a, b]) {
		if (t < 0 || dropped[t] >= 0) continue
		const u: Pt = [(ring[t][0] - middle[0]) / dist[t], (ring[t][1] - middle[1]) / dist[t]]
		const back = (k: number) => dist[t] - ((ring[k][0] - middle[0]) * u[0] + (ring[k][1] - middle[1]) * u[1])
		let last = t, first = t
		for (let guard = 0; back((last + 1) % n) < CUT && guard < n; guard++) last = (last + 1) % n
		for (let guard = 0; back((first + n - 1) % n) < CUT && guard < n; guard++) first = (first + n - 1) % n
		const cross = (inner: number, outer: number): Pt => {
			const k = (CUT - back(inner)) / (back(outer) - back(inner))
			return [ring[inner][0] + (ring[outer][0] - ring[inner][0]) * k, ring[inner][1] + (ring[outer][1] - ring[inner][1]) * k]
		}
		for (let k = first; ; k = (k + 1) % n) {
			dropped[k] = cuts.length
			if (k === last) break
		}
		cuts.push({ from: first, points: [cross(first, (first + n - 1) % n), cross(last, (last + 1) % n)] })
	}
	const out: Pt[] = []
	const open = new Set<number>()
	for (let k = 0; k < n; k++) {
		if (dropped[k] < 0) out.push(ring[k])
		else if (cuts[dropped[k]].from === k) {
			open.add(out.length)
			out.push(...cuts[dropped[k]].points)
		}
	}
	const along: Pt = b < 0 ? [1, 0] : [ring[a][0] - ring[b][0], ring[a][1] - ring[b][1]]
	const L = Math.hypot(along[0], along[1]) || 1
	return { ring: out, open, along: [along[0] / L, along[1] / L] }
}

/** The walls under the shell: a low glazed base along its foot, and across each wing's cut end a wall of glass up
 * to the shell, its top an arch, with its mullions. */
function walls(b: Builder, lines: number[], ring: Pt[], shell: Shell, open: Set<number>) {
	const n = outward(ring)
	for (let i = 0; i < ring.length; i++) {
		const [p, q] = [ring[i], ring[(i + 1) % ring.length]]
		const nn: V3 = [n[i][0], 0, n[i][1]]
		if (!open.has(i)) {
			b.quad([p[0], 0, p[1]], [q[0], 0, q[1]], [q[0], MAIN.eave, q[1]], [p[0], MAIN.eave, p[1]], nn, BASE)
			continue
		}
		const L = Math.hypot(q[0] - p[0], q[1] - p[1])
		const steps = Math.max(1, Math.ceil(L / 1.5))
		const at = (k: number): Pt => [p[0] + ((q[0] - p[0]) * k) / steps, p[1] + ((q[1] - p[1]) * k) / steps]
		for (let k = 0; k < steps; k++) {
			const [s, t] = [at(k), at(k + 1)]
			const hs = shell.height(s), ht = shell.height(t)
			b.quad([s[0], 0, s[1]], [t[0], 0, t[1]], [t[0], ht, t[1]], [s[0], hs, s[1]], nn, ARCH_GLASS)
		}
		for (let s = MULLION; s < L; s += MULLION) {
			const m: Pt = [p[0] + ((q[0] - p[0]) * s) / L + n[i][0] * 0.06, p[1] + ((q[1] - p[1]) * s) / L + n[i][1] * 0.06]
			lines.push(m[0], 0.2, m[1], m[0], shell.height(m) - 0.2, m[1])
		}
	}
}

/** The row of dark windows down the eave facing the terminal, laid on the shell. */
function eaveWindows(b: Builder, ring: Pt[], shell: Shell, open: Set<number>, out: (p: Pt) => number, across: Pt) {
	const W = EAVE_WINDOW
	const n = outward(ring)
	const placed: Pt[] = []
	const lift = (p: Pt): V3 => [p[0], shell.height(p) + 0.15, p[1]]
	for (let i = 0; i < ring.length; i++) {
		const [p, q] = [ring[i], ring[(i + 1) % ring.length]]
		if (open.has(i) || dot(n[i], across) < W.facing || out(p) < W.out || out(q) < W.out) continue
		const L = Math.hypot(q[0] - p[0], q[1] - p[1])
		const e: Pt = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], into: Pt = [-n[i][0], -n[i][1]]
		for (let t = W.pitch / 2; t < L; t += W.pitch) {
			const m: Pt = [p[0] + e[0] * t + into[0] * W.inset, p[1] + e[1] * t + into[1] * W.inset]
			if (shell.inset(m) < W.inset - 0.5 || placed.some((x) => Math.hypot(x[0] - m[0], x[1] - m[1]) < W.pitch * 0.8)) continue
			placed.push(m)
			const h = W.size / 2
			const at = (i: number, j: number): Pt => [m[0] + e[0] * h * i + into[0] * h * j, m[1] + e[1] * h * i + into[1] * h * j]
			const [c0, c1, c2, c3] = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)]
			b.triSmooth(lift(c0), lift(c1), lift(c2), shell.normal(c0), shell.normal(c1), shell.normal(c2), EAVE_GLASS)
			b.triSmooth(lift(c0), lift(c2), lift(c3), shell.normal(c0), shell.normal(c2), shell.normal(c3), EAVE_GLASS)
		}
	}
}

/** The funnel skylight standing on the shell at `c`: a leaning neck, a dish flaring out from its top to a tilted
 * oval, a white lip, and a shallow dome of glass inside it. */
function funnel(b: Builder, c: Pt, base: number, along: Pt, across: Pt) {
	const F = FUNNEL
	const N = 32
	const oval = (o: Pt, ra: number, rc: number, y: number, tilt: number) => Array.from({ length: N }, (_, k) => {
		const a = (k / N) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a)
		return [o[0] + along[0] * ca * ra + across[0] * sa * rc, y + tilt * sa, o[1] + along[1] * ca * ra + across[1] * sa * rc] as V3
	})
	const away = (from: V3, a: V3, p: V3, q: V3): V3 => {
		const ux = p[0] - a[0], uy = p[1] - a[1], uz = p[2] - a[2], vx = q[0] - a[0], vy = q[1] - a[1], vz = q[2] - a[2]
		let n: V3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
		const L = Math.hypot(...n) || 1
		n = [n[0] / L, n[1] / L, n[2] / L]
		const m = [(a[0] + q[0]) / 2 - from[0], (a[1] + q[1]) / 2 - from[1], (a[2] + q[2]) / 2 - from[2]]
		return n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0 ? [-n[0], -n[1], -n[2]] : n
	}
	const rows = (rs: V3[][], color: string, from: V3) => {
		for (let i = 0; i < rs.length - 1; i++)
			for (let k = 0; k < N; k++) {
				const j = (k + 1) % N
				const [p, q, s, t] = [rs[i][k], rs[i][j], rs[i + 1][j], rs[i + 1][k]]
				if (Math.hypot(s[0] - t[0], s[2] - t[2]) < 1e-6) b.tri(p, q, s, away(from, p, q, s), color)
				else b.quad(p, q, s, t, away(from, p, q, s), color)
			}
	}
	const top: Pt = [c[0] + across[0] * F.lean, c[1] + across[1] * F.lean]
	const y0 = base - 1.5, y1 = base + F.up, y2 = y1 + F.deep
	const inner = [F.along - 1.2, F.across - 1.2]
	// The neck, facing out from its own axis.
	rows([oval(c, F.neck, F.neck, y0, 0), oval(top, F.neck, F.neck, y1, 0)], SHELL, [(c[0] + top[0]) / 2, (y0 + y1) / 2, (c[1] + top[1]) / 2])
	// The dish's underside, facing out and down, away from a point high over its middle.
	rows([oval(top, F.neck * 1.05, F.neck * 1.05, y1, 0), oval(top, F.along, F.across, y2, F.tilt)], UNDERSIDE, [top[0], y2 + F.across * 2, top[1]])
	// Its white lip, and the glass dome inside it.
	rows([oval(top, F.along, F.across, y2, F.tilt), oval(top, F.along, F.across, y2 + 0.7, F.tilt)], RIM, [top[0], y2, top[1]])
	rows([oval(top, F.along, F.across, y2 + 0.7, F.tilt), oval(top, inner[0], inner[1], y2 + 0.7, F.tilt)], RIM, [top[0], y2 - 10, top[1]])
	const dome = [0, 1, 2, 3, 4].map((i) => {
		const th = (i / 4) * (Math.PI / 2), k = Math.cos(th)
		return oval(top, inner[0] * k, inner[1] * k, y2 + 0.7 + 1.2 * Math.sin(th), F.tilt * k)
	})
	rows(dome, FUNNEL_GLASS, [top[0], y2 - 10, top[1]])
}

/** A garden's vault: a low rounded shell of dark glass on a white rim, capped in metal at both ends, with a fine
 * diamond grid on its glass. */
function garden(b: Builder, lines: number[], ring: Pt[]) {
	const shell = shellOver(ring, GARDEN)
	// Its long axis, from the spread of its outline.
	let cx = 0, cy = 0
	for (const [x, y] of ring) (cx += x / ring.length), (cy += y / ring.length)
	let sxx = 0, sxy = 0, syy = 0
	for (const [x, y] of ring) (sxx += (x - cx) ** 2), (sxy += (x - cx) * (y - cy)), (syy += (y - cy) ** 2)
	const th = 0.5 * Math.atan2(2 * sxy, sxx - syy)
	const u: Pt = [Math.cos(th), Math.sin(th)], w: Pt = [-u[1], u[0]]
	let lo = Infinity, hi = -Infinity, half = 0
	for (const [x, y] of ring) {
		const s = (x - cx) * u[0] + (y - cy) * u[1]
		lo = Math.min(lo, s)
		hi = Math.max(hi, s)
		half = Math.max(half, Math.abs((x - cx) * w[0] + (y - cy) * w[1]))
	}
	const cap = (hi - lo) * CAP
	const along = (p: Pt) => (p[0] - cx) * u[0] + (p[1] - cy) * u[1]
	const glass = (p: Pt) => along(p) > lo + cap && along(p) < hi - cap
	const c0 = cx * u[0] + cy * u[1]
	buildShell(b, ring, shell, 2, { color: (p) => (glass(p) ? GARDEN_GLASS : GARDEN_CAP), cuts: [{ n: u, c: c0 + lo + cap }, { n: u, c: c0 + hi - cap }] })
	const n = outward(ring)
	for (let i = 0; i < ring.length; i++) {
		const [p, q] = [ring[i], ring[(i + 1) % ring.length]]
		b.quad([p[0], 0, p[1]], [q[0], 0, q[1]], [q[0], GARDEN.eave, q[1]], [p[0], GARDEN.eave, p[1]], [n[i][0], 0, n[i][1]], GARDEN_RIM)
	}
	// The grid: two families of lines slanting either way across the vault, on its glass only.
	const R = Math.max(hi - lo, half * 2)
	for (const slant of [0.9, -0.9]) {
		const d: Pt = [u[0] * Math.cos(slant) - u[1] * Math.sin(slant), u[1] * Math.cos(slant) + u[0] * Math.sin(slant)]
		const o: Pt = [-d[1], d[0]]
		for (let off = -R; off <= R; off += GRID) {
			let prev: V3 | null = null
			for (let t = -R; t <= R; t += 1) {
				const p: Pt = [cx + o[0] * off + d[0] * t, cy + o[1] * off + d[1] * t]
				const v: V3 | null = glass(p) && inside(ring, p) && shell.inset(p) > 0.4 ? [p[0], shell.height(p) + 0.06, p[1]] : null
				if (prev && v) lines.push(...prev, ...v)
				prev = v
			}
		}
	}
}

/** The Transportation Center in `material` (the other buildings'), with the features it stands for; or null if the
 * map has none. */
export function trafficCenter(map: MapData, material: THREE.Material): { mesh: LinedMesh; owns: (f: Feature) => boolean } | null {
	const f = map.features.find(isTrafficCenter)
	if (!f) return null
	const outline = ringOf(f.g[0])
	if (outline.length < 4) return null
	const b = new Builder()
	const lines: number[] = []

	// The mound's crown, the way along the wings, and the way across them towards the terminal.
	const crown = poleOf(outline)
	const { ring, open, along } = cutWings(outline, crown)
	let across: Pt = [-along[1], along[0]]
	const t1 = map.features.find(isTerminal1)
	if (t1) {
		let x = 0, y = 0
		const r = ringOf(t1.g[0])
		for (const p of r) (x += p[0] / r.length), (y += p[1] / r.length)
		if (dot([x - crown[0], y - crown[1]], across) < 0) across = [-across[0], -across[1]]
	}
	const alongOf = (p: Pt) => dot([p[0] - crown[0], p[1] - crown[1]], along)
	const out = (p: Pt) => dot([p[0] - crown[0], p[1] - crown[1]], across)

	const shell = shellOver(ring, { ...MAIN, open })

	// The glass: the field on the terminal's side and the shield over the head, as one field over the roof (where
	// either is), and their ribs as lines across the wings' way that the roof is cut along.
	const field = (p: Pt) => {
		const a = alongOf(p), s = out(p), inset = shell.inset(p)
		const edge = FIELD.near + FIELD.recede * (Math.hypot(a, FIELD.round) - FIELD.round)
		const onField = Math.min(inset - FIELD.margin, (s - edge) / Math.hypot(1, FIELD.recede))
		const e = Math.hypot(a / SHIELD.along, (s - SHIELD.at) / SHIELD.across)
		const onShield = Math.min(inset - SHIELD.margin, (1 - e) * Math.min(SHIELD.along, SHIELD.across))
		return Math.max(onField, onShield)
	}
	const ribs: { at: number; width: number }[] = []
	const furthest = Math.max(...ring.map(out))
	for (let s = FIELD.near + FIELD.pitch; s < furthest; s += FIELD.pitch) ribs.push({ at: s, width: FIELD.rib })
	for (let k = -4; k <= 4; k++) ribs.push({ at: SHIELD.at + k * SHIELD.pitch, width: SHIELD.rib })
	const c0 = dot(crown, across)
	const cuts = ribs.flatMap((r) => [{ n: across, c: c0 + r.at - r.width / 2 }, { n: across, c: c0 + r.at + r.width / 2 }])
	const color = (p: Pt) => (ribs.some((r) => Math.abs(out(p) - r.at) < r.width / 2) ? RIB : GLASS)
	buildShell(b, ring, shell, 3, { color: (p, [glass]) => (glass ? color(p) : SHELL), cuts, fields: [field], lines })
	walls(b, lines, ring, shell, open)
	eaveWindows(b, ring, shell, open, out, across)
	const fc: Pt = [crown[0] + across[0] * FUNNEL.at, crown[1] + across[1] * FUNNEL.at]
	funnel(b, fc, shell.height(fc), along, across)

	const gardens = gardensOf(map, ring)
	for (const g of gardens) garden(b, lines, ringOf(g.g[0]))

	const own = new Set<Feature>([f, ...gardens])
	const mesh = new LinedMesh(b.geometry(), material, { ink: [0.5, 0.75], crease: 40, smooth: true, detail: { points: lines, color: INK } })
	return { mesh, owns: (x) => own.has(x) }
}
