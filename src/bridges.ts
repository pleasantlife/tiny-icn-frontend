// The boarding bridges as solids, laid out by bridge-plan.ts after references/icn_boarding_bridge.jpg and
// icn_boarding_bridge_2.jpeg: white frames round dark glass, the tunnel stepping out section by section from the
// rotunda on its column, the cab with its folded hood and a unit on its roof, a box slung under the outer tunnel,
// the lift columns on their bogie and two wheels, and the cab's service stair down to the apron. Drawn as one mesh
// with its creases lined, like the buildings modelled from their photographs.
import * as THREE from 'three'
import { type BridgePlan, HEAD, onMap, planBridge, POST, SKIRT, type Span } from './bridge-plan.ts'
import { Builder } from './buildings.ts'
import { LinedMesh } from './lined-mesh.ts'
import type { MapData } from './map-data.ts'

const FRAME = '#eceef0'
const ROOF = '#d6dade'
const UNDER = '#b9bfc5'
const GLASS = '#6b8796'
const HOOD = ['#8f969c', '#a9afb4']
const HOOD_MOUTH = '#4d545a'
const MECH = '#c4cacf'
const TYRE = '#3a3e42'
const UNIT = '#d0d5d9'

/** A tunnel section's glass is split into panes about this long; the braces across the middle section's. */
const PANE = 2.2
const MULLION = 0.18
const BRACE = 0.16
/** The service stair's steps, about this high each. */
const RISE = 0.3
/** The wheels: radius, half their width, and how far out either side of the line they stand. */
const WHEEL_R = 0.48
const WHEEL_HALF = 0.18
const WHEEL_OUT = 1.72
const SIDES = 8

/** Faces of one bridge, in its own frame: `s` metres out along it, `l` to its left, `z` up. */
class BridgeBuilder {
	private b: Builder
	private p: BridgePlan
	constructor(b: Builder, p: BridgePlan) {
		this.b = b
		this.p = p
	}

	/** A point on the bridge, as [x, height, y] in the 3D view. */
	at(s: number, l: number, z: number): number[] {
		const [x, y] = onMap(this.p, s, l)
		return [x, z, y]
	}

	/** A direction `s` along and `l` to the left, `z` up, in the 3D view. */
	dir(s: number, l: number, z: number): number[] {
		const { u, left } = this.p
		return [u[0] * s + left[0] * l, z, u[1] * s + left[1] * l]
	}

	/** A face across `l` and `z`, at `s`, facing along or back (`face` ±1). */
	across(s: number, l0: number, l1: number, z0: number, z1: number, face: number, color: string) {
		this.b.quad(this.at(s, l0, z0), this.at(s, l1, z0), this.at(s, l1, z1), this.at(s, l0, z1), this.dir(face, 0, 0), color)
	}

	/** A face along `s` and up `z`, at `l`, facing left or right (`face` ±1). */
	side(s0: number, s1: number, l: number, z0: number, z1: number, face: number, color: string) {
		this.b.quad(this.at(s0, l, z0), this.at(s1, l, z0), this.at(s1, l, z1), this.at(s0, l, z1), this.dir(0, face, 0), color)
	}

	/** A level face along `s` and across `l`, at `z`, facing up or down (`face` ±1). */
	level(s0: number, s1: number, l0: number, l1: number, z: number, face: number, color: string) {
		this.b.quad(this.at(s0, l0, z), this.at(s1, l0, z), this.at(s1, l1, z), this.at(s0, l1, z), [0, face, 0], color)
	}

	/** A box, in one colour or with its top and bottom in their own. */
	box(s0: number, s1: number, l0: number, l1: number, z0: number, z1: number, color: string, top = color, bottom = color) {
		this.level(s0, s1, l0, l1, z1, 1, top)
		this.level(s0, s1, l0, l1, z0, -1, bottom)
		this.side(s0, s1, l1, z0, z1, 1, color)
		this.side(s0, s1, l0, z0, z1, -1, color)
		this.across(s1, l0, l1, z0, z1, 1, color)
		this.across(s0, l0, l1, z0, z1, -1, color)
	}

	/**
	 * A tunnel section: its roof, floor and the end it is entered by, and down each side frames round panes of glass,
	 * `braced` with a diagonal across each, leaning by turns (as the middle one in the photograph is).
	 */
	tunnel(t: Span, braced: boolean) {
		const { s0, s1, hw, z0, z1 } = t
		this.level(s0, s1, -hw, hw, z1, 1, ROOF)
		this.level(s0, s1, -hw, hw, z0, -1, UNDER)
		this.across(s0, -hw, hw, z0, z1, -1, FRAME)
		const g0 = z0 + SKIRT, g1 = z1 - HEAD
		const panes = Math.max(1, Math.round((s1 - s0 - 2 * POST) / PANE))
		const step = (s1 - s0 - 2 * POST) / panes
		for (const f of [1, -1]) {
			const l = hw * f
			this.side(s0, s1, l, z0, g0, f, FRAME)
			this.side(s0, s1, l, g1, z1, f, FRAME)
			this.side(s0, s0 + POST, l, g0, g1, f, FRAME)
			this.side(s1 - POST, s1, l, g0, g1, f, FRAME)
			for (let i = 0; i < panes; i++) {
				const a = s0 + POST + step * i, b = a + step
				const m0 = i ? a + MULLION / 2 : a, m1 = i < panes - 1 ? b - MULLION / 2 : b
				this.side(m0, m1, l, g0, g1, f, GLASS)
				if (i) this.side(a - MULLION / 2, m0, l, g0, g1, f, FRAME)
				if (!braced) continue
				const lb = l + 0.015 * f
				const [lo, hi] = i % 2 ? [m1, m0] : [m0, m1]
				const w = (hi > lo ? 1 : -1) * BRACE
				this.b.quad(this.at(lo, lb, g0), this.at(lo + w, lb, g0), this.at(hi, lb, g1), this.at(hi - w, lb, g1), this.dir(0, f, 0), FRAME)
			}
		}
	}

	/** The rotunda: eight sides round its middle, each a skirt, a band of glass and a head, on one square column. */
	rotunda(r: NonNullable<BridgePlan['rotunda']>) {
		const ring = Array.from({ length: SIDES }, (_, k) => {
			const a = ((k + 0.5) / SIDES) * Math.PI * 2
			return [r.s + Math.cos(a) * r.r, Math.sin(a) * r.r]
		})
		const g0 = r.z0 + SKIRT + 0.05, g1 = r.z1 - HEAD - 0.05
		for (let k = 0; k < SIDES; k++) {
			const [sa, la] = ring[k], [sb, lb] = ring[(k + 1) % SIDES]
			const mid = ((k + 1) / SIDES) * Math.PI * 2
			const n = this.dir(Math.cos(mid), Math.sin(mid), 0)
			for (const [z0, z1, c] of [[r.z0, g0, FRAME], [g0, g1, GLASS], [g1, r.z1, FRAME]] as const)
				this.b.quad(this.at(sa, la, z0), this.at(sb, lb, z0), this.at(sb, lb, z1), this.at(sa, la, z1), n, c)
			this.b.tri(this.at(r.s, 0, r.z1), this.at(sa, la, r.z1), this.at(sb, lb, r.z1), [0, 1, 0], ROOF)
			this.b.tri(this.at(r.s, 0, r.z0), this.at(sa, la, r.z0), this.at(sb, lb, r.z0), [0, -1, 0], UNDER)
		}
		this.box(r.s - 0.45, r.s + 0.45, -0.45, 0.45, 0, r.z0, MECH)
	}

	/** The cab: a white box with a small window down each side and a unit on its roof. */
	cab(c: Span) {
		this.box(c.s0, c.s1, -c.hw, c.hw, c.z0, c.z1, FRAME, ROOF, UNDER)
		const w0 = Math.max(c.s0 + 0.3, c.s1 - 1.4), w1 = c.s1 - 0.4
		if (w1 - w0 > 0.3) for (const f of [1, -1]) this.side(w0, w1, (c.hw + 0.02) * f, 4.5, 5.9, f, GLASS)
		const m = (c.s0 + c.s1) / 2, half = Math.min(0.6, (c.s1 - c.s0) / 3)
		this.box(m - half, m + half, -0.7, 0.7, c.z1, c.z1 + 0.5, UNIT)
	}

	/** The hood, folded: slabs a little smaller and larger by turns, dark in its mouth. */
	hood(h: Span) {
		const folds = 4, step = (h.s1 - h.s0) / folds
		for (let i = 0; i < folds; i++) {
			const inset = i % 2 ? 0.12 : 0
			this.box(h.s0 + step * i, h.s0 + step * (i + 1), -(h.hw - inset), h.hw - inset, h.z0 + inset, h.z1 - inset, HOOD[i % 2])
		}
		this.across(h.s1 + 0.01, -(h.hw - 0.2), h.hw - 0.2, h.z0 + 0.2, h.z1 - 0.2, 1, HOOD_MOUTH)
	}

	/** Under the outer tunnel: the lift columns on a yoke, their bogie with its motor, and a wheel at either end. */
	drive(d: number, t: Span) {
		const top = t.z0 - 0.45
		this.box(d - 0.35, d + 0.35, -(t.hw + 0.15), t.hw + 0.15, top, t.z0, MECH)
		for (const f of [1, -1]) this.box(d - 0.22, d + 0.22, f * 1.15 - 0.22, f * 1.15 + 0.22, 0.95, top, FRAME)
		this.box(d - 0.35, d + 0.35, -1.45, 1.45, 0.45, 0.95, MECH)
		this.box(d - 0.3, d + 0.3, -0.6, 0.6, 0.95, 1.5, MECH)
		for (const f of [1, -1]) this.wheel(d, f * WHEEL_OUT)
	}

	/** A wheel at `s`, its middle `l` to the left: eight-sided, turning about the bridge's width. */
	wheel(s: number, l: number) {
		const rim = Array.from({ length: SIDES }, (_, k) => {
			const a = ((k + 0.5) / SIDES) * Math.PI * 2
			return [s + Math.cos(a) * WHEEL_R, WHEEL_R + Math.sin(a) * WHEEL_R]
		})
		for (const f of [1, -1]) {
			const lf = l + WHEEL_HALF * f
			for (let k = 1; k < SIDES - 1; k++) this.b.tri(this.at(rim[0][0], lf, rim[0][1]), this.at(rim[k][0], lf, rim[k][1]), this.at(rim[k + 1][0], lf, rim[k + 1][1]), this.dir(0, f, 0), TYRE)
		}
		for (let k = 0; k < SIDES; k++) {
			const [sa, za] = rim[k], [sb, zb] = rim[(k + 1) % SIDES]
			const mid = ((k + 1) / SIDES) * Math.PI * 2
			const lo = l - WHEEL_HALF, hi = l + WHEEL_HALF
			this.b.quad(this.at(sa, lo, za), this.at(sb, lo, zb), this.at(sb, hi, zb), this.at(sa, hi, za), this.dir(Math.cos(mid), 0, Math.sin(mid)), TYRE)
		}
	}

	/** A box slung under the outer tunnel between the columns and the cab, to one side. */
	slung(s0: number, s1: number, t: Span) {
		if (s1 - s0 > 0.6) this.box(s0, s1, -(t.hw - 0.2), -0.1, t.z0 - 1.05, t.z0, UNIT)
	}

	/** The service stair from a landing beside the cab down to the apron, back along the bridge on its right. */
	stair(c: Span) {
		const l1 = -(c.hw + 0.05), l0 = l1 - 0.9, z = c.z0 - 0.15, run = Math.min(3.6, c.s0 - 1)
		if (run < 1.5) return
		this.box(c.s0, c.s0 + 1.1, l0, l1, z - 0.12, z, MECH)
		this.box(c.s0 + 0.85, c.s0 + 1.05, l0 + 0.05, l0 + 0.25, 0, z - 0.12, MECH)
		// The flight: a tread and a riser for each step, a stringer down either side and a rail along its outer one.
		// Each step's riser at its upper edge, down from the step above (the landing, first); the last up off the apron.
		const steps = Math.max(2, Math.round(z / RISE) - 1), go = run / steps, rise = z / (steps + 1)
		for (let i = 0; i < steps; i++) {
			const s = c.s0 - go * i, zt = z - rise * (i + 1)
			this.across(s, l0, l1, zt, zt + rise, -1, UNDER)
			this.level(s - go, s, l0, l1, zt, 1, MECH)
		}
		this.across(c.s0 - run, l0, l1, 0, rise, -1, UNDER)
		const slope = (l: number, f: number) =>
			this.b.quad(this.at(c.s0, l, z - 0.3), this.at(c.s0 - run, l, 0), this.at(c.s0 - run, l, rise + 0.08), this.at(c.s0, l, z + 0.08), this.dir(0, f, 0), UNDER)
		slope(l0, -1)
		slope(l1, 1)
		this.b.quad(this.at(c.s0, l0, z + 0.85), this.at(c.s0 - run, l0, 0.85), this.at(c.s0 - run, l0, 0.95), this.at(c.s0, l0, z + 0.95), this.dir(0, -1, 0), MECH)
		for (const s of [c.s0 - 0.05, c.s0 - run + 0.1]) {
			const zs = z * (1 - (c.s0 - s) / run)
			this.box(s - 0.04, s + 0.04, l0, l0 + 0.06, zs, zs + 0.9, MECH)
		}
	}
}

/** Every boarding bridge on the map, as one lined mesh. */
export function bridges(map: MapData, material: THREE.Material): LinedMesh | null {
	const b = new Builder()
	for (const f of map.features) {
		if (f.k !== 'jet_bridge') continue
		const p = planBridge(f.g as number[])
		if (!p) continue
		const w = new BridgeBuilder(b, p)
		if (p.rotunda) w.rotunda(p.rotunda)
		p.tunnels.forEach((t, i) => {
			w.tunnel(t, p.tunnels.length > 1 && i === p.tunnels.length - 2)
			// A frame round the mouth each one slides out of, bar the first's.
			if (i) w.box(t.s0, t.s0 + 0.35, -(t.hw + 0.07), t.hw + 0.07, t.z0 - 0.07, t.z1 + 0.07, FRAME, ROOF, UNDER)
		})
		w.cab(p.cab)
		w.hood(p.hood)
		const outer = p.tunnels[p.tunnels.length - 1]
		if (p.drive !== null) {
			w.drive(p.drive, outer)
			w.slung(p.drive + 0.55, p.cab.s0 - 0.15, outer)
		}
		w.stair(p.cab)
	}
	if (!b.pos.length) return null
	return new LinedMesh(b.geometry(), material)
}
