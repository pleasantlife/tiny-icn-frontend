// The 3D airframe of each type, in its airline's colours: a tapered fuselage with a cockpit windscreen, swept wings
// with dihedral, engines under them (or on the tail of business jets), the tailplane and the fin with the airline's
// mark. Built once per type and livery, as one geometry with a colour on every vertex.
//
// Local axes: X towards the nose, Y up, Z towards the right wing. Metres; the ground is at Y = 0.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Livery } from './airlines.ts'
import { dihedral, heightsOf, type Model, shapeOf } from './plane-art.ts'

const WING = '#d3d7da'
const STAB = '#d0d4d7'
const GLASS = '#26313d'
const INTAKE = '#4b5058'

const cache = new Map<string, THREE.BufferGeometry>()

/** Gives every vertex of a part one colour (or one per vertex, by its normal), and strips what merging cannot use. */
function finish(g: THREE.BufferGeometry, color: string | ((n: THREE.Vector3) => string)): THREE.BufferGeometry {
	if (g.index) g = g.toNonIndexed()
	g.deleteAttribute('uv')
	if (!g.getAttribute('normal')) g.computeVertexNormals()
	const n = g.getAttribute('normal')
	const out = new Float32Array(n.count * 3)
	const c = new THREE.Color()
	const v = new THREE.Vector3()
	for (let i = 0; i < n.count; i++) {
		c.set(typeof color === 'string' ? color : color(v.fromBufferAttribute(n, i)))
		out[i * 3] = c.r
		out[i * 3 + 1] = c.g
		out[i * 3 + 2] = c.b
	}
	g.setAttribute('color', new THREE.BufferAttribute(out, 3))
	g.clearGroups()
	return g
}

/** A flat outline (x along the airframe, y across it) as a slab `thick` metres deep, its middle at height `z`. */
function slab(pts: number[], thick: number, z: number): THREE.BufferGeometry {
	const shape = new THREE.Shape()
	// y is negated so that turning the slab to lie flat puts it back on the right side.
	shape.moveTo(pts[0], -pts[1])
	for (let i = 2; i < pts.length; i += 2) shape.lineTo(pts[i], -pts[i + 1])
	const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false })
	g.rotateX(-Math.PI / 2)
	g.translate(0, z - thick / 2, 0)
	return g
}

/** Raises a part's vertices towards its tips. */
function lift(g: THREE.BufferGeometry, from: number, rate: number) {
	const p = g.getAttribute('position')
	for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + Math.max(0, Math.abs(p.getZ(i)) - from) * rate)
	g.computeVertexNormals()
}

/** The fuselage: rings of an oval section along the body, nose and tail cone tapering, its top and belly in the livery. */
function fuselage(m: Model, top: string, belly: string): THREE.BufferGeometry {
	const L = m.len, hw = m.fus / 2
	const { centre } = heightsOf(m)
	const nose = Math.min(m.fus * 1.5, L * 0.12)
	const xn = L / 2 - nose
	const xt = -L / 2 + L * 0.2
	const section = (x: number) => {
		if (x > xn) {
			const t = (x - xn) / nose
			return { r: hw * Math.sqrt(Math.max(0.0004, 1 - t * t)), c: centre - hw * 0.12 * t }
		}
		if (x >= xt) return { r: hw, c: centre }
		const t = (xt - x) / (xt + L / 2)
		// The tail cone narrows and sweeps up.
		return { r: hw * (1 - t * t * 0.82), c: centre + hw * 0.55 * t }
	}
	const xs: number[] = []
	for (let a = 0; a <= 7; a++) xs.push(xn + nose * Math.cos(((a / 7) * Math.PI) / 2))
	for (let k = 0; k <= 7; k++) xs.push(xt + (-L / 2 - xt) * (k / 7))
	const SEG = 18
	const pos: number[] = []
	const nor: number[] = []
	const col: number[] = []
	const c = new THREE.Color()
	const ring = xs.map((x, si) => {
		const { r, c: cz } = section(x)
		const rh = r * 1.06
		// The slope of the outline, for normals that lean forward on the nose and back on the tail.
		const near = si < xs.length - 1 ? xs[si + 1] : xs[si - 1]
		const slope = (section(near).r - r) / (near - x || 1)
		const pts: { p: number[]; n: number[] }[] = []
		for (let j = 0; j <= SEG; j++) {
			const f = (j / SEG) * Math.PI * 2
			const ny = Math.cos(f) / rh, nz = Math.sin(f) / r
			const l = Math.hypot(ny, nz)
			const n = new THREE.Vector3(-slope, ny / l, nz / l).normalize()
			pts.push({ p: [x, cz + rh * Math.cos(f), r * Math.sin(f)], n: [n.x, n.y, n.z] })
		}
		return pts
	})
	const push = (v: { p: number[]; n: number[] }, color: string) => {
		pos.push(...v.p)
		nor.push(...v.n)
		c.set(color)
		col.push(c.r, c.g, c.b)
	}
	for (let s = 0; s < xs.length - 1; s++) {
		if (xs[s] === xs[s + 1]) continue
		const mx = (xs[s] + xs[s + 1]) / 2
		for (let j = 0; j < SEG; j++) {
			const f = ((j + 0.5) / SEG) * Math.PI * 2
			const side = Math.abs(Math.sin(f))
			let color = Math.cos(f) > -0.22 ? top : belly
			// The windscreen: a dark band round the front of the nose, above its middle.
			if (mx > xn + nose * 0.2 && mx < xn + nose * 0.7 && Math.cos(f) > 0.1 && Math.cos(f) < 0.75 && side > 0.3) color = GLASS
			const a = ring[s][j], b = ring[s + 1][j], d = ring[s + 1][j + 1], e = ring[s][j + 1]
			// Stations run nose to tail and angles over the top to the right: this order faces outward.
			push(a, color); push(e, color); push(d, color)
			push(a, color); push(d, color); push(b, color)
		}
	}
	// Close the tail cone.
	const last = ring[ring.length - 1]
	const end = { p: [xs[xs.length - 1], section(xs[xs.length - 1]).c, 0], n: [-1, 0, 0] }
	for (let j = 0; j < SEG; j++) {
		push(end, belly); push({ p: last[j].p, n: [-1, 0, 0] }, belly); push({ p: last[j + 1].p, n: [-1, 0, 0] }, belly)
	}
	const g = new THREE.BufferGeometry()
	g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
	g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
	g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
	// Make sure every triangle faces out (the ring order above is checked here rather than trusted).
	const tail = xs[xs.length - 1] + 0.01
	orient(g, (p) => (p.x < tail ? new THREE.Vector3(-1, 0, 0) : new THREE.Vector3(0, p.y - section(p.x).c, p.z)))
	return g
}

/** Flips any triangle whose winding faces against `out` (a direction away from the solid at a point). */
function orient(g: THREE.BufferGeometry, out: (p: THREE.Vector3) => THREE.Vector3) {
	const p = g.getAttribute('position') as THREE.BufferAttribute
	const n = g.getAttribute('normal') as THREE.BufferAttribute
	const col = g.getAttribute('color') as THREE.BufferAttribute
	const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
	const swap = (attr: THREE.BufferAttribute, i: number, j: number) => {
		for (let k = 0; k < attr.itemSize; k++) {
			const t = attr.array[i * attr.itemSize + k]
			attr.array[i * attr.itemSize + k] = attr.array[j * attr.itemSize + k]
			attr.array[j * attr.itemSize + k] = t
		}
	}
	for (let i = 0; i < p.count; i += 3) {
		a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2)
		const face = b.clone().sub(a).cross(c.clone().sub(a))
		const mid = a.clone().add(b).add(c).divideScalar(3)
		if (face.dot(out(mid)) < 0) {
			swap(p, i + 1, i + 2)
			swap(n, i + 1, i + 2)
			if (col) swap(col, i + 1, i + 2)
		}
	}
}

function helicopter(m: Model, lv: Livery): THREE.BufferGeometry {
	const L = m.len, hw = m.fus / 2
	const { centre, top } = heightsOf(m)
	const body = new THREE.SphereGeometry(1, 16, 10)
	body.scale(L * 0.27, hw * 1.15, hw * 1.05)
	body.translate(L * 0.1, centre, 0)
	const boom = new THREE.CylinderGeometry(0.35, 0.5, L * 0.5, 8)
	boom.rotateZ(Math.PI / 2)
	boom.translate(-L * 0.28, centre + hw * 0.3, 0)
	const fin = new THREE.BoxGeometry(1.4, 2, 0.2)
	fin.translate(-L * 0.5, centre + hw * 0.3 + 0.8, 0)
	const blade = (a: number) => {
		const b = new THREE.BoxGeometry(m.span, 0.12, 0.45)
		b.rotateY(a)
		b.translate(L * 0.1, top + 0.4, 0)
		return finish(b, '#3c4148')
	}
	return mergeGeometries([finish(body, (n) => (n.y > -0.25 ? lv.body : lv.belly ?? lv.body)), finish(boom, lv.body), finish(fin, lv.tail), blade(Math.PI / 4), blade(-Math.PI / 4)])
}

/** The airframe for a type in a livery, shared by every aircraft that looks the same. */
export function airframe(m: Model, lv: Livery): THREE.BufferGeometry {
	const key = `${m.key}|${lv.body}|${lv.belly}|${lv.tail}|${lv.mark}|${lv.engine}`
	const hit = cache.get(key)
	if (hit) return hit
	const geometry = m.kind === 'heli' ? helicopter(m, lv) : build(m, lv)
	geometry.computeBoundingSphere()
	cache.set(key, geometry)
	return geometry
}

function build(m: Model, lv: Livery): THREE.BufferGeometry {
	const s = shapeOf(m)
	const L = m.len, hw = m.fus / 2
	const h = heightsOf(m)
	const parts: THREE.BufferGeometry[] = [fuselage(m, lv.body, lv.belly ?? lv.body)]

	// Wings, their roots run in under the fuselage.
	const thick = Math.max(0.22, m.fus * 0.07)
	for (const w of s.wings) {
		const pts = w.slice()
		pts[1] *= 0.3
		pts[9] *= 0.3
		const g = slab(pts, thick, h.wing)
		lift(g, hw, dihedral(m))
		parts.push(finish(g, WING))
	}
	// The tailplane, at the top of the tail cone.
	const stabZ = h.centre + hw * 0.62
	for (const st of s.stabs) {
		const g = slab(st, thick * 0.8, stabZ)
		lift(g, hw * 0.4, 0.1)
		parts.push(finish(g, STAB))
	}

	// Engines: pods hanging under the wing, intake forward.
	const engine = lv.engine ?? '#e8eaec'
	for (const e of s.engines) {
		const r = e.w / 2
		const pod = new THREE.CylinderGeometry(r, r * 0.78, e.len, 14)
		pod.rotateZ(-Math.PI / 2)
		let y: number
		if (m.kind === 'biz') y = h.centre + hw * 0.25
		else if (m.kind === 'prop') y = h.wing - r * 0.35
		else y = h.wing + Math.max(0, Math.abs(e.y) - hw) * dihedral(m) - r * 0.95
		pod.translate(e.x - e.len / 2, y, e.y)
		parts.push(finish(pod, (n) => (n.x > 0.9 ? INTAKE : engine)))
	}

	// The fin: standing on the tail cone, its root sunk a little into it so no gap shows.
	const f = s.fin
	const rootX = (f[0] + f[6]) / 2
	const t = (-L / 2 + L * 0.2 - rootX) / (L * 0.2)
	const base = h.centre + hw * 0.55 * t + hw * (1 - t * t * 0.82) * 1.06 - 0.2
	const finThick = Math.max(0.2, m.fus * 0.06)
	const shape = new THREE.Shape()
	shape.moveTo(f[0], base - hw * 0.4)
	shape.lineTo(f[2], base + f[3])
	shape.lineTo(f[4], base + f[5])
	shape.lineTo(f[6], base - hw * 0.4)
	const fin = new THREE.ExtrudeGeometry(shape, { depth: finThick, bevelEnabled: false })
	fin.translate(0, 0, -finThick / 2)
	parts.push(finish(fin, lv.tail))

	// The airline's mark: a disc on each side of the fin.
	if (lv.mark) {
		const mx = (f[0] + f[2] + f[4] + f[6]) / 4
		const my = base + f[3] * 0.5
		const r = Math.min(f[3] * 0.24, Math.abs(f[0] - f[6]) * 0.3)
		for (const side of [1, -1]) {
			const disc = new THREE.CircleGeometry(r, 20)
			if (side < 0) disc.rotateY(Math.PI)
			disc.translate(mx, my, side * (finThick / 2 + 0.03))
			parts.push(finish(disc, lv.mark))
		}
	}
	return mergeGeometries(parts)
}
