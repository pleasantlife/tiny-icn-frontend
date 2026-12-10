// The 3D airport: the painted ground, the buildings, and the aircraft with their shadows, seen through the
// bird's-eye camera. Colours are used as written, the way the 2D painting uses them (no colour management),
// so the sun's light only shades them: a roof facing it keeps its colour, walls turned away darken. At night a deep
// blue is multiplied over it all, and then the lit windows are added, hidden by whatever stands in front of them.
import * as THREE from 'three'
import type { Plane } from './aircraft.ts'
import { buildingMeshes } from './buildings.ts'
import type { Camera } from './camera.ts'
import { Cars } from './cars.ts'
import { concourse } from './concourse.ts'
import { isConcourse, isConcoursePart } from './concourse-plan.ts'
import { controlTower } from './control-tower.ts'
import { isMainTowerPart } from './control-tower-plan.ts'
import { departureRoad } from './departure-road.ts'
import { SHOW } from './config.ts'
import { Ground } from './ground.ts'
import type { LinedMesh } from './lined-mesh.ts'
import { type Feature, type MapData, SHADOW } from './map-data.ts'
import { drawnHeight, heightsOf } from './plane-art.ts'
import { airframe } from './plane-mesh.ts'
import { isTerminal1, terminal1 } from './terminal1.ts'
import { isTerminal2, terminal2 } from './terminal2.ts'
import { trafficCenter } from './traffic-center.ts'
import { COLORS } from './paint.ts'
import { nightVeil, setNightLight } from './window-lights.ts'

THREE.ColorManagement.enabled = false

const HAZE = '#c3deeb'

/** An aircraft as it lands on the screen, for the labels, lights and hit-testing over the 3D view. */
export interface Placed {
	plane: Plane
	/** Its middle on screen, CSS px. */
	x: number
	y: number
	/** How far it reaches from there, px. */
	r: number
	/** The top of its outline on screen, px. */
	top: number
	/** Its height above the ground as drawn, metres, and how much it is enlarged to stay visible. */
	height: number
	k: number
	label: [number, number, number, number] | null
}

interface Craft {
	mesh: THREE.Mesh
	shadow: THREE.Mesh
	material: THREE.MeshLambertMaterial
	shadowMaterial: THREE.MeshBasicMaterial
	angle: number
	pitch: number
	bank: number
	seen: number
}

// Flattens a point onto the ground along the sun's rays, a few centimetres up so it sits over the tiles.
const PROJECT = new THREE.Matrix4().set(1, SHADOW[0], 0, 0, 0, 0, 0, 0.06, 0, SHADOW[1], 1, 0, 0, 0, 0, 1)

export class World {
	readonly renderer: THREE.WebGLRenderer
	readonly ground: Ground
	readonly cars: Cars
	/** Terminal 1, the Transportation Center, the concourse and the main control tower, built from their pictures. */
	private readonly modelled: LinedMesh[] = []
	private scene = new THREE.Scene()
	/** The night's blue over the view, and what is lit through it. */
	private readonly veil = nightVeil()
	private readonly lit: THREE.Object3D[] = []
	private craft = new Map<string, Craft>()
	private frame = 0
	private fog: THREE.Fog

	constructor(map: MapData, canvas: HTMLCanvasElement) {
		this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' })
		this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace
		this.renderer.setClearColor(HAZE)
		this.fog = new THREE.Fog(HAZE, 1e4, 1e5)
		this.scene.fog = this.fog

		// Sky light everywhere, and the sun from where the shadows on the tiles say it is.
		this.scene.add(new THREE.AmbientLight(0xffffff, 0.64 * Math.PI))
		const sun = new THREE.DirectionalLight(0xffffff, 0.4 * Math.PI)
		sun.position.set(-SHADOW[0], 1, -SHADOW[1])
		this.scene.add(sun)

		// The sea, out past the edge of the map.
		const sea = new THREE.Mesh(new THREE.PlaneGeometry(4e5, 4e5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: COLORS.sea, depthTest: false, depthWrite: false }))
		sea.renderOrder = -1000
		sea.frustumCulled = false
		this.scene.add(sea)

		this.ground = new Ground(map, this.renderer)
		this.scene.add(this.ground.group)
		const buildings = new THREE.MeshLambertMaterial({ vertexColors: true })
		// The terminals, the Transportation Center, the concourse and the main control tower are built from their
		// pictures rather than raised from their outlines; the rest as before.
		const t1 = terminal1(map, buildings)
		const t2 = terminal2(map, buildings)
		const tc = trafficCenter(map, buildings)
		const concourseBuilt = concourse(map, buildings)
		const tower = controlTower(map, buildings)
		// The departure road at Terminal 1, up on its viaduct (its roads are left off the painted ground).
		const road = departureRoad(map, buildings)
		const own = (f: Feature) =>
			(!!t1 && isTerminal1(f)) || (!!t2 && isTerminal2(f)) || !!tc?.owns(f) || (!!concourseBuilt && (isConcourse(f) || isConcoursePart(f))) || (!!tower && isMainTowerPart(f))
		this.scene.add(buildingMeshes(map, buildings, own))
		for (const m of [t1, t2, tc?.mesh, concourseBuilt?.mesh, tower, road]) if (m) {
			this.modelled.push(m)
			this.scene.add(m.group)
		}
		if (concourseBuilt) this.lit.push(concourseBuilt.windows, concourseBuilt.pools)
		this.scene.add(this.veil, ...this.lit)
		this.cars = new Cars(map)
		this.scene.add(this.cars.group)
	}

	resize(w: number, h: number, dpr: number) {
		this.renderer.setPixelRatio(Math.min(2, dpr))
		this.renderer.setSize(w, h, false)
		this.ground.setDpr(dpr)
	}

	private craftFor(p: Plane): Craft {
		const geometry = airframe(p.model, p.livery)
		let c = this.craft.get(p.id)
		if (c && c.mesh.geometry !== geometry) {
			// A different type or livery once the flight was matched: rebuild.
			this.remove(p.id, c)
			c = undefined
		}
		if (!c) {
			const material = new THREE.MeshLambertMaterial({ vertexColors: true })
			const mesh = new THREE.Mesh(geometry, material)
			mesh.rotation.order = 'YZX'
			const shadowMaterial = new THREE.MeshBasicMaterial({
				color: 0x2e4252,
				transparent: true,
				depthWrite: false,
				// Each spot of ground is darkened once, however many parts overlap over it.
				stencilWrite: true,
				stencilRef: 1,
				stencilFunc: THREE.NotEqualStencilFunc,
				stencilZPass: THREE.ReplaceStencilOp,
			})
			const shadow = new THREE.Mesh(geometry, shadowMaterial)
			shadow.matrixAutoUpdate = false
			shadow.frustumCulled = false
			this.scene.add(mesh, shadow)
			c = { mesh, shadow, material, shadowMaterial, angle: p.angle, pitch: 0, bank: 0, seen: 0 }
			this.craft.set(p.id, c)
		}
		return c
	}

	private remove(id: string, c: Craft) {
		this.scene.remove(c.mesh, c.shadow)
		c.material.dispose()
		c.shadowMaterial.dispose()
		this.craft.delete(id)
	}

	/** Paints ground tiles still missing from the view (all of them when `all`); true when none are left. */
	prepare(cam: Camera, all = false) {
		this.ground.update(cam, all)
		return this.ground.complete
	}

	/** Darkens the view by `night` (0 by day, 1 at night) and lights the windows to match. */
	private setNight(night: number) {
		const dark = night > 0.01
		this.veil.visible = dark
		for (const m of this.lit) m.visible = dark
		if (!dark) return
		// Multiplied over the view: white does nothing, and night is a deep blue that keeps the colours under it.
		const tint = [52, 66, 120].map((c) => 1 - (1 - c / 255) * night)
		this.veil.material.uniforms.tint.value.setRGB(tint[0], tint[1], tint[2])
		setNightLight(Math.min(1, night * 1.3))
	}

	/** Draws a frame, as dark as `night` (0..1); returns where each aircraft landed on the screen. */
	render(cam: Camera, planes: Plane[], dt: number, night = 0): Placed[] {
		this.frame++
		this.setNight(night)
		const d = cam.distance()
		// Haze thickens with distance, so a tilted view fades towards the horizon like a model under glass.
		this.fog.near = d * 1.25
		this.fog.far = d * 4.5 + 3000
		this.cars.update(cam)
		for (const m of this.modelled) m.update(cam)

		const placed: Placed[] = []
		const ease = 1 - Math.exp(-dt / 900)
		for (const p of planes) {
			const c = this.craftFor(p)
			c.seen = this.frame
			const m = p.model
			const height = drawnHeight(p.alt)
			const [sx, sy, ppm] = cam.toScreen(p.x, p.y, height + heightsOf(m).centre)
			if (!ppm || !Number.isFinite(sx)) {
				c.mesh.visible = c.shadow.visible = false
				continue
			}
			const k = Math.max(1, SHOW.planeMinPx / (m.len * ppm))

			// Attitude: nose up as it climbs, wings down into a turn.
			let pitch = 0, bank = 0
			const live = p.live
			if (!p.ground && live?.gs && live.gs > 60) {
				pitch = Math.max(-0.12, Math.min(0.26, Math.atan2((live.rate ?? 0) * 0.00508, live.gs * 0.5144) + 0.04))
				let turn = p.angle - c.angle
				turn = Math.atan2(Math.sin(turn), Math.cos(turn)) / Math.max(1, dt) * 1000
				bank = Math.max(-0.45, Math.min(0.45, Math.atan((live.gs * 0.5144 * turn) / 9.81)))
			}
			c.angle = p.angle
			c.pitch += (pitch - c.pitch) * ease
			c.bank += (bank - c.bank) * ease

			const mesh = c.mesh
			mesh.visible = true
			mesh.position.set(p.x, height, p.y)
			mesh.rotation.set(c.bank, -p.angle, c.pitch)
			mesh.scale.setScalar(k)
			mesh.updateMatrix()
			mesh.updateMatrixWorld()
			c.material.transparent = p.alpha < 0.99
			c.material.opacity = p.alpha

			// The shadow fades as the aircraft climbs away from it.
			const fade = Math.max(0, 1 - height / 450)
			c.shadow.visible = fade > 0
			if (fade > 0) {
				c.shadow.matrix.multiplyMatrices(PROJECT, mesh.matrixWorld)
				c.shadowMaterial.opacity = 0.24 * fade * p.alpha
			}

			// Its outline's top on screen: over the nose, the tail and the wingtips.
			const h = heightsOf(m)
			const cos = Math.cos(p.angle), sin = Math.sin(p.angle)
			let top = sy
			for (const [lx, ly, lz] of [[m.len / 2, 0, h.top], [-m.len / 2, 0, h.top + m.len * 0.16], [0, m.span / 2, h.wing], [0, -m.span / 2, h.wing]]) {
				const [, y] = cam.toScreen(p.x + (lx * cos - ly * sin) * k, p.y + (lx * sin + ly * cos) * k, height + lz * k)
				if (Number.isFinite(y)) top = Math.min(top, y)
			}
			placed.push({ plane: p, x: sx, y: sy, r: (Math.max(m.len, m.span) / 2) * k * ppm, top, height, k, label: null })
		}
		for (const [id, c] of this.craft) if (c.seen !== this.frame) this.remove(id, c)

		this.renderer.render(this.scene, cam.three)
		return placed
	}
}
