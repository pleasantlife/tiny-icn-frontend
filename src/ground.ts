// The ground under the bird's-eye camera: the painted map (paint.ts) in square tiles laid flat, finer near the
// eye and coarser towards the horizon. A tile is painted once, sent to the GPU, and kept until it has gone unused
// for a while. Tiles still to paint are done a few per frame, nearest the middle of the view first, with a coarser
// (or the four finer) cached tiles standing in meanwhile.
import * as THREE from 'three'
import type { Camera } from './camera.ts'
import { TILES } from './config.ts'
import type { MapData } from './map-data.ts'
import { paintTile } from './paint.ts'

const TILE = 256 // texels per side at one texel per CSS pixel
const MIN_LEVEL = -6
const MAX_LEVEL = 3
/** Draw a tile a little smaller than its texels would ask: sharper than a level coarser, half as many tiles. */
const BIAS = 0.35

interface Tile {
	key: string
	level: number
	mesh: THREE.Mesh
	texture: THREE.Texture
	used: number
}

export class Ground {
	readonly group = new THREE.Group()
	/** Whether the last update showed every tile at its proper level. */
	complete = false

	private map: MapData
	private renderer: THREE.WebGLRenderer
	private tiles = new Map<string, Tile>()
	private canvas = document.createElement('canvas')
	private ctx: CanvasRenderingContext2D
	private scratch: CanvasRenderingContext2D
	private quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0, 0.5)
	private box = new THREE.Box3()
	private frame = 0
	private dpr = 0
	private anisotropy: number

	constructor(map: MapData, renderer: THREE.WebGLRenderer) {
		this.map = map
		this.renderer = renderer
		this.anisotropy = renderer.capabilities.getMaxAnisotropy()
		this.ctx = this.canvas.getContext('2d', { alpha: false, willReadFrequently: false })!
		this.scratch = document.createElement('canvas').getContext('2d')!
		this.setDpr(window.devicePixelRatio || 1)
	}

	setDpr(dpr: number) {
		dpr = Math.min(TILES.maxDensity, dpr)
		if (dpr === this.dpr) return
		this.dpr = dpr
		this.canvas.width = this.canvas.height = Math.round(TILE * dpr)
		this.scratch.canvas.width = this.scratch.canvas.height = this.canvas.width
		this.clear()
	}

	/** Forgets every tile, to repaint the map after what it shows has changed (the car parks). */
	clear() {
		for (const t of this.tiles.values()) this.drop(t)
		this.tiles.clear()
		this.complete = false
	}

	private drop(t: Tile) {
		this.group.remove(t.mesh)
		t.texture.dispose()
		;(t.mesh.material as THREE.Material).dispose()
	}

	private paint(level: number, i: number, j: number, key: string): Tile {
		const scale = 2 ** level
		const size = TILE / scale
		const x0 = i * size, y0 = j * size
		this.ctx.setTransform(1, 0, 0, 1, 0, 0)
		paintTile({ ctx: this.ctx, scratch: this.scratch, features: this.map.query(x0, y0, x0 + size, y0 + size), scale, dpr: this.dpr, x0, y0, size })
		// One canvas paints every tile: send this one to the GPU now, before the next is painted over it.
		const texture = new THREE.CanvasTexture(this.canvas)
		texture.anisotropy = this.anisotropy
		texture.generateMipmaps = true
		texture.minFilter = THREE.LinearMipmapLinearFilter
		this.renderer.initTexture(texture)
		const mesh = new THREE.Mesh(this.quad, new THREE.MeshBasicMaterial({ map: texture, depthTest: false, depthWrite: false }))
		mesh.position.set(x0, 0, y0)
		mesh.scale.set(size, 1, size)
		mesh.renderOrder = -100 + level // coarse first, finer over it
		mesh.updateMatrix()
		mesh.matrixAutoUpdate = false
		mesh.frustumCulled = false
		this.group.add(mesh)
		const tile = { key, level, mesh, texture, used: this.frame }
		this.tiles.set(key, tile)
		return tile
	}

	/** Chooses the tiles for the view, paints what is missing for up to the frame's budget (or all of it). */
	update(cam: Camera, all = false) {
		this.frame++
		const eye = cam.three.position
		const [bx0, by0, bx1, by1] = this.map.bounds
		const leaves: [number, number, number, number][] = [] // level, i, j, distance to the eye
		const visit = (level: number, i: number, j: number) => {
			const size = TILE / 2 ** level
			const x0 = i * size, y0 = j * size, x1 = x0 + size, y1 = y0 + size
			if (x1 < bx0 - 1000 || x0 > bx1 + 1000 || y1 < by0 - 1000 || y0 > by1 + 1000) return
			this.box.min.set(x0, -1, y0)
			this.box.max.set(x1, 1, y1)
			if (!cam.frustum.intersectsBox(this.box)) return
			const dx = Math.max(x0 - eye.x, 0, eye.x - x1)
			const dz = Math.max(y0 - eye.z, 0, eye.z - y1)
			const d = Math.hypot(dx, dz, eye.y)
			const want = Math.ceil(Math.log2(cam.focal / d) - BIAS)
			if (level < MAX_LEVEL && level < want) {
				for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) visit(level + 1, i * 2 + a, j * 2 + b)
			} else leaves.push([level, i, j, d])
		}
		const root = TILE / 2 ** MIN_LEVEL
		for (let j = Math.floor((by0 - 1000) / root); j <= Math.floor((by1 + 1000) / root); j++)
			for (let i = Math.floor((bx0 - 1000) / root); i <= Math.floor((bx1 + 1000) / root); i++) visit(MIN_LEVEL, i, j)

		const shown = new Set<Tile>()
		const show = (t: Tile) => {
			t.used = this.frame
			shown.add(t)
		}
		const missing: [number, number, number, string, number][] = []
		for (const [level, i, j, d] of leaves) {
			const key = `${level}/${i}/${j}`
			const t = this.tiles.get(key)
			if (t) {
				show(t)
				continue
			}
			// The nearest cached ancestor stands in; failing that, the four children if all are cached.
			let stand = false
			for (let up = 1; up <= 6 && !stand; up++) {
				const f = 2 ** up
				const a = this.tiles.get(`${level - up}/${Math.floor(i / f)}/${Math.floor(j / f)}`)
				if (a) {
					show(a)
					stand = true
				}
			}
			if (!stand && level < MAX_LEVEL) {
				const kids = [0, 1, 2, 3].map((n) => this.tiles.get(`${level + 1}/${i * 2 + (n & 1)}/${j * 2 + (n >> 1)}`))
				if (kids.every(Boolean)) {
					for (const k of kids) show(k!)
					stand = true
				}
			}
			// Tiles with nothing standing in for them first, then the nearest.
			missing.push([level, i, j, key, d * (stand ? 4 : 1)])
		}

		missing.sort((a, b) => a[4] - b[4])
		const start = performance.now()
		let painted = 0
		for (const [level, i, j, key] of missing) {
			if (!all && painted > 0 && performance.now() - start > TILES.budgetMs) break
			show(this.paint(level, i, j, key))
			painted++
		}
		this.complete = painted === missing.length

		for (const t of this.tiles.values()) t.mesh.visible = shown.has(t)
		if (this.tiles.size > TILES.max) {
			const old = [...this.tiles.values()].filter((t) => !shown.has(t)).sort((a, b) => a.used - b.used)
			for (const t of old.slice(0, this.tiles.size - TILES.max)) {
				this.drop(t)
				this.tiles.delete(t.key)
			}
		}
	}
}
