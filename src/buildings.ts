// The buildings as solids: every OSM footprint raised to its height, with a flat roof in the colour the map used to
// paint it, and the boarding bridges as boxes on their legs. The sun lights them (world.ts); their shadows are
// painted on the ground tiles. Grouped by square kilometre so the parts out of view are skipped.
import * as THREE from 'three'
import type { Feature, MapData } from './map-data.ts'
import { roofColor } from './paint.ts'

const CELL = 1000
const GLASS = '#c3d2da'
const BRIDGE = '#e4e7ea'

export class Builder {
	pos: number[] = []
	nor: number[] = []
	col: number[] = []
	private c = new THREE.Color()

	/** A triangle facing `n` (its vertices are put in the order that faces that way). */
	tri(a: number[], b: number[], d: number[], n: number[], color: string) {
		const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
		const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]
		const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx
		if (fx * n[0] + fy * n[1] + fz * n[2] < 0) [b, d] = [d, b]
		this.c.set(color)
		for (const v of [a, b, d]) {
			this.pos.push(v[0], v[1], v[2])
			this.nor.push(n[0], n[1], n[2])
			this.col.push(this.c.r, this.c.g, this.c.b)
		}
	}

	quad(a: number[], b: number[], c: number[], d: number[], n: number[], color: string) {
		this.tri(a, b, c, n, color)
		this.tri(a, c, d, n, color)
	}

	/** A triangle of a smooth surface: each vertex has its own normal, and it faces the way they point together. */
	triSmooth(a: number[], b: number[], d: number[], na: number[], nb: number[], nd: number[], color: string) {
		const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
		const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]
		const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx
		if (fx * (na[0] + nb[0] + nd[0]) + fy * (na[1] + nb[1] + nd[1]) + fz * (na[2] + nb[2] + nd[2]) < 0) {
			;[b, d] = [d, b]
			;[nb, nd] = [nd, nb]
		}
		this.c.set(color)
		for (const [v, n] of [[a, na], [b, nb], [d, nd]]) {
			this.pos.push(v[0], v[1], v[2])
			this.nor.push(n[0], n[1], n[2])
			this.col.push(this.c.r, this.c.g, this.c.b)
		}
	}

	geometry() {
		const g = new THREE.BufferGeometry()
		g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
		g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
		g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
		g.computeBoundingSphere()
		return g
	}
}

/** A closed ring of flat [x, y, …] without its repeated last point. */
function open(r: number[]) {
	const n = r.length
	return n >= 4 && r[0] === r[n - 2] && r[1] === r[n - 1] ? r.slice(0, n - 2) : r
}

function signedArea(r: number[]) {
	let a = 0
	for (let i = 0; i < r.length; i += 2) {
		const j = (i + 2) % r.length
		a += r[i] * r[j + 1] - r[j] * r[i + 1]
	}
	return a / 2
}

function addBuilding(b: Builder, f: Feature) {
	const h = f.h ?? 9
	const roof = roofColor(f)
	const wall = f.kind === 'terminal' ? GLASS : roof
	const rings = (f.g as number[][]).map(open).filter((r) => r.length >= 6)
	if (!rings.length) return

	// The roof, triangulated with its courtyards left open.
	const contour = []
	for (let i = 0; i < rings[0].length; i += 2) contour.push(new THREE.Vector2(rings[0][i], rings[0][i + 1]))
	const holes = rings.slice(1).map((r) => {
		const out = []
		for (let i = 0; i < r.length; i += 2) out.push(new THREE.Vector2(r[i], r[i + 1]))
		return out
	})
	const all = contour.concat(...holes)
	for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, holes)) {
		b.tri([all[i].x, h, all[i].y], [all[j].x, h, all[j].y], [all[k].x, h, all[k].y], [0, 1, 0], roof)
	}

	// Walls, each facing away from the solid: out of the outline, into each courtyard.
	rings.forEach((r, ri) => {
		const ccw = signedArea(r) > 0
		for (let i = 0; i < r.length; i += 2) {
			const j = (i + 2) % r.length
			const x0 = r[i], y0 = r[i + 1], x1 = r[j], y1 = r[j + 1]
			const len = Math.hypot(x1 - x0, y1 - y0)
			if (len < 0.01) continue
			// With y pointing down the map, a counter-clockwise (positive area) ring has its outside to the left of travel.
			const s = (ccw === (ri === 0) ? 1 : -1)
			const n = [((y1 - y0) / len) * s, 0, (-(x1 - x0) / len) * s]
			b.quad([x0, 0, y0], [x1, 0, y1], [x1, h, y1], [x0, h, y0], n, wall)
		}
	})
}

/** A boarding bridge's box: how high its floor and roof are, and half its width. */
export const BRIDGE_BOX = { z0: 3.6, z1: 6.4, hw: 1.6 }

/** A boarding bridge: a box along its line, about five metres up. */
function addBridge(b: Builder, f: Feature) {
	const g = f.g as number[]
	const { z0, z1, hw } = BRIDGE_BOX
	for (let i = 0; i < g.length - 2; i += 2) {
		const x0 = g[i], y0 = g[i + 1], x1 = g[i + 2], y1 = g[i + 3]
		const len = Math.hypot(x1 - x0, y1 - y0)
		if (len < 0.5) continue
		const ux = (x1 - x0) / len, uy = (y1 - y0) / len
		const px = -uy * hw, py = ux * hw
		const c = (x: number, y: number, side: number, z: number) => [x + px * side, z, y + py * side]
		const corners = (z: number) => [c(x0, y0, 1, z), c(x1, y1, 1, z), c(x1, y1, -1, z), c(x0, y0, -1, z)]
		const lo = corners(z0), hi = corners(z1)
		b.quad(hi[0], hi[1], hi[2], hi[3], [0, 1, 0], BRIDGE)
		b.quad(lo[0], lo[1], lo[2], lo[3], [0, -1, 0], BRIDGE)
		b.quad(lo[0], lo[1], hi[1], hi[0], [-uy, 0, ux], BRIDGE)
		b.quad(lo[3], lo[2], hi[2], hi[3], [uy, 0, -ux], BRIDGE)
		b.quad(lo[1], lo[2], hi[2], hi[1], [ux, 0, uy], BRIDGE)
		b.quad(lo[0], lo[3], hi[3], hi[0], [-ux, 0, -uy], BRIDGE)
		// A leg under the far end.
		const lx = x1 - ux * 2, ly = y1 - uy * 2
		const leg = (sx: number, sy: number) => [lx + sx * 0.4, 0, ly + sy * 0.4]
		const legTop = (sx: number, sy: number) => [lx + sx * 0.4, z0, ly + sy * 0.4]
		for (const [ax, ay, bx, by, nx, ny] of [[-1, -1, 1, -1, 0, -1], [1, -1, 1, 1, 1, 0], [1, 1, -1, 1, 0, 1], [-1, 1, -1, -1, -1, 0]])
			b.quad(leg(ax, ay), leg(bx, by), legTop(bx, by), legTop(ax, ay), [nx, 0, ny], '#9aa0a6')
	}
}

/** Every building but those `skip` picks out (built on their own), and the boarding bridges. */
export function buildingMeshes(map: MapData, material: THREE.Material, skip: (f: Feature) => boolean = () => false): THREE.Group {
	const cells = new Map<string, Builder>()
	const builderAt = (x: number, y: number) => {
		const key = `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`
		let b = cells.get(key)
		if (!b) cells.set(key, (b = new Builder()))
		return b
	}
	for (const f of map.features) {
		if (f.k === 'building' && !skip(f)) addBuilding(builderAt((f.box[0] + f.box[2]) / 2, (f.box[1] + f.box[3]) / 2), f)
		else if (f.k === 'jet_bridge') addBridge(builderAt(f.g[0], f.g[1]), f)
	}
	const group = new THREE.Group()
	for (const b of cells.values()) {
		if (!b.pos.length) continue
		const mesh = new THREE.Mesh(b.geometry(), material)
		mesh.matrixAutoUpdate = false
		group.add(mesh)
	}
	return group
}
