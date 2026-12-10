// The concourse (탑승동) built the way it looks (references/icn_concourse.webp), drawn the way the illustration of the
// airport draws the terminals (references/icn_bird_view.png): glass walls in storeys under a white eave band, and
// over them one roof, smooth and rounded at its eaves (shell.ts), pale sage like the photograph's. Down each wing
// run two glazed skylights in pale frames, seams cross it and rooftop units stand in rows; in the middle the hall
// stands a storey higher, wider, its roof arched across and crossed by four bands of glazing, and at each end it
// comes down to the wings' roof in a steep glazed face. A fixed link stands at every gate, and against the hall, on
// the side away from Terminal 1, the apron control tower. Its walls are in storeys, as the night photograph shows
// them (references/icn_concourse_night.png): concrete at the apron, the gate lounges' glass over it, the floor
// slab's edge, and glass up to the eaves, or around the hall its great glass front. Its parts are read from the
// outline (concourse-plan.ts); the boarding bridges are made there too and drawn with the other buildings'. It is
// lit like every other building, its creases drawn in ink and, close in, its mullions, roof seams and glazing bars as
// fine lines (lined-mesh.ts); at night its windows, skylights and fixed links are lit from within, and the floodlight
// masts at the ends of its ramps light the apron around it (window-lights.ts).
import * as THREE from 'three'
import { BRIDGE_BOX, Builder } from './buildings.ts'
import { BRIDGE, type ConcoursePlan, isConcourse, LINK, MAST, MAST_HEIGHT, planConcourse, type Pt, type Span, TOWER, toMap, toPlan } from './concourse-plan.ts'
import { LinedMesh } from './lined-mesh.ts'
import type { Feature, MapData } from './map-data.ts'
import { buildShell, grow, outward, ringOf, shellOver } from './shell.ts'
import { type Kind, PoolBuilder, WindowBuilder } from './window-lights.ts'

// The photograph's colours in the illustration's light: a pale sage roof (greyer than Terminal 2's mint), its
// skylights dark glass in white frames, the hall's bands paler glass; blue-green walls, white trim, blue-grey ink.
const ROOF = '#a6c9c0'
const FRAME = '#d6ece5'
const SKY_GLASS = '#5d8696'
const BAND_GLASS = '#cfe3e6'
const END_GLASS = '#55788a'
const EDGE = '#e6efec'
const SOFFIT = '#3a4a54'
const INK = '#2c3e48'
/** The walls' storeys: concrete at the apron, the gate lounges' glass, the floor slab's edge; then glass to the eaves,
 * or round the hall its front. */
const BASE = '#6f7b80'
const GLASS = '#55788a'
const SLAB = '#c9d2d2'
const UPPER_GLASS = '#5f8292'
const FRONT_GLASS = '#638796'
const STOREYS: { to: number; wall: string; kind: Kind }[] = [
	{ to: 4.2, wall: BASE, kind: 'ground' },
	{ to: 9.6, wall: GLASS, kind: 'lounge' },
	{ to: 10.8, wall: SLAB, kind: 'slab' },
]
const UNIT = '#b4c4c6'
const LINK_GLASS = '#5f7f8d'
const LINK_ROOF = '#dfe7e6'
const SHAFT = '#c9d1d3'
const CAB = '#3b5566'
const CAP = '#eef2f2'
/** The floodlight masts, pale steel, and their lamp heads; how far out from a mast, over the stands, the lit ground's
 * middle is, and how far it reaches along the building and out from it. */
const MAST_POLE = '#d3d8da'
const MAST_HEAD = '#bfc5c8'
const POOL_OUT = 36
const POOL_ALONG = 66
const POOL_ACROSS = 54

/** The roof's edge: its height, how far it overhangs the walls and how deep its white band is. */
const EAVE = 17
const OVERHANG = 2.5
const EDGE_DEPTH = 2.5
/** Its section: a rounded edge (how high it rises, how far in), then a crown that levels off along the middle. */
const ROUND_UP = 3.6
const ROUND_IN = 8
const CROWN_UP = 1.2
const CROWN_IN = 24
/** The hall: how much higher its roof stands, and how much more it arches across. At each end it comes down to the
 * wings' roof from this far inside its end walls to this far outside them, the steeper share of that glazed. */
const HALL_UP = 6
const HALL_ARCH = 3.5
const END_IN = 1
const END_OUT = 8
const END_GLAZED = 0.55
/** The skylights down each wing: how far either side of its middle, how wide their glass and their frames, and how
 * far they stop short of the wings' rounded ends and of the hall. */
const SKY_AT = 11
const SKY_HALF = 1.2
const FRAME_HALF = 2.2
const SKY_END = 14
const SKY_HALL = 10
/** The bands of glass across the hall: where along it, as shares of its length, and how wide. */
const BANDS = [0.2, 0.4, 0.6, 0.8]
const BAND_WIDTH = 5
/** The rooftop units: how far in from the wings' sides, how far apart along each row, and their size. */
const UNIT_IN = 9
const UNIT_EVERY = 40
const UNIT_SIZE: [number, number, number] = [4, 3, 1.5]
/** Fine lines: mullions on the walls, seams across the roof, glazing bars across the glass, apart. */
const MULLION = 7.5
const SEAM = 15
const GLAZING = 3
/** The roof's grid, metres. */
const CELL = 3

type V3 = [number, number, number]


function normalUp(a: V3, b: V3, c: V3): V3 {
	const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
	const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
	let n: V3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
	if (n[1] < 0) n = [-n[0], -n[1], -n[2]]
	const L = Math.hypot(...n) || 1
	return [n[0] / L, n[1] / L, n[2] / L]
}

/** The roof's section: its height over the eave at `d` metres in from it, and its slope there. */
function section(d: number): [number, number] {
	const r = Math.min(1, d / ROUND_IN)
	const c = Math.min(1, d / CROWN_IN)
	const h = ROUND_UP * (1 - (1 - r) ** 3) + CROWN_UP * c * c * (3 - 2 * c)
	const slope = ((3 * ROUND_UP) / ROUND_IN) * (1 - r) ** 2 + (d < CROWN_IN ? (6 * CROWN_UP * c * (1 - c)) / CROWN_IN : 0)
	return [h, slope]
}

/**
 * The hall's roof over the wings': how far up its end it is at t (0 at the foot, 1 at its full height), and how much
 * higher than the wings' roof it stands at a point, with that height's slope along the map's x and y.
 */
function hallRoof(plan: ConcoursePlan, hall: Span) {
	const hm = (hall.s0 + hall.s1) / 2, hh = (hall.s1 - hall.s0) / 2 + OVERHANG
	const run = END_IN + END_OUT
	// From the foot of an end up to full height: steep at the foot, rounding over at the top.
	const end = (t: number) => {
		const x = Math.min(t - (hall.t0 - END_OUT), hall.t1 + END_OUT - t) / run
		return x <= 0 ? 0 : x >= 1 ? 1 : 1 - (1 - x) ** 3
	}
	const up = (t: number, s: number) => end(t) * (HALL_UP + HALL_ARCH * Math.max(0, 1 - ((s - hm) / hh) ** 2))
	const lift = (p: Pt): [number, number, number] => {
		const [t, s] = toPlan(plan, p)
		const dt = up(t + 0.25, s) - up(t - 0.25, s), ds = up(t, s + 0.25) - up(t, s - 0.25)
		return [up(t, s), (dt * plan.u[0] + ds * plan.n[0]) * 2, (dt * plan.u[1] + ds * plan.n[1]) * 2]
	}
	// The glazed face at each end: from its foot up the steeper share of the way.
	const glazed = (t: number) => {
		const g = END_GLAZED * run
		const a = hall.t0 - END_OUT, c = hall.t1 + END_OUT
		return Math.max(Math.min(t - a, a + g - t), Math.min(t - (c - g), c - t))
	}
	return { lift, glazed }
}

/** A box on the ground or on a roof: footprint corners in the plan, from `y0` up to `y1`, its top if one is given. */
function box(b: Builder, plan: ConcoursePlan, corners: Pt[], y0: number, y1: number, wall: string, top?: string) {
	const p = corners.map(([t, s]) => toMap(plan, t, s))
	const c = p.reduce((m, q) => [m[0] + q[0] / p.length, m[1] + q[1] / p.length], [0, 0])
	for (let i = 0; i < p.length; i++) {
		const a = p[i], d = p[(i + 1) % p.length]
		const L = Math.hypot(d[0] - a[0], d[1] - a[1]) || 1
		let n: V3 = [(d[1] - a[1]) / L, 0, -(d[0] - a[0]) / L]
		if (n[0] * ((a[0] + d[0]) / 2 - c[0]) + n[2] * ((a[1] + d[1]) / 2 - c[1]) < 0) n = [-n[0], 0, -n[2]]
		b.quad([a[0], y0, a[1]], [d[0], y0, d[1]], [d[0], y1, d[1]], [a[0], y1, a[1]], n, wall)
	}
	if (top) for (let i = 1; i < p.length - 1; i++) b.tri([p[0][0], y1, p[0][1]], [p[i][0], y1, p[i][1]], [p[i + 1][0], y1, p[i + 1][1]], [0, 1, 0], top)
}

/** Lit windows on the walls of a box: footprint corners in the plan, from `y0` up to `y1`. */
function litWalls(w: WindowBuilder, plan: ConcoursePlan, corners: Pt[], y0: number, y1: number, kind: Kind) {
	const p = corners.map(([t, s]) => toMap(plan, t, s))
	const c = p.reduce((m, q) => [m[0] + q[0] / p.length, m[1] + q[1] / p.length], [0, 0])
	for (let i = 0; i < p.length; i++) {
		const a = p[i], d = p[(i + 1) % p.length]
		const L = Math.hypot(d[0] - a[0], d[1] - a[1]) || 1
		let n: V3 = [(d[1] - a[1]) / L, 0, -(d[0] - a[0]) / L]
		if (n[0] * ((a[0] + d[0]) / 2 - c[0]) + n[2] * ((a[1] + d[1]) / 2 - c[1]) < 0) n = [-n[0], 0, -n[2]]
		w.quad([a[0], y0, a[1]], [d[0], y0, d[1]], [d[0], y1, d[1]], [a[0], y1, a[1]], n, kind, 0, L)
	}
}

/** Fine lines up the walls of a box, `every` metres apart along each side, from `y0` to `y1`, a hair out. */
function boxMullions(seg: (a: V3, c: V3) => void, plan: ConcoursePlan, corners: Pt[], y0: number, y1: number, every: number) {
	const p = corners.map(([t, s]) => toMap(plan, t, s))
	const c = p.reduce((m, q) => [m[0] + q[0] / p.length, m[1] + q[1] / p.length], [0, 0])
	for (let i = 0; i < p.length; i++) {
		const a = p[i], d = p[(i + 1) % p.length]
		const L = Math.hypot(d[0] - a[0], d[1] - a[1])
		if (L < every * 1.5) continue
		let n: Pt = [(d[1] - a[1]) / L, -(d[0] - a[0]) / L]
		if (n[0] * ((a[0] + d[0]) / 2 - c[0]) + n[1] * ((a[1] + d[1]) / 2 - c[1]) < 0) n = [-n[0], -n[1]]
		const steps = Math.round(L / every)
		for (let k = 1; k < steps; k++) {
			const x = a[0] + ((d[0] - a[0]) * k) / steps + n[0] * 0.06, z = a[1] + ((d[1] - a[1]) * k) / steps + n[1] * 0.06
			seg([x, y0, z], [x, y1, z])
		}
	}
}

/** An eight-sided band of the tower: radius r0 at y0 to r1 at y1, about map point c (and its windows, if lit). */
function band(b: Builder, c: Pt, r0: number, y0: number, r1: number, y1: number, color: string, lit?: [WindowBuilder, Kind]) {
	for (let k = 0; k < 8; k++) {
		const a0 = ((k + 0.5) * Math.PI) / 4, a1 = ((k + 1.5) * Math.PI) / 4, am = (a0 + a1) / 2
		const p = (a: number, r: number, y: number): V3 => [c[0] + Math.cos(a) * r, y, c[1] + Math.sin(a) * r]
		// Leaning out as it widens.
		const slope = (r0 - r1) / Math.max(0.01, y1 - y0)
		const L = Math.hypot(1, slope)
		const n: V3 = [Math.cos(am) / L, slope / L, Math.sin(am) / L]
		b.quad(p(a0, r0, y0), p(a1, r0, y0), p(a1, r1, y1), p(a0, r1, y1), n, color)
		if (lit) lit[0].quad(p(a0, r0, y0), p(a1, r0, y0), p(a1, r1, y1), p(a0, r1, y1), n, lit[1], k * 2 * r0 * Math.sin(Math.PI / 8), (k + 1) * 2 * r0 * Math.sin(Math.PI / 8))
	}
}

function lid(b: Builder, c: Pt, r: number, y: number, up: boolean, color: string) {
	const p = (k: number): V3 => [c[0] + Math.cos(((k + 0.5) * Math.PI) / 4) * r, y, c[1] + Math.sin(((k + 0.5) * Math.PI) / 4) * r]
	for (let k = 0; k < 8; k++) b.tri([c[0], y, c[1]], p(k), p(k + 1), [0, up ? 1 : -1, 0], color)
}

function build(f: Feature, parts: Feature[]): { solid: THREE.BufferGeometry; lines: number[]; windows: WindowBuilder; pools: PoolBuilder } | null {
	const outline = (f.g as number[][])[0]
	const plan = planConcourse(outline)
	if (!plan) return null
	const { wing, hall } = plan
	const b = new Builder()
	const w = new WindowBuilder()
	const pools = new PoolBuilder()
	const lines: number[] = []
	const seg = (a: V3, c: V3) => lines.push(a[0], a[1], a[2], c[0], c[1], c[2])
	const inHall = (t: number, margin = 0) => !!hall && t > hall.t0 - margin && t < hall.t1 + margin
	const hallUp = hall ? hallRoof(plan, hall) : null
	const ring = ringOf(outline)
	const eave = grow(ring, OVERHANG)
	const eaveAt = (p: Pt) => EAVE + (hallUp ? hallUp.lift(p)[0] : 0)

	// The walls, in their storeys, up to the soffit under the overhang and the white band; cut every few metres so
	// their top follows the eave (higher round the hall). Their windows' light runs on round the building, so that its
	// pattern does not start again at every corner.
	const normals = outward(ring)
	const v3 = (p: Pt, y: number): V3 => [p[0], y, p[1]]
	const lerp = (a: Pt, c: Pt, t: number): Pt => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]
	let along = 0
	for (let i = 0; i < ring.length; i++) {
		const j = (i + 1) % ring.length
		const L = Math.hypot(ring[j][0] - ring[i][0], ring[j][1] - ring[i][1])
		if (L < 0.01) continue
		const n: V3 = [normals[i][0], 0, normals[i][1]]
		const [tm, sm] = toPlan(plan, lerp(ring[i], ring[j], 0.5))
		const front = inHall(tm, 0.5) && (sm < wing.s0 - 1 || sm > wing.s1 + 1)
		const top = front ? { wall: FRONT_GLASS, kind: 'front' as const } : { wall: UPPER_GLASS, kind: 'clerestory' as const }
		const pieces = Math.max(1, Math.ceil(L / 4))
		for (let k = 0; k < pieces; k++) {
			const [t0, t1] = [k / pieces, (k + 1) / pieces]
			const [w0, w1] = [lerp(ring[i], ring[j], t0), lerp(ring[i], ring[j], t1)]
			const [e0, e1] = [lerp(eave[i], eave[j], t0), lerp(eave[i], eave[j], t1)]
			const [h0, h1] = [eaveAt(e0), eaveAt(e1)]
			const [g0, g1] = [h0 - EDGE_DEPTH, h1 - EDGE_DEPTH]
			const [u0, u1] = [along + t0 * L, along + t1 * L]
			let y = 0
			for (const { to, wall, kind } of STOREYS) {
				const q: V3[] = [v3(w0, y), v3(w1, y), v3(w1, to), v3(w0, to)]
				b.quad(q[0], q[1], q[2], q[3], n, wall)
				w.quad(q[0], q[1], q[2], q[3], n, kind, u0, u1)
				y = to
			}
			const q: V3[] = [v3(w0, y), v3(w1, y), v3(w1, g1), v3(w0, g0)]
			b.quad(q[0], q[1], q[2], q[3], n, top.wall)
			w.quad(q[0], q[1], q[2], q[3], n, top.kind, u0, u1)
			b.quad(v3(w0, g0), v3(w1, g1), v3(e1, g1), v3(e0, g0), [0, -1, 0], SOFFIT)
			// The band reaches a hair over the roof's edge, so no light shows between them where the eave curves.
			b.quad(v3(e0, g0), v3(e1, g1), v3(e1, h1 + 0.1), v3(e0, h0 + 0.1), n, EDGE)
		}
		// The mullions, evenly spaced all the way round, a hair out from the glass, and the floors' lines.
		const p = ring[i], q = ring[j], nn = normals[i]
		const off = (s: number, y: number): V3 => [p[0] + ((q[0] - p[0]) * s) / L + nn[0] * 0.08, y, p[1] + ((q[1] - p[1]) * s) / L + nn[1] * 0.08]
		const topAt = (s: number) => eaveAt(lerp(eave[i], eave[j], s / L)) - EDGE_DEPTH
		for (let s = (MULLION - (along % MULLION)) % MULLION; s < L; s += MULLION) seg(off(s, STOREYS[0].to), off(s, topAt(s)))
		for (const { to } of STOREYS) seg(off(0, to), off(L, to))
		along += L
	}

	// The roof, over the eave's outline.
	const shell = shellOver(eave, { eave: EAVE, rise: 0, reach: 1, power: 1, soften: 8, curve: section, lift: hallUp?.lift })
	const height = (p: Pt) => shell.height(p)
	const at = (t: number, s: number, up = 0.1): V3 => {
		const [x, z] = toMap(plan, t, s)
		return [x, height([x, z]) + up, z]
	}
	const r = (wing.s1 - wing.s0) / 2
	const mid = (wing.s0 + wing.s1) / 2
	const tA = wing.t0 + r, tB = wing.t1 - r
	// The skylights' runs: down the wings' straight, clear of their ends and of the hall's.
	const runs: [number, number][] = hall
		? [[tA + SKY_END, hall.t0 - END_OUT - SKY_HALL], [hall.t1 + END_OUT + SKY_HALL, tB - SKY_END]]
		: [[tA + SKY_END, tB - SKY_END]]
	// How far inside a skylight (its glass, or its frame round it) a point is, metres; negative outside.
	const inSky = (half: number) => (t: number, s: number) => {
		let best = -Infinity
		for (const [a, c] of runs) {
			const into = Math.min(t - a, c - t) - (FRAME_HALF - half)
			for (const side of [-1, 1]) best = Math.max(best, Math.min(into, half - Math.abs(s - mid - side * SKY_AT)))
		}
		return best
	}
	const inFrame = inSky(FRAME_HALF), inGlass = inSky(SKY_HALF)
	const bands = hall ? BANDS.map((k) => hall.t0 + k * (hall.t1 - hall.t0)) : []
	const inBand = (t: number) => bands.some((x) => Math.abs(t - x) < BAND_WIDTH / 2)
	const glazedEnd = (t: number) => !!hallUp && hallUp.glazed(t) > 0
	// Everything painted on the roof has straight edges, along the building or across it: the roof is cut along
	// those lines (narrower than its grid, a skylight would otherwise be missed between two points of it) and each
	// piece painted by where its middle is.
	const lengthwise = (s: number) => ({ n: plan.n, c: s })
	const across = (t: number) => ({ n: plan.u, c: t })
	const ends = hall ? [hall.t0 - END_OUT, hall.t0 - END_OUT + END_GLAZED * (END_IN + END_OUT), hall.t1 + END_OUT - END_GLAZED * (END_IN + END_OUT), hall.t1 + END_OUT] : []
	const cuts = [
		...[-1, 1].flatMap((side) => [-FRAME_HALF, -SKY_HALF, SKY_HALF, FRAME_HALF].map((o) => lengthwise(mid + side * SKY_AT + o))),
		...runs.flatMap(([a, c]) => [a, a + FRAME_HALF - SKY_HALF, c - FRAME_HALF + SKY_HALF, c].map(across)),
		...bands.flatMap((x) => [across(x - BAND_WIDTH / 2), across(x + BAND_WIDTH / 2)]),
		...ends.map(across),
	]
	buildShell(b, eave, shell, CELL, {
		color: (p) => {
			const [t, s] = toPlan(plan, p)
			return glazedEnd(t) ? END_GLASS : inGlass(t, s) > 0 ? SKY_GLASS : inFrame(t, s) > 0 ? FRAME : inBand(t) ? BAND_GLASS : ROOF
		},
		cuts,
	})
	// Their edges in ink: a line over the roof from one point to another in the plan, a piece a metre at a time.
	const onRoof = (t: number, s: number) => shell.inset(toMap(plan, t, s)) > 0.8
	const trace = (t0: number, s0: number, t1: number, s1: number) => {
		const steps = Math.max(1, Math.ceil(Math.hypot(t1 - t0, s1 - s0)))
		let prev: V3 | null = null
		for (let k = 0; k <= steps; k++) {
			const t = t0 + ((t1 - t0) * k) / steps, s = s0 + ((s1 - s0) * k) / steps
			const p = onRoof(t, s) ? at(t, s) : null
			if (p && prev) seg(prev, p)
			prev = p
		}
	}
	const width: [number, number] = [Math.min(wing.s0, hall?.s0 ?? wing.s0) - OVERHANG - 1, Math.max(wing.s1, hall?.s1 ?? wing.s1) + OVERHANG + 1]
	for (const [a, c] of runs) {
		for (const side of [-1, 1]) {
			const m = mid + side * SKY_AT
			for (const o of [FRAME_HALF, SKY_HALF]) {
				const e = FRAME_HALF - o
				trace(a + e, m - o, c - e, m - o)
				trace(a + e, m + o, c - e, m + o)
				trace(a + e, m - o, a + e, m + o)
				trace(c - e, m - o, c - e, m + o)
			}
		}
	}
	for (const x of bands) for (const t of [x - BAND_WIDTH / 2, x + BAND_WIDTH / 2]) trace(t, width[0], t, width[1])
	for (const t of ends) trace(t, wing.s0 - OVERHANG - 1, t, wing.s1 + OVERHANG + 1)

	// Seams across the wings, from eave to eave, but not over the skylights; glazing bars across the skylights' glass.
	for (let t = tA + SEAM / 2; t < tB; t += SEAM) {
		if (inHall(t, END_OUT + 2)) continue
		let prev: V3 | null = null
		for (let s = wing.s0 - OVERHANG - 1; s <= wing.s1 + OVERHANG + 1; s += 1) {
			const ok = onRoof(t, s) && inFrame(t, s) < -0.3
			const p = at(t, s)
			if (ok && prev) seg(prev, p)
			prev = ok ? p : null
		}
	}
	for (const [a, c] of runs) {
		for (let t = a + GLAZING; t < c; t += GLAZING) for (const side of [-1, 1]) seg(at(t, mid + side * SKY_AT - SKY_HALF), at(t, mid + side * SKY_AT + SKY_HALF))
	}

	// Rooftop units in a row down either side, the two rows out of step, each in the middle of a bay between seams.
	for (const side of [-1, 1]) {
		for (let t0 = tA + 20 + (side > 0 ? UNIT_EVERY / 2 : 0); t0 < tB - 20; t0 += UNIT_EVERY) {
			const t = tA + Math.round((t0 - tA) / SEAM) * SEAM
			if (inHall(t, END_OUT + 8)) continue
			const s = mid + side * (r - UNIT_IN)
			const y = at(t, s, 0)[1]
			const [dt, ds, dh] = UNIT_SIZE
			box(b, plan, [[t - dt / 2, s - ds / 2], [t + dt / 2, s - ds / 2], [t + dt / 2, s + ds / 2], [t - dt / 2, s + ds / 2]], y - 0.4, y + dh, UNIT, UNIT)
		}
	}

	// The skylights, lit from the halls under them, a piece at a time so each lies on the roof.
	for (const [a, c] of runs) {
		const pieces = Math.max(1, Math.round((c - a) / SEAM))
		for (let k = 0; k < pieces; k++) {
			const t0 = a + ((c - a) * k) / pieces, t1 = a + ((c - a) * (k + 1)) / pieces
			for (const side of [-1, 1]) {
				const s0 = mid + side * SKY_AT - SKY_HALF, s1 = mid + side * SKY_AT + SKY_HALF
				const q = [at(t0, s0, 0.12), at(t1, s0, 0.12), at(t1, s1, 0.12), at(t0, s1, 0.12)]
				w.quad(q[0], q[1], q[2], q[3], normalUp(q[0], q[1], q[2]), 'skylight', t0, t1)
			}
		}
	}

	if (hall && hallUp) {
		// Glazing bars along the hall's bands, and its bands lit from the hall beneath, across it a strip at a time.
		const s0 = hall.s0 - OVERHANG + 0.6, s1 = hall.s1 + OVERHANG - 0.6
		const strips = Math.ceil((s1 - s0) / 4)
		for (const x of bands) {
			const t0 = x - BAND_WIDTH / 2, t1 = x + BAND_WIDTH / 2
			for (let s = s0 + GLAZING; s < s1; s += GLAZING) if (onRoof(x, s)) seg(at(t0, s), at(t1, s))
			for (let k = 0; k < strips; k++) {
				const a = s0 + ((s1 - s0) * k) / strips, c = s0 + ((s1 - s0) * (k + 1)) / strips
				const q = [at(t0, a, 0.12), at(t0, c, 0.12), at(t1, c, 0.12), at(t1, a, 0.12)]
				// Softer than the wings' skylights: this glass is paler, and shows brighter under the same light.
				w.quad(q[0], q[1], q[2], q[3], normalUp(q[0], q[1], q[2]), 'skylight', a - s0, c - s0, [0.6, 0.6, 0.6])
			}
		}
		// Mullions up the glazed ends, from the wings' roof to the top of the glass.
		for (const [foot, dir] of [[hall.t0 - END_OUT, 1], [hall.t1 + END_OUT, -1]] as const) {
			const top = foot + dir * END_GLAZED * (END_IN + END_OUT)
			for (let s = wing.s0 - OVERHANG + 3; s < wing.s1 + OVERHANG - 2; s += 4) {
				if (!onRoof(foot, s)) continue
				let prev = at(foot, s)
				for (let k = 1; k <= 6; k++) {
					const p = at(foot + ((top - foot) * k) / 6, s)
					seg(prev, p)
					prev = p
				}
			}
		}
	}

	// The fixed links out to the gates, the boarding bridges' windows, and the tower.
	for (const p of parts) {
		if (p.kind === MAST) {
			// A slender pole (from the ground, or from a fixed link's roof) with its lamps in a bar across the top, facing
			// the stands; and the ground they light, out over the stands.
			const g = (p.g as number[][])[0]
			const [t, s] = toPlan(plan, [(g[0] + g[4]) / 2, (g[1] + g[5]) / 2])
			const side = s > (wing.s0 + wing.s1) / 2 ? 1 : -1
			box(b, plan, [[t - 0.4, s - 0.4], [t + 0.4, s - 0.4], [t + 0.4, s + 0.4], [t - 0.4, s + 0.4]], p.base ?? 0, MAST_HEIGHT - 1.2, MAST_POLE, MAST_POLE)
			box(b, plan, [[t - 2.6, s - 0.7], [t + 2.6, s - 0.7], [t + 2.6, s + 0.7], [t - 2.6, s + 0.7]], MAST_HEIGHT - 1.2, MAST_HEIGHT + 0.4, MAST_HEAD, MAST_HEAD)
			const [x, z] = toMap(plan, t, s + side * POOL_OUT)
			pools.add(x, z, plan.u, POOL_ALONG, POOL_ACROSS)
			continue
		}
		if (p.kind === BRIDGE) {
			const g = p.g as number[]
			const { hw } = BRIDGE_BOX
			for (let i = 0; i < g.length - 2; i += 2) {
				const x0 = g[i], y0 = g[i + 1], x1 = g[i + 2], y1 = g[i + 3]
				const L = Math.hypot(x1 - x0, y1 - y0)
				if (L < 0.5) continue
				const ux = (x1 - x0) / L, uy = (y1 - y0) / L
				for (const side of [1, -1]) {
					const ox = -uy * hw * side, oy = ux * hw * side
					const pt = (x: number, y: number, z: number): V3 => [x + ox, z, y + oy]
					w.quad(pt(x0, y0, 4.3), pt(x1, y1, 4.3), pt(x1, y1, 5.9), pt(x0, y0, 5.9), [-uy * side, 0, ux * side], 'clerestory', 0, L, [0.7, 0.8, 0.75])
				}
			}
			continue
		}
		const g = (p.g as number[][])[0]
		const pts: Pt[] = []
		for (let i = 0; i < g.length - 2; i += 2) pts.push(toPlan(plan, [g[i], g[i + 1]]))
		if (p.kind === LINK) {
			// Concrete at the apron, glass over it, a white band and a pale roof, as the concourse's own walls are.
			const h = p.h ?? 9
			box(b, plan, pts, 0, STOREYS[0].to, BASE)
			box(b, plan, pts, STOREYS[0].to, h - 1.2, LINK_GLASS)
			box(b, plan, pts, h - 1.2, h, EDGE, LINK_ROOF)
			boxMullions(seg, plan, pts, STOREYS[0].to, h - 1.2, 3)
			litWalls(w, plan, pts, STOREYS[0].to, h - 1.2, 'lounge')
		}
		if (p.kind === TOWER && hall) {
			const [tc, sc] = pts.reduce((m, q) => [m[0] + q[0] / pts.length, m[1] + q[1] / pts.length], [0, 0])
			const c = toMap(plan, tc, sc)
			// A low block joining it to the hall, then the shaft, a collar, and the cab that widens to its roof.
			const foot: Pt[] = [[tc - 8, sc - 2], [tc + 8, sc - 2], [tc + 8, hall.s0 + 1], [tc - 8, hall.s0 + 1]]
			box(b, plan, foot, 0, 10.8, GLASS)
			box(b, plan, foot, 10.8, 12, EDGE, LINK_ROOF)
			boxMullions(seg, plan, foot, 0, 10.8, 3)
			band(b, c, 5, 0, 5, 30, SHAFT)
			band(b, c, 5.8, 30, 5.8, 31.5, CAP)
			lid(b, c, 5.8, 30, false, SHAFT)
			lid(b, c, 5.8, 31.5, true, SHAFT)
			band(b, c, 5, 31.5, 5, 37, SHAFT)
			band(b, c, 5, 37, 7.2, 39, SHAFT)
			band(b, c, 7.2, 39, 8, 44.5, CAB, [w, 'clerestory'])
			band(b, c, 8.4, 44.5, 8.4, 45.6, CAP)
			lid(b, c, 8.4, 44.5, false, SOFFIT)
			lid(b, c, 8.4, 45.6, true, CAP)
			band(b, c, 2.2, 45.6, 2.2, 47.5, SHAFT)
			lid(b, c, 2.2, 47.5, true, SHAFT)
			band(b, c, 0.3, 47.5, 0.3, 54, CAP)
		}
	}
	return { solid: b.geometry(), lines, windows: w, pools }
}

/**
 * The concourse in `material` (the other buildings'), and its windows' light at night; or null if the map has no
 * concourse it can read.
 */
export function concourse(map: MapData, material: THREE.Material): { mesh: LinedMesh; windows: THREE.Mesh; pools: THREE.Object3D } | null {
	const f = map.features.find(isConcourse)
	const parts = map.features.filter((p) => (p.k === 'building' && (p.kind === LINK || p.kind === TOWER || p.kind === MAST)) || (p.k === 'jet_bridge' && p.kind === BRIDGE))
	const built = f && build(f, parts)
	if (!built) return null
	const mesh = new LinedMesh(built.solid, material, { ink: [0.45, 0.72], crease: 40, smooth: true, detail: { points: built.lines, color: INK } })
	return { mesh, windows: built.windows.mesh(), pools: built.pools.mesh() }
}
