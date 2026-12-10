// The main control tower and its annexes as one mesh lit like every other building (lined-mesh.ts), and its lights
// at night. By day its glazed tier and its cab are green panes in pale frames, as in references/icn_control_tower.jpg.
// At night (references/icn_controltower_night.jpg) the shaft is washed blue from below, the glazed tier is dark but
// for green light low in it, the band under the cab is lit warm, a few of the cab's panes are lit, a light shows at
// each upturned corner of the roof, and the drum and dome are floodlit. The night is a blue multiplied over the whole
// view (world.ts), so the lights are drawn over it (overlay.ts), pane by pane on the faces turned to the eye, and left out where
// the roof, the head or an annex stands in front. Its parts: control-tower-plan.ts.
import * as THREE from 'three'
import { Builder } from './buildings.ts'
import type { Camera } from './camera.ts'
import { ANNEXES, DOME, type Glazing, GLAZING, grid, isMainTowerPart, MAIN_TOWER, onMap, planTower, type Pt, ROOF, SAWTOOTH, type Section, SECTIONS, type TowerPlan } from './control-tower-plan.ts'
import { LinedMesh } from './lined-mesh.ts'
import type { MapData } from './map-data.ts'

// From the photograph, a little lighter, as the sun shades the faces turned from it.
const COLOR: Record<Section['part'], string> = { shaft: '#d9d2c8', glass: '#4a6f63', band: '#d8d6cf', cab: '#4a6f63', drum: '#d5d8d6' }
/** The glass: its panes from dark to where they catch the sky, and its frames. */
const PANE_DARK = [0x3c, 0x5e, 0x55]
const PANE_LIGHT = [0x86, 0xad, 0xa2]
const FRAME = '#c9d0cc'
const LEDGE = '#e3e5e1'
const ROOF_TOP = '#5b8073'
const EAVE = '#eef0ec'
const SOFFIT = '#8d958f'
const DOME_COLOR = '#f2f1ec'
const CONCRETE = '#a69d93'
const ANNEX_GLASS = '#5e8f84'
const BLOCK = '#c4bcb2'
const WINDOW = '#3e5964'
const DOOR = '#2f4c57'

type V3 = [number, number, number]

/** A corner of the octagon, `r` out at height `y`: its corners lie half a step off the row, so its faces square to it. */
const corner = (p: TowerPlan, k: number, r: number, y: number): V3 => {
	const t = ((k + 0.5) * Math.PI) / 4
	const [x, z] = onMap(p, Math.cos(t) * r, Math.sin(t) * r)
	return [x, y, z]
}

/** A face's normal from three of its corners, turned to agree with `hint`. */
function normal(a: V3, b: V3, c: V3, hint: V3): V3 {
	const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
	let n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
	if (n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0) n = [-n[0], -n[1], -n[2]]
	const L = Math.hypot(...n) || 1
	return [n[0] / L, n[1] / L, n[2] / L]
}

/** Out from the shaft's axis through `q`, and `up` upwards. */
function outFrom(p: TowerPlan, q: V3, up: number): V3 {
	const dx = q[0] - p.c[0], dz = q[2] - p.c[1]
	const L = Math.hypot(dx, dz) || 1
	return [dx / L, up, dz / L]
}

/** Two rings of points joined by quads, each facing away from the axis (and `up`, if it leans that way). */
function join(b: Builder, p: TowerPlan, lo: V3[], hi: V3[], up: number, color: string) {
	for (let k = 0; k < lo.length; k++) {
		const j = (k + 1) % lo.length
		const mid: V3 = [(lo[k][0] + hi[j][0]) / 2, (lo[k][1] + hi[j][1]) / 2, (lo[k][2] + hi[j][2]) / 2]
		b.quad(lo[k], lo[j], hi[j], hi[k], normal(lo[k], lo[j], hi[j], outFrom(p, mid, up)), color)
	}
}

const ring = (p: TowerPlan, r: number, y: number) => Array.from({ length: 8 }, (_, k) => corner(p, k, r, y))

function fan(b: Builder, p: TowerPlan, r: number, y: number, up: boolean, color: string) {
	const c: V3 = [p.c[0], y, p.c[1]]
	const pts = ring(p, r, y)
	for (let k = 0; k < 8; k++) b.tri(c, pts[k], pts[(k + 1) % 8], [0, up ? 1 : -1, 0], color)
}

/** A box in the row's frame, from y0 to y1, with a roof. */
function box(b: Builder, p: TowerPlan, a0: number, a1: number, b0: number, b1: number, y0: number, y1: number, wall: string, top: string) {
	const at = (a: number, bb: number, y: number): V3 => {
		const [x, z] = onMap(p, a, bb)
		return [x, y, z]
	}
	const corners: [number, number][] = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]]
	const centre = at((a0 + a1) / 2, (b0 + b1) / 2, 0)
	for (let i = 0; i < 4; i++) {
		const [pa, pb] = corners[i], [qa, qb] = corners[(i + 1) % 4]
		const lo0 = at(pa, pb, y0), lo1 = at(qa, qb, y0), hi1 = at(qa, qb, y1), hi0 = at(pa, pb, y1)
		const hint: V3 = [(lo0[0] + lo1[0]) / 2 - centre[0], 0, (lo0[2] + lo1[2]) / 2 - centre[2]]
		b.quad(lo0, lo1, hi1, hi0, normal(lo0, lo1, hi1, hint), wall)
	}
	b.quad(at(a0, b0, y1), at(a1, b0, y1), at(a1, b1, y1), at(a0, b1, y1), [0, 1, 0], top)
}

/** A flat panel on a wall: in the row's frame, a face at b (facing -b when `front`) or at a (facing +a). */
function panel(b: Builder, p: TowerPlan, face: 'front' | 'side', at: number, from: number, to: number, y0: number, y1: number, color: string) {
	const q = (s: number, y: number): V3 => {
		const [x, z] = face === 'front' ? onMap(p, s, at - 0.08) : onMap(p, at + 0.08, s)
		return [x, y, z]
	}
	const n: V3 = face === 'front' ? [-p.b[0], 0, -p.b[1]] : [p.a[0], 0, p.a[1]]
	b.quad(q(from, y0), q(to, y0), q(to, y1), q(from, y1), n, color)
}

/** The same pane is always the same: a number 0..1 for it. */
const hash = (a: number, b: number, c: number) => {
	const x = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453
	return x - Math.floor(x)
}

/** A point on face `k` of a section (between corners k and k+1), `u` across it and `v` up it. */
function facePoint(p: TowerPlan, s: Section, k: number, u: number, v: number): V3 {
	const r = s.r0 + (s.r1 - s.r0) * v, y = s.y0 + (s.y1 - s.y0) * v
	const a = corner(p, k, r, y), c = corner(p, (k + 1) % 8, r, y)
	return [a[0] + (c[0] - a[0]) * u, y, a[2] + (c[2] - a[2]) * u]
}

/** A glazed face: its outward normal, its centre, and its panes (with their row from the bottom and column). */
interface Face {
	n: V3
	mid: V3
	panes: { q: V3[]; row: number; col: number }[]
}

function faces(p: TowerPlan, s: Section, g: Glazing): Face[] {
	const { us, vs } = grid(s, g)
	const lean = (s.r0 - s.r1) / (s.y1 - s.y0)
	return Array.from({ length: 8 }, (_, k) => {
		const at = (u: number, v: number) => facePoint(p, s, k, u, v)
		const mid = at(0.5, 0.5)
		const panes: Face['panes'] = []
		for (let i = 1; i < us.length - 1; i += 2) for (let j = 1; j < vs.length - 1; j += 2) panes.push({ q: [at(us[i], vs[j]), at(us[i + 1], vs[j]), at(us[i + 1], vs[j + 1]), at(us[i], vs[j + 1])], row: (j - 1) / 2, col: (i - 1) / 2 })
		return { n: normal(at(0, 0), at(1, 0), at(1, 1), outFrom(p, mid, lean)), mid, panes }
	})
}

/** A glazed section: each face a grid of panes in their frames, all in its plane, so no lines are drawn between. */
function glazed(b: Builder, p: TowerPlan, s: Section, g: Glazing) {
	const { us, vs } = grid(s, g)
	const lean = (s.r0 - s.r1) / (s.y1 - s.y0)
	const hex = (c: number[]) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
	for (let k = 0; k < 8; k++) {
		const at = (u: number, v: number) => facePoint(p, s, k, u, v)
		const n = normal(at(0, 0), at(1, 0), at(1, 1), outFrom(p, at(0.5, 0.5), lean))
		for (let i = 0; i < us.length - 1; i++) {
			for (let j = 0; j < vs.length - 1; j++) {
				let color = FRAME
				if (i % 2 && j % 2) {
					// Each pane a little different, and the higher ones catching more of the sky.
					const t = Math.min(1, 0.12 + 0.3 * hash(s.y0, k * 31 + i, j) + (0.3 * (j - 1)) / Math.max(1, vs.length - 3))
					color = hex(PANE_DARK.map((d, m) => d + (PANE_LIGHT[m] - d) * t))
				}
				b.quad(at(us[i], vs[j]), at(us[i + 1], vs[j]), at(us[i + 1], vs[j + 1]), at(us[i], vs[j + 1]), n, color)
			}
		}
	}
}

function buildGeometry(p: TowerPlan): THREE.BufferGeometry {
	const b = new Builder()
	// The shaft, the glazed tier, the band, the cab, the drum; the glazed tier's underside.
	for (const s of SECTIONS) {
		const g = GLAZING[s.part]
		if (g) glazed(b, p, s, g)
		else join(b, p, ring(p, s.r0, s.y0), ring(p, s.r1, s.y1), (s.r0 - s.r1) / (s.y1 - s.y0), COLOR[s.part])
	}
	const [, glass, band, , drum] = SECTIONS
	fan(b, p, glass.r0, glass.y0, false, FRAME)
	// The ledges left where a section stands on a wider one: on the glazed tier, on the band, and round the dome.
	fan(b, p, glass.r1, glass.y1, true, LEDGE)
	fan(b, p, band.r1, band.y1, true, COLOR.band)
	fan(b, p, drum.r1, drum.y1, true, COLOR.drum)

	// The roof: a white eave whose corners turn up, a soffit back to the cab, and the roof's glass rising to the drum.
	const eaveTop: V3[] = [], eaveLow: V3[] = [], cabTop: V3[] = [], crown: V3[] = []
	const cab = SECTIONS[3]
	for (let k = 0; k < 16; k++) {
		const isCorner = k % 2 === 0
		const t = ((k / 2 + 0.5) * Math.PI) / 4
		// Between corners, on the straight edge.
		const reach = isCorner ? 1 : Math.cos(Math.PI / 8)
		const pt = (r: number, y: number): V3 => {
			const [x, z] = onMap(p, Math.cos(t) * r, Math.sin(t) * r)
			return [x, y, z]
		}
		const y = ROOF.y + (isCorner ? ROOF.lift : 0)
		eaveTop.push(pt(ROOF.r * reach, y))
		eaveLow.push(pt(ROOF.r * reach, y - 0.6))
		cabTop.push(pt(cab.r1 * reach, cab.y1))
		crown.push(pt(ROOF.rTop * reach, ROOF.top))
	}
	join(b, p, eaveLow, eaveTop, 0, EAVE)
	join(b, p, eaveLow, cabTop, -1.5, SOFFIT)
	join(b, p, eaveTop, crown, 1.5, ROOF_TOP)
	fan(b, p, ROOF.rTop, ROOF.top, true, COLOR.drum)

	// The dome on the drum, in bands from its waist to its top.
	const lat = [-35, -5, 25, 55, 90].map((d) => (d * Math.PI) / 180)
	for (let i = 0; i < lat.length - 1; i++) {
		const r0 = Math.max(0.01, DOME.r * Math.cos(lat[i])), r1 = Math.max(0.01, DOME.r * Math.cos(lat[i + 1]))
		join(b, p, ring(p, r0, DOME.y + DOME.r * Math.sin(lat[i])), ring(p, r1, DOME.y + DOME.r * Math.sin(lat[i + 1])), (r0 - r1) / (DOME.r * (Math.sin(lat[i + 1]) - Math.sin(lat[i]))), DOME_COLOR)
	}
	fan(b, p, DOME.r * Math.cos(lat[0]), DOME.y + DOME.r * Math.sin(lat[0]), false, DOME_COLOR)

	// The annexes.
	for (const x of ANNEXES) {
		const color = x.kind === 'glass' ? ANNEX_GLASS : x.kind === 'block' ? BLOCK : CONCRETE
		box(b, p, x.a0, x.a1, x.b0, x.b1, 0, x.h, color, x.kind === 'glass' ? ANNEX_GLASS : color)
		if (x.kind === 'block') {
			// A tall glazed entrance, and rows of small windows on its front and its far side.
			panel(b, p, 'front', x.b0, x.a0 + 1.5, x.a0 + 5, 0, 12.6, DOOR)
			// Four storeys of them low down; above, a blank band.
			const rows = [1.4, 4.9, 8.4, 11.9]
			for (let a = x.a0 + 7; a < x.a1 - 1.5; a += 4.4) for (const y of rows) panel(b, p, 'front', x.b0, a, a + 1.4, y, y + 1.8, WINDOW)
			for (let s = x.b0 + 3; s < x.b1 - 2; s += 4.4) for (const y of rows) panel(b, p, 'side', x.a1, s, s + 1.4, y, y + 1.8, WINDOW)
			box(b, p, x.a0 + 8, x.a0 + 12, x.b0 + 8, x.b0 + 12, x.h, x.h + 2.2, BLOCK, BLOCK)
		}
	}
	// The low annex's glass roof: ridges running back across the row.
	const low = ANNEXES[0]
	const w = (SAWTOOTH.a1 - SAWTOOTH.a0) / SAWTOOTH.teeth
	for (let i = 0; i < SAWTOOTH.teeth; i++) {
		const a0 = SAWTOOTH.a0 + i * w, am = a0 + w / 2, a1 = a0 + w
		const at = (a: number, bb: number, y: number): V3 => {
			const [x, z] = onMap(p, a, bb)
			return [x, y, z]
		}
		const f = low.b0 + 1, k = low.b1 - 1, y = low.h, top = low.h + SAWTOOTH.rise
		const left = normal(at(a0, f, y), at(am, f, top), at(am, k, top), [-p.a[0], 1, -p.a[1]])
		const right = normal(at(a1, f, y), at(am, f, top), at(am, k, top), [p.a[0], 1, p.a[1]])
		b.quad(at(a0, f, y), at(am, f, top), at(am, k, top), at(a0, k, y), left, ANNEX_GLASS)
		b.quad(at(a1, f, y), at(am, f, top), at(am, k, top), at(a1, k, y), right, ANNEX_GLASS)
		b.tri(at(a0, f, y), at(am, f, top), at(a1, f, y), [-p.b[0], 0, -p.b[1]], ANNEX_GLASS)
		b.tri(at(a0, k, y), at(am, k, top), at(a1, k, y), [p.b[0], 0, p.b[1]], ANNEX_GLASS)
	}
	return b.geometry()
}

/** The main control tower in `material` (the other buildings'), or null if the map has none. */
export function controlTower(map: MapData, material: THREE.Material): LinedMesh | null {
	return map.features.some((f) => f.kind === MAIN_TOWER && isMainTowerPart(f)) ? new LinedMesh(buildGeometry(planTower()), material) : null
}

// ─── At night ───────────────────────────────────────────────────────────────────────────────────────────────

/** The convex hull of points on the screen (monotone chain). */
function hull(pts: Pt[]): Pt[] {
	const s = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
	const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
	const lo: Pt[] = [], hi: Pt[] = []
	for (const q of s) {
		while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop()
		lo.push(q)
	}
	for (const q of s.reverse()) {
		while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop()
		hi.push(q)
	}
	return lo.slice(0, -1).concat(hi.slice(0, -1))
}

/** How much green light shows in each row of the glazed tier's panes, from the bottom: most of it low down. */
const TIER_GLOW = [0.26, 0.34, 0.22, 0.06, 0.14, 0.04, 0.03, 0.03, 0.03]

/** The tower's lights, drawn over the night. */
export class TowerLights {
	private readonly p = planTower()
	private readonly tier = faces(this.p, SECTIONS[1], GLAZING.glass!)
	private readonly cab = faces(this.p, SECTIONS[3], GLAZING.cab!)

	static for(map: MapData): TowerLights | null {
		return map.features.some((f) => f.kind === MAIN_TOWER && isMainTowerPart(f)) ? new TowerLights() : null
	}

	/** The outline on the screen of the octagons at these [radius, height]s, or null where any is behind the eye. */
	private hullOf(cam: Camera, rings: [number, number][]): Pt[] | null {
		const pts: Pt[] = []
		for (const [r, y] of rings) {
			for (const q of ring(this.p, r, y)) {
				const [sx, sy, ppm] = cam.toScreen(q[0], q[2], q[1])
				if (!ppm) return null
				pts.push([sx, sy])
			}
		}
		return hull(pts)
	}

	/** An annex's outline on the screen, if it stands between the eye and the shaft. */
	private annexInFront(cam: Camera, x: (typeof ANNEXES)[number]): Pt[] | null {
		const p = this.p
		const mid = onMap(p, (x.a0 + x.a1) / 2, (x.b0 + x.b1) / 2)
		const near = cam.toScreen(mid[0], mid[1], x.h / 2)[2] > cam.toScreen(p.c[0], p.c[1], x.h / 2)[2]
		if (!near) return null
		const pts: Pt[] = []
		for (const [a, b] of [[x.a0, x.b0], [x.a1, x.b0], [x.a1, x.b1], [x.a0, x.b1]]) {
			for (const y of [0, x.h]) {
				const q = onMap(p, a, b)
				const [sx, sy, ppm] = cam.toScreen(q[0], q[1], y)
				if (!ppm) return null
				pts.push([sx, sy])
			}
		}
		return hull(pts)
	}

	/** Leaves out of what is drawn next whatever stands in front of it. */
	private clipOut(gc: CanvasRenderingContext2D, cam: Camera, holes: (Pt[] | null)[]) {
		for (const h of holes) {
			if (!h) continue
			gc.beginPath()
			gc.rect(-cam.w, -cam.h, cam.w * 3, cam.h * 3)
			h.forEach(([x, y], i) => (i ? gc.lineTo(x, y) : gc.moveTo(x, y)))
			gc.closePath()
			gc.clip('evenodd')
		}
	}

	private fill(gc: CanvasRenderingContext2D, pts: Pt[], style: string | CanvasGradient) {
		gc.fillStyle = style
		gc.beginPath()
		pts.forEach(([x, y], i) => (i ? gc.lineTo(x, y) : gc.moveTo(x, y)))
		gc.closePath()
		gc.fill()
	}

	/** The panes of the faces turned to the eye, each in the colour `light` gives it (or none). */
	private panes(gc: CanvasRenderingContext2D, cam: Camera, faces: Face[], light: (row: number, col: number, k: number) => string | null) {
		const eye = cam.three.position
		faces.forEach((f, k) => {
			if ((eye.x - f.mid[0]) * f.n[0] + (eye.y - f.mid[1]) * f.n[1] + (eye.z - f.mid[2]) * f.n[2] <= 0) return
			for (const { q, row, col } of f.panes) {
				const style = light(row, col, k)
				if (!style) continue
				const pts: Pt[] = []
				for (const v of q) {
					const [sx, sy, ppm] = cam.toScreen(v[0], v[2], v[1])
					if (!ppm) return
					pts.push([sx, sy])
				}
				this.fill(gc, pts, style)
			}
		})
	}

	private halo(gc: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, a: number) {
		const g = gc.createRadialGradient(x, y, 0, x, y, r)
		g.addColorStop(0, `rgb(${rgb} / ${a})`)
		g.addColorStop(0.35, `rgb(${rgb} / ${a * 0.35})`)
		g.addColorStop(1, `rgb(${rgb} / 0)`)
		gc.fillStyle = g
		gc.fillRect(x - r, y - r, r * 2, r * 2)
	}

	draw(gc: CanvasRenderingContext2D, cam: Camera, strength: number) {
		const p = this.p
		const [bx, by, ppm] = cam.toScreen(p.c[0], p.c[1], 0)
		const [tx, ty] = cam.toScreen(p.c[0], p.c[1], ROOF.top)
		if (!ppm || !Number.isFinite(tx)) return
		const m = 60
		if (Math.max(bx, tx) < -m || Math.min(bx, tx) > cam.w + m || Math.max(by, ty) < -m || Math.min(by, ty) > cam.h + m) return
		gc.globalAlpha = strength
		const [shaft, glass, band, cab, drum] = SECTIONS
		// Seen from above, each part hides what is under it, and the annexes hide the shaft's foot from where they
		// stand in front of it.
		const eave: [number, number][] = [[ROOF.r, ROOF.y - 0.6], [ROOF.rTop, ROOF.top]]
		const roof = this.hullOf(cam, [[ROOF.r, ROOF.y], ...eave])
		const overCab = this.hullOf(cam, [[cab.r0, cab.y0], ...eave])
		const overBand = this.hullOf(cam, [[band.r0, band.y0], ...eave])
		const head = this.hullOf(cam, [[glass.r0, glass.y0], [glass.r1, glass.y1], ...eave])
		const annexes = ANNEXES.map((x) => this.annexInFront(cam, x))

		// The shaft: floodlit from its foot, pale there, then blue to the top.
		const s = this.hullOf(cam, [[shaft.r0, shaft.y0], [shaft.r1, shaft.y1]])
		const [sx, sy] = cam.toScreen(p.c[0], p.c[1], shaft.y1)
		if (s) {
			gc.save()
			this.clipOut(gc, cam, [head, ...annexes])
			const g = gc.createLinearGradient(bx, by, sx, sy)
			g.addColorStop(0, 'rgb(240 244 228 / 0.5)')
			g.addColorStop(0.08, 'rgb(190 222 240 / 0.38)')
			g.addColorStop(0.45, 'rgb(80 155 205 / 0.3)')
			g.addColorStop(1, 'rgb(70 125 190 / 0.22)')
			this.fill(gc, s, g)
			gc.restore()
		}
		// The glazed tier: green light seen through its panes, low down; its frames stay dark.
		gc.save()
		this.clipOut(gc, cam, [overBand])
		this.panes(gc, cam, this.tier, (row) => `rgb(80 205 120 / ${TIER_GLOW[row] ?? 0.03})`)
		gc.restore()
		// The band under the cab, lit warm all round.
		gc.save()
		this.clipOut(gc, cam, [overCab])
		const w = this.hullOf(cam, [[band.r0, band.y0], [band.r1, band.y1]])
		if (w) this.fill(gc, w, 'rgb(255 214 140 / 0.3)')
		gc.restore()
		// The cab: a few of its panes lit from within, the rest faintly.
		gc.save()
		this.clipOut(gc, cam, [roof])
		this.panes(gc, cam, this.cab, (row, col, k) => (hash(k, col, row) > 0.55 ? 'rgb(255 210 140 / 0.3)' : 'rgb(255 210 140 / 0.05)'))
		gc.restore()

		// A light at each turned-up corner of the roof; the drum and the dome floodlit.
		const k = Math.max(0.6, Math.min(2.5, ppm))
		for (let i = 0; i < 8; i++) {
			const q = corner(p, i, ROOF.r, ROOF.y + ROOF.lift)
			const [x, y, d] = cam.toScreen(q[0], q[2], q[1])
			if (d) this.halo(gc, x, y, 3.2 * k, '160 215 255', 0.5)
		}
		const dr = this.hullOf(cam, [[drum.r0, drum.y0], [drum.r1, drum.y1]])
		if (dr) this.fill(gc, dr, 'rgb(225 235 140 / 0.22)')
		const d = this.hullOf(cam, [[DOME.r, DOME.y - DOME.r * 0.6], [DOME.r * 0.8, DOME.y + DOME.r * 0.6], [DOME.r * 0.3, DOME.y + DOME.r * 0.95]])
		if (d) this.fill(gc, d, 'rgb(255 236 170 / 0.3)')
		const [dx, dy] = cam.toScreen(p.c[0], p.c[1], DOME.y)
		this.halo(gc, dx, dy, 6 * k, '255 225 140', 0.18)

		// A little light pooled at its foot.
		gc.save()
		this.clipOut(gc, cam, annexes)
		this.halo(gc, bx, by, Math.max(5, 16 * k), '200 235 255', 0.18)
		gc.restore()
		gc.globalAlpha = 1
	}
}
