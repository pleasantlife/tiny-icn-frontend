// A building modelled from its photograph (Terminal 1, the concourse) drawn as one mesh lit like every other
// building, with its creases (roof edges, ridges, seams, the ends of things) traced in faint lines, each a little
// darker than the faces either side of it, and less so and thinner the further the camera is.
import * as THREE from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import type { Camera } from './camera.ts'

const DEG = Math.PI / 180
/** How sharp a crease must be to be drawn, and how dark its line is beside its faces: close up, and far out. */
const CREASE_DEG = 25
const LINE_NEAR = 0.7
const LINE_FAR = 0.9

/**
 * The creases of a mesh of triangles: each edge where its two faces meet at more than `deg`, or that has only one,
 * as a line coloured like its faces (the two averaged). Lines are drawn opaque, so where they meet they do not
 * darken twice. With `smooth`, how two faces meet at an edge is told by the normals they carry there, not by their
 * own flat facing: on a smooth surface those are the surface's, the same either side, however thin its triangles.
 */
function creases(geometry: THREE.BufferGeometry, deg: number, smooth = false): LineSegmentsGeometry {
	const pos = geometry.getAttribute('position'), col = geometry.getAttribute('color'), nor = geometry.getAttribute('normal')
	const limit = Math.cos(deg * DEG)
	// Each vertex as the number of the first one at its place (to 2 cm), so edges can be keyed by numbers.
	const ids = new Map<string, number>()
	const id = new Int32Array(pos.count)
	for (let i = 0; i < pos.count; i++) {
		const k = `${Math.round(pos.getX(i) * 50)},${Math.round(pos.getY(i) * 50)},${Math.round(pos.getZ(i) * 50)}`
		let v = ids.get(k)
		if (v === undefined) ids.set(k, (v = ids.size))
		id[i] = v
	}
	const open = new Map<number, { a: number; b: number; n: THREE.Vector3; c: THREE.Color }>()
	const points: number[] = [], colors: number[] = []
	const line = (a: number, b: number, c: THREE.Color) => {
		points.push(pos.getX(a), pos.getY(a), pos.getZ(a), pos.getX(b), pos.getY(b), pos.getZ(b))
		colors.push(c.r, c.g, c.b, c.r, c.g, c.b)
	}
	const [p, q, r, na, nb] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
	for (let t = 0; t < pos.count; t += 3) {
		p.fromBufferAttribute(pos, t)
		q.fromBufferAttribute(pos, t + 1).sub(p)
		r.fromBufferAttribute(pos, t + 2).sub(p)
		const face = q.clone().cross(r)
		if (face.lengthSq() < 1e-12 && !smooth) continue
		face.normalize()
		const c = new THREE.Color().fromBufferAttribute(col, t)
		for (const [a, b] of [[t, t + 1], [t + 1, t + 2], [t + 2, t]]) {
			const [ka, kb] = [id[a], id[b]]
			if (ka === kb) continue
			const n = smooth ? na.fromBufferAttribute(nor, a).add(nb.fromBufferAttribute(nor, b)).normalize() : face
			const k = ka < kb ? ka * 2 ** 26 + kb : kb * 2 ** 26 + ka
			const other = open.get(k)
			if (!other) {
				open.set(k, { a, b, n: smooth ? n.clone() : n, c })
				continue
			}
			open.delete(k)
			if (other.n.dot(n) <= limit) line(a, b, other.c.clone().lerp(c, 0.5))
		}
	}
	for (const { a, b, c } of open.values()) line(a, b, c)
	return new LineSegmentsGeometry().setPositions(points).setColors(colors)
}

export interface LinedOptions {
	/** How dark its creases are beside their faces, close up and far out (by default faint: 0.7 and 0.9). */
	ink?: [number, number]
	/** How sharp a crease must be to be drawn, degrees (by default 25): more for a smooth shell, whose gentle folds
	 * between its facets are not edges. */
	crease?: number
	/** Is it a smooth surface, its faces carrying the surface's own normals? Then its creases are found from those,
	 * so its thin triangles (where a curved roof is cut to a ragged outline) do not show as creases. */
	smooth?: boolean
	/** Fine lines drawn on it as well as its creases (mullions, roof seams, skylight frames): pairs of [x, y, z]
	 * points, in one colour, shown only close enough in that they do not crowd together. */
	detail?: { points: number[]; color: string }
}

export class LinedMesh {
	readonly group = new THREE.Group()
	private readonly lines: LineMaterial
	private readonly detail: LineSegments2 | null = null
	private readonly near: number
	private readonly far: number

	/** `geometry` in its own copy of `material` (the other buildings'), with its creases. */
	constructor(geometry: THREE.BufferGeometry, material: THREE.Material, options: LinedOptions = {}) {
		;[this.near, this.far] = options.ink ?? [LINE_NEAR, LINE_FAR]
		// Set a hair behind its lines so they are not lost in its faces.
		const solid = material.clone()
		solid.polygonOffset = true
		solid.polygonOffsetFactor = 1
		solid.polygonOffsetUnits = 1
		const mesh = new THREE.Mesh(geometry, solid)
		mesh.matrixAutoUpdate = false

		// The material's colour scales each line's own: how much darker than its faces it is drawn.
		this.lines = new LineMaterial({ color: new THREE.Color(this.near, this.near, this.near), linewidth: 1, vertexColors: true })
		this.lines.fog = true
		const lines = new LineSegments2(creases(geometry, options.crease ?? CREASE_DEG, options.smooth), this.lines)
		lines.matrixAutoUpdate = false
		this.group.add(mesh, lines)

		if (options.detail?.points.length) {
			const m = new LineMaterial({ color: new THREE.Color(options.detail.color), linewidth: 1, transparent: true, opacity: 0 })
			m.fog = true
			this.detail = new LineSegments2(new LineSegmentsGeometry().setPositions(options.detail.points), m)
			this.detail.matrixAutoUpdate = false
			this.detail.visible = false
			this.group.add(this.detail)
		}
	}

	update(cam: Camera) {
		const near = Math.max(0, Math.min(1, (cam.s - 0.2) / 1.6))
		const k = this.far + (this.near - this.far) * near
		this.lines.color.setRGB(k, k, k)
		this.lines.linewidth = 0.6 + 0.6 * near
		this.lines.resolution.set(cam.w, cam.h)
		if (this.detail) {
			// Fine lines come in once they are a few pixels apart, and are at their darkest a little closer still.
			const show = Math.max(0, Math.min(1, (cam.s - 0.5) / 0.8))
			const m = this.detail.material as LineMaterial
			this.detail.visible = show > 0
			m.opacity = 0.55 * show
			m.linewidth = 0.7 + 0.3 * show
			m.resolution.set(cam.w, cam.h)
		}
	}
}
