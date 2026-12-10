// The parked cars stood up in 3D, close in: a small saloon (body, a glasshouse narrower than it, dark sills for
// the wheels), the same car in the same bay the ground tiles paint flat (parking.ts lays both out). There are
// tens of thousands when the car parks are full, so one shape is drawn many times in a call (instancing), each in
// its own colour and a little bigger or smaller, a block of car park per call so blocks out of view are skipped.
// Further out a car is a few pixels; the painted one under it is all that is needed, and the 3D block is hidden.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Camera } from './camera.ts'
import { SHOW } from './config.ts'
import type { MapData } from './map-data.ts'
import { CAR_LENGTH, CAR_WIDTH, parkedCars } from './parking.ts'

const CELL = 200 // metres: one draw call per block of car park

/** A side profile (x along the car, y up) made solid across `width`, each vertex coloured by which way it faces. */
function solid(profile: number[], width: number, color: (n: THREE.Vector3) => number): THREE.BufferGeometry {
	const shape = new THREE.Shape()
	shape.moveTo(profile[0], profile[1])
	for (let i = 2; i < profile.length; i += 2) shape.lineTo(profile[i], profile[i + 1])
	let g: THREE.BufferGeometry = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false })
	g.translate(0, 0, -width / 2)
	g.deleteAttribute('uv')
	g.clearGroups()
	if (g.index) g = g.toNonIndexed()
	const n = g.getAttribute('normal')
	const v = new THREE.Vector3()
	const col = new Float32Array(n.count * 3)
	for (let i = 0; i < n.count; i++) col.fill(color(v.fromBufferAttribute(n, i)), i * 3, i * 3 + 3)
	g.setAttribute('color', new THREE.BufferAttribute(col, 3))
	return g
}

/** One car, nose towards +x, 4.5 m by 1.84 m. Its paint is white here: each car's colour multiplies it. */
function carGeometry(): THREE.BufferGeometry {
	const L = CAR_LENGTH / 2
	const W = CAR_WIDTH
	// Bumper to bumper: boot, rear screen's foot, bonnet's front edge, nose.
	const body = solid([-L, 0.32, L, 0.32, L, 0.72, L - 0.25, 0.86, 0.95, 0.92, -1.55, 0.95, -L + 0.05, 0.9, -L, 0.75], W, () => 1)
	// The glasshouse: windscreen raked back, a flat roof in the paint, dark glass all round.
	const cabin = solid([1.0, 0.9, -1.45, 0.9, -1.25, 1.42, 0.15, 1.45], W * 0.82, (n) => (n.y > 0.8 ? 1 : 0.16))
	// Sills and wheels, in shadow under the body.
	const under = solid([-L + 0.3, 0.05, L - 0.3, 0.05, L - 0.3, 0.34, -L + 0.3, 0.34], W * 0.94, () => 0.1)
	return mergeGeometries([body, cabin, under])
}

export class Cars {
	readonly group = new THREE.Group()
	private geometry = carGeometry()
	private material = new THREE.MeshLambertMaterial({ vertexColors: true })
	private blocks: { mesh: THREE.InstancedMesh; box: [number, number, number, number] }[] = []
	private map: MapData

	constructor(map: MapData) {
		this.map = map
	}

	/** Lays out the cars again, after the parking feed has changed how full the lots are. */
	rebuild() {
		for (const b of this.blocks) {
			this.group.remove(b.mesh)
			b.mesh.dispose()
		}
		this.blocks = []
		const cells = new Map<string, ReturnType<typeof parkedCars>>()
		for (const c of parkedCars(this.map)) {
			const key = `${Math.floor(c.x / CELL)},${Math.floor(c.y / CELL)}`
			const list = cells.get(key)
			if (list) list.push(c)
			else cells.set(key, [c])
		}
		const m = new THREE.Matrix4()
		const q = new THREE.Quaternion()
		const up = new THREE.Vector3(0, 1, 0)
		const pos = new THREE.Vector3()
		const scale = new THREE.Vector3()
		const color = new THREE.Color()
		for (const [key, cars] of cells) {
			const mesh = new THREE.InstancedMesh(this.geometry, this.material, cars.length)
			cars.forEach((c, i) => {
				// Small cars and big ones: a little shorter or longer, lower or taller.
				const k = 0.9 + c.r * 0.2
				q.setFromAxisAngle(up, -Math.atan2(c.ny, c.nx))
				m.compose(pos.set(c.x, 0, c.y), q, scale.set(k, 0.92 + c.r * 0.22, 0.95 + c.r * 0.1))
				mesh.setMatrixAt(i, m)
				mesh.setColorAt(i, color.set(c.color))
			})
			mesh.computeBoundingSphere()
			mesh.matrixAutoUpdate = false
			const [i, j] = key.split(',').map(Number)
			this.blocks.push({ mesh, box: [i * CELL, j * CELL, (i + 1) * CELL, (j + 1) * CELL] })
			this.group.add(mesh)
		}
	}

	/** Shows the blocks near enough for their cars to read as cars. */
	update(cam: Camera) {
		const eye = cam.three.position
		for (const { mesh, box } of this.blocks) {
			const dx = Math.max(box[0] - eye.x, 0, eye.x - box[2])
			const dz = Math.max(box[1] - eye.z, 0, eye.z - box[3])
			mesh.visible = (cam.focal / Math.hypot(dx, dz, eye.y)) * CAR_LENGTH >= SHOW.carMinPx
		}
	}
}
