// Windows lit from within at night, as in references/icn_concourse_night.png: drawn into the 3D view after the night's
// blue has been multiplied over it (world.ts), added to what is there, so that whatever stands in front of a window
// (an aircraft, a boarding bridge) hides its light as it would. Their faces lie on the walls and roofs they light,
// pulled a hair towards the eye. What shows through each kind of window is painted once into one texture, each kind a
// strip of it, a stretch of wall `METRES` long that repeats along the building. The apron's floodlights lay pools of
// sodium-yellow light on the ground the same way.
import * as THREE from 'three'
import { HEAD, onMap, planBridge, POST, SKIRT } from './bridge-plan.ts'

/** How much wall the texture spans across, and how finely it is painted. */
export const METRES = 48
const PX = 1024 / METRES

/**
 * The kinds of window, each the height of what it covers: the ground floor (concrete floodlit from the apron, with a
 * few lit doors), the gate lounges' glass, the floodlit slab edge over it, the glass band under the eaves, the hall's
 * great glass front, and skylights (painted across their width).
 */
export type Kind = 'ground' | 'lounge' | 'slab' | 'clerestory' | 'front' | 'skylight'
export const HEIGHT: Record<Kind, number> = { ground: 4.2, lounge: 5.4, slab: 1.2, clerestory: 4.2, front: 11.2, skylight: 2.4 }
const ORDER: Kind[] = ['ground', 'lounge', 'slab', 'clerestory', 'front', 'skylight']
const SIZE = 1024
const GAP = 8

/** Each kind's strip of the texture, as [v at its foot, v at its top]. */
const STRIP = (() => {
	const out = {} as Record<Kind, { y: number; h: number; v0: number; v1: number }>
	let y = GAP
	for (const k of ORDER) {
		const h = Math.ceil(HEIGHT[k] * PX)
		// The canvas is turned over as it is uploaded: its top row is v = 1.
		out[k] = { y, h, v0: 1 - (y + h - 0.5) / SIZE, v1: 1 - (y + 0.5) / SIZE }
		y += h + GAP
	}
	return out
})()

/** The same each time: a little pseudo-random sequence. */
function random(seed: number) {
	let a = seed >>> 0
	return () => {
		a = (a + 0x6d2b79f5) >>> 0
		let t = a
		t = Math.imul(t ^ (t >>> 15), t | 1)
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}

const rgb = (c: number[], k = 1) => `rgb(${c.map((v) => Math.round(Math.min(255, v * k))).join(' ')})`

/** Paints every kind into its strip, in metres (x along the wall, y down from the strip's top). */
function paint(): HTMLCanvasElement {
	const canvas = document.createElement('canvas')
	canvas.width = canvas.height = SIZE
	const g = canvas.getContext('2d')!
	g.fillStyle = '#000'
	g.fillRect(0, 0, SIZE, SIZE)
	const rnd = random(20261210)
	const strip = (k: Kind, draw: (h: number) => void) => {
		g.save()
		g.beginPath()
		g.rect(0, STRIP[k].y, SIZE, STRIP[k].h)
		g.clip()
		g.setTransform(PX, 0, 0, PX, 0, STRIP[k].y)
		draw(HEIGHT[k])
		g.restore()
	}
	const fill = (c: string, x: number, y: number, w: number, h: number) => {
		g.fillStyle = c
		g.fillRect(x, y, w, h)
	}

	// Concrete washed by the apron's sodium floodlights, with a lit door or window here and there.
	strip('ground', (h) => {
		fill(rgb([34, 25, 15]), 0, 0, METRES, h)
		for (let x = 3; x < METRES - 4; x += 14 + rnd() * 12) {
			const w = 1.4 + rnd() * 1.6
			fill(rgb(rnd() < 0.6 ? [150, 110, 62] : [100, 120, 128], 0.6 + rnd() * 0.3), x, h - 2.5, w, 2.3)
		}
	})

	// The gate lounges through their tinted glass: bays between concrete columns, each lit a little differently, the
	// ceiling's lights brightest, and a strip of dimmer glass over the ceiling.
	strip('lounge', (h) => {
		const BAY = 9.6, COLUMN = 0.8, PANES = 5, MULLION = 0.12, TRANSOM = 1.2
		for (let x0 = 0; x0 < METRES - 0.01; x0 += BAY) {
			fill(rgb([48, 36, 23]), x0, 0, COLUMN, h)
			const dim = rnd() < 0.15 ? 0.45 : 0.75 + rnd() * 0.4
			const warm = rnd() < 0.12
			const base = warm ? [150, 150, 118] : [78, 152, 146]
			const w = (BAY - COLUMN) / PANES
			for (let i = 0; i < PANES; i++) {
				const x = x0 + COLUMN + i * w + MULLION / 2
				fill(rgb([38, 70, 74], dim), x, 0.1, w - MULLION, TRANSOM - 0.1)
				const grad = g.createLinearGradient(0, TRANSOM, 0, h - 0.3)
				const k = dim * (0.9 + rnd() * 0.2)
				grad.addColorStop(0, rgb(base.map((c) => c * 1.35), k))
				grad.addColorStop(0.35, rgb(base, k))
				grad.addColorStop(1, rgb(base.map((c) => c * 0.7), k))
				g.fillStyle = grad
				g.fillRect(x, TRANSOM + MULLION / 2, w - MULLION, h - 0.3 - TRANSOM - MULLION / 2)
			}
		}
	})

	// The edge of the floor slab over the lounges, floodlit.
	strip('slab', (h) => {
		for (let x = 0; x < METRES; x += 4) fill(rgb([64, 47, 28], 0.85 + rnd() * 0.3), x, 0, 4, h)
	})

	// The glass band under the eaves, bright with the lit ceiling behind it, between the roof's fins.
	strip('clerestory', (h) => {
		const FIN = 24, FIN_W = 1.2, PANE = 1.6, ROW = 1.4, MULLION = 0.1
		for (let x0 = 0; x0 < METRES - 0.01; x0 += FIN) {
			fill(rgb([52, 39, 25]), x0, 0, FIN_W, h)
			for (let x = x0 + FIN_W; x < x0 + FIN - 0.01; x += PANE) {
				for (let y = 0; y < h - 0.01; y += ROW) {
					const k = (0.8 + rnd() * 0.25) * (1.15 - (0.3 * y) / h)
					fill(rgb([128, 184, 204], k), x + MULLION / 2, y + MULLION / 2, Math.min(PANE, x0 + FIN - x) - MULLION, Math.min(ROW, h - y) - MULLION)
				}
			}
		}
	})

	// The hall's great front: a grid of panes, the whole height of the hall lit behind it.
	strip('front', (h) => {
		const PANE = 2, ROW = 1.6, MULLION = 0.14
		for (let x = 0; x < METRES - 0.01; x += PANE) {
			for (let y = 0; y < h - 0.01; y += ROW) {
				const k = (0.82 + rnd() * 0.22) * (rnd() < 0.05 ? 0.6 : 1) * (0.9 + (0.2 * y) / h)
				fill(rgb([136, 192, 214], k), x + MULLION / 2, y + MULLION / 2, PANE - MULLION, Math.min(ROW, h - y) - MULLION)
			}
		}
	})

	// Skylights, from above: the lit halls under them, softly.
	strip('skylight', (h) => {
		const PANE = 1.5, MULLION = 0.1
		for (let x = 0; x < METRES - 0.01; x += PANE) fill(rgb([66, 100, 110], 0.85 + rnd() * 0.3), x + MULLION / 2, 0.15, PANE - MULLION, h - 0.3)
	})
	return canvas
}

let shared: THREE.MeshBasicMaterial | null = null

/** One material for all lit windows: their light added to the view, as bright as the night is dark. */
export function windowMaterial(): THREE.MeshBasicMaterial {
	if (shared) return shared
	const map = new THREE.CanvasTexture(paint())
	map.wrapS = THREE.RepeatWrapping
	map.anisotropy = 8
	shared = new THREE.MeshBasicMaterial({
		map,
		vertexColors: true,
		transparent: true,
		opacity: 0,
		blending: THREE.AdditiveBlending,
		depthWrite: false,
		fog: false,
		// On the very faces they light, a hair nearer the eye.
		polygonOffset: true,
		polygonOffsetFactor: -1,
		polygonOffsetUnits: -2,
	})
	return shared
}

/**
 * A floodlight's pool on the ground, in two passes. Light can only be added to what is there, and adding yellow to
 * ground the night has made blue gives grey-beige, not the sodium yellow of the photograph; so first the pool takes
 * the blue out of the ground under it, multiplying it by `keep`, and then adds `light`. Both are even round the
 * middle and fall away smoothly to nothing at the edge, so that the pools of masts side by side run together.
 */
const POOL_KEEP = [1, 0.9, 0.55]
const POOL_LIGHT = new THREE.Color(0.3, 0.2, 0.028)
let pools: { keep: THREE.MeshBasicMaterial; light: THREE.MeshBasicMaterial } | null = null

function poolTexture(colour: (k: number) => number[]): THREE.CanvasTexture {
	const size = 128
	const canvas = document.createElement('canvas')
	canvas.width = canvas.height = size
	const g = canvas.getContext('2d')!
	const image = g.createImageData(size, size)
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const r = Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5) * 2
			const e = Math.max(0, Math.min(1, (r - 0.3) / 0.7))
			const c = colour(1 - e * e * (3 - 2 * e))
			const i = (y * size + x) * 4
			for (let j = 0; j < 3; j++) image.data[i + j] = Math.round(255 * c[j])
			image.data[i + 3] = 255
		}
	}
	g.putImageData(image, 0, 0)
	return new THREE.CanvasTexture(canvas)
}

function poolMaterials() {
	if (pools) return pools
	const common = { transparent: true, opacity: 0, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }
	pools = {
		// What is there times (1 − s + s·keep), s being the night's strength: drawn as keep·s (premultiplied) times
		// what is there, plus what is there times (1 − s).
		keep: new THREE.MeshBasicMaterial({
			...common,
			map: poolTexture((k) => POOL_KEEP.map((c) => 1 - k * (1 - c))),
			premultipliedAlpha: true,
			blending: THREE.CustomBlending,
			blendEquation: THREE.AddEquation,
			blendSrc: THREE.DstColorFactor,
			blendDst: THREE.OneMinusSrcAlphaFactor,
		}),
		light: new THREE.MeshBasicMaterial({ ...common, map: poolTexture((k) => [k, k, k]), color: POOL_LIGHT, blending: THREE.AdditiveBlending }),
	}
	return pools
}

/** How strongly everything here shines: 0 by day, 1 at night. */
export function setNightLight(strength: number) {
	windowMaterial().opacity = strength
	const { keep, light } = poolMaterials()
	keep.opacity = light.opacity = strength
}

type V3 = [number, number, number]

/** Pools of floodlight on the ground, each an ellipse filling its quad. */
export class PoolBuilder {
	private pos: number[] = []
	private uv: number[] = []

	/** A pool centred at (x, z) on the map, `a` metres either way along `u` (a unit vector) and `b` across it. */
	add(x: number, z: number, u: [number, number], a: number, b: number) {
		const v = [-u[1], u[0]]
		const at = (i: number, j: number): V3 => [x + u[0] * a * i + v[0] * b * j, 0.15, z + u[1] * a * i + v[1] * b * j]
		const c: [V3, number, number][] = [[at(-1, -1), 0, 0], [at(1, -1), 1, 0], [at(1, 1), 1, 1], [at(-1, 1), 0, 1]]
		for (const tri of [[0, 1, 2], [0, 2, 3]]) {
			let [p, q, r] = tri.map((i) => c[i])
			// Facing up.
			if ((q[0][2] - p[0][2]) * (r[0][0] - p[0][0]) - (q[0][0] - p[0][0]) * (r[0][2] - p[0][2]) < 0) [q, r] = [r, q]
			for (const [w, s, t] of [p, q, r]) {
				this.pos.push(w[0], w[1], w[2])
				this.uv.push(s, t)
			}
		}
	}

	mesh(): THREE.Group {
		const g = new THREE.BufferGeometry()
		g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
		g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
		g.computeBoundingSphere()
		const { keep, light } = poolMaterials()
		const group = new THREE.Group()
		// After the night has darkened the view: first the blue taken out, then the yellow added.
		for (const [material, order] of [[keep, 1], [light, 2]] as const) {
			const m = new THREE.Mesh(g, material)
			m.renderOrder = NIGHT_ORDER + order
			m.matrixAutoUpdate = false
			group.add(m)
		}
		group.visible = false
		return group
	}
}

/** Lit windows as quads on walls and roofs, each covering one kind's strip, from `u0` to `u1` metres along it. */
export class WindowBuilder {
	private pos: number[] = []
	private uv: number[] = []
	private col: number[] = []

	/**
	 * A quad facing `n` (its corners in order round it, the first two at its foot), the strip `kind` stretched over
	 * it from its foot to its top, dimmed or tinted by `color`.
	 */
	quad(a: V3, b: V3, c: V3, d: V3, n: V3, kind: Kind, u0: number, u1: number, color: V3 = [1, 1, 1]) {
		this.patch([[a, u0, 0], [b, u1, 0], [c, u1, 1], [d, u0, 1]], n, kind, color)
	}

	/**
	 * A triangle or quad facing `n` (its corners in order round it), each corner placed on the strip `kind` by how
	 * far along it, metres, and how far up it, from 0 at its foot to 1 at its top: for a face that covers only part
	 * of a strip's height, or one whose top is not level.
	 */
	patch(corners: [V3, number, number][], n: V3, kind: Kind, color: V3 = [1, 1, 1]) {
		const { v0, v1 } = STRIP[kind]
		const placed = corners.map(([p, u, v]): [V3, number, number] => [p, u / METRES, v0 + (v1 - v0) * Math.max(0, Math.min(1, v))])
		for (const tri of placed.length === 3 ? [[0, 1, 2]] : [[0, 1, 2], [0, 2, 3]]) {
			let [p, q, r] = tri.map((i) => placed[i])
			const ux = q[0][0] - p[0][0], uy = q[0][1] - p[0][1], uz = q[0][2] - p[0][2]
			const vx = r[0][0] - p[0][0], vy = r[0][1] - p[0][1], vz = r[0][2] - p[0][2]
			if ((uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0) [q, r] = [r, q]
			for (const [v, s, t] of [p, q, r]) {
				this.pos.push(v[0], v[1], v[2])
				this.uv.push(s, t)
				this.col.push(color[0], color[1], color[2])
			}
		}
	}

	/**
	 * A boarding bridge's windows, a little dimmer: down both sides of each section of its tunnel and round its
	 * rotunda, over their glass (bridge-plan.ts), along its line `g` ([x, y, …] on the map, root first).
	 */
	bridge(g: number[]) {
		const p = planBridge(g)
		if (!p) return
		const color: V3 = [0.7, 0.8, 0.75]
		const at = (s: number, l: number, z: number): V3 => {
			const [x, y] = onMap(p, s, l)
			return [x, z, y]
		}
		const out = (s: number, l: number): V3 => [p.u[0] * s + p.left[0] * l, 0, p.u[1] * s + p.left[1] * l]
		for (const t of p.tunnels) {
			const z0 = t.z0 + SKIRT, z1 = t.z1 - HEAD, s0 = t.s0 + POST, s1 = t.s1 - POST
			for (const f of [1, -1]) {
				const l = (t.hw + 0.02) * f
				this.quad(at(s0, l, z0), at(s1, l, z0), at(s1, l, z1), at(s0, l, z1), out(0, f), 'clerestory', s0, s1, color)
			}
		}
		const r = p.rotunda
		if (!r) return
		const z0 = r.z0 + SKIRT + 0.05, z1 = r.z1 - HEAD - 0.05, R = r.r + 0.02
		for (let k = 0; k < 8; k++) {
			const a = ((k + 0.5) / 8) * Math.PI * 2, b = ((k + 1.5) / 8) * Math.PI * 2, m = ((k + 1) / 8) * Math.PI * 2
			const pa = [r.s + Math.cos(a) * R, Math.sin(a) * R], pb = [r.s + Math.cos(b) * R, Math.sin(b) * R]
			const u0 = k * R * 0.77
			this.quad(at(pa[0], pa[1], z0), at(pb[0], pb[1], z0), at(pb[0], pb[1], z1), at(pa[0], pa[1], z1), out(Math.cos(m), Math.sin(m)), 'clerestory', u0, u0 + R * 0.77, color)
		}
	}

	get empty() {
		return this.pos.length === 0
	}

	mesh(): THREE.Mesh {
		const g = new THREE.BufferGeometry()
		g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
		g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
		g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
		g.computeBoundingSphere()
		const m = new THREE.Mesh(g, windowMaterial())
		// After the night has darkened the view and the floodlights have lit the ground.
		m.renderOrder = NIGHT_ORDER + 3
		m.matrixAutoUpdate = false
		m.visible = false
		return m
	}
}

/** When the night's blue is drawn over the view: after everything else in it. */
export const NIGHT_ORDER = 1e6

/** The night's blue, multiplied over the whole view as the last thing drawn before the lit windows. */
export function nightVeil(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
	const veil = new THREE.Mesh(
		new THREE.PlaneGeometry(2, 2),
		new THREE.ShaderMaterial({
			uniforms: { tint: { value: new THREE.Color(1, 1, 1) } },
			vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
			fragmentShader: 'uniform vec3 tint; void main() { gl_FragColor = vec4(tint, 1.0); }',
			// What is there times the tint: white leaves it, blue darkens it and keeps its colours.
			blending: THREE.CustomBlending,
			blendEquation: THREE.AddEquation,
			blendSrc: THREE.DstColorFactor,
			blendDst: THREE.ZeroFactor,
			transparent: true,
			depthTest: false,
			depthWrite: false,
		}),
	)
	veil.renderOrder = NIGHT_ORDER
	veil.frustumCulled = false
	veil.visible = false
	return veil
}
