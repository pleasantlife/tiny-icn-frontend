// What is drawn flat over the 3D view: the lights that shine through the night, the selected aircraft's ring, the
// labels, and the stand numbers. It also answers which aircraft is under the pointer.
import type { Plane } from './aircraft.ts'
import type { Camera } from './camera.ts'
import { SHOW } from './config.ts'
import { MAST, MAST_HEIGHT } from './concourse-plan.ts'
import { TowerLights } from './control-tower.ts'
import type { Feature, MapData } from './map-data.ts'
import { navLights } from './plane-art.ts'
import type { Placed } from './world.ts'

/** Where a light is on the map, what kind, and how high (on the ground if not given). */
type Light = [number, number, string, number?]

/** Runway edge, threshold and end lights, taxiway centreline lights, and the lamps atop the apron's masts. */
function airfieldLights(map: MapData): Light[] {
	const out: Light[] = []
	const along = (g: number[], step: number, fn: (x: number, y: number, ux: number, uy: number) => void) => {
		let carry = 0
		for (let i = 0; i < g.length - 2; i += 2) {
			const dx = g[i + 2] - g[i], dy = g[i + 3] - g[i + 1]
			const len = Math.hypot(dx, dy)
			if (!len) continue
			let d = carry
			while (d < len) {
				fn(g[i] + (dx * d) / len, g[i + 1] + (dy * d) / len, dx / len, dy / len)
				d += step
			}
			carry = d - len
		}
	}
	for (const f of map.features as Feature[]) {
		if (f.k === 'runway' && (f.len ?? 0) > 1000) {
			const w = (f.w ?? 45) / 2 + 1
			along(f.g, 60, (x, y, ux, uy) => {
				out.push([x - uy * w, y + ux * w, 'edge'], [x + uy * w, y - ux * w, 'edge'])
			})
			const g = f.g as number[]
			for (const [x, y, sx, sy] of [[g[0], g[1], g[2] - g[0], g[3] - g[1]], [g[g.length - 2], g[g.length - 1], g[g.length - 4] - g[g.length - 2], g[g.length - 3] - g[g.length - 1]]]) {
				const l = Math.hypot(sx, sy)
				const ux = sx / l, uy = sy / l
				for (let k = -w; k <= w; k += 4) out.push([x - uy * k, y + ux * k, 'threshold'])
			}
		} else if (f.k === 'taxiway') {
			along(f.g, 30, (x, y) => out.push([x, y, 'taxi']))
		} else if (f.k === 'building' && f.kind === MAST) {
			const g = (f.g as number[][])[0]
			out.push([(g[0] + g[4]) / 2, (g[1] + g[5]) / 2, 'mast', MAST_HEIGHT])
		}
	}
	return out
}

function sprite(color: string, size = 32) {
	const c = document.createElement('canvas')
	c.width = c.height = size
	const ctx = c.getContext('2d')!
	const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
	g.addColorStop(0, 'rgb(255 255 250)')
	g.addColorStop(0.12, color)
	g.addColorStop(0.35, color.replace(')', ' / 0.35)'))
	g.addColorStop(1, color.replace(')', ' / 0)'))
	ctx.fillStyle = g
	ctx.fillRect(0, 0, size, size)
	return c
}

export class Overlay {
	private glow: CanvasRenderingContext2D
	private labels: CanvasRenderingContext2D
	/** The main control tower's lights, if the map has it. */
	private tower: TowerLights | null
	private placed: Placed[] = []
	private lights: Light[]
	private sprites: Record<string, HTMLCanvasElement>
	private dpr = 1
	private glowClear = true
	private map: MapData

	constructor(map: MapData, glow: HTMLCanvasElement, labels: HTMLCanvasElement) {
		this.map = map
		this.glow = glow.getContext('2d')!
		this.labels = labels.getContext('2d')!
		this.tower = TowerLights.for(map)
		this.lights = airfieldLights(map)
		this.sprites = {
			edge: sprite('rgb(255 240 200)', 48),
			threshold: sprite('rgb(80 240 120)'),
			taxi: sprite('rgb(60 220 120)'),
			red: sprite('rgb(255 50 40)'),
			green: sprite('rgb(60 255 120)'),
			white: sprite('rgb(240 246 255)'),
			beacon: sprite('rgb(255 40 30)'),
			landing: sprite('rgb(255 250 235)', 64),
			mast: sprite('rgb(255 196 110)', 48),
		}
	}

	resize(w: number, h: number, dpr: number) {
		this.dpr = dpr
		for (const ctx of [this.glow, this.labels]) {
			ctx.canvas.width = Math.round(w * dpr)
			ctx.canvas.height = Math.round(h * dpr)
		}
		this.glowClear = false
	}

	draw(cam: Camera, placed: Placed[], selected: Plane | null, night: number, nowMs: number) {
		this.placed = placed
		this.drawNight(cam, night, nowMs)
		this.drawLabels(cam, selected)
	}

	private drawNight(cam: Camera, night: number, nowMs: number) {
		// The night's blue is over the 3D view already (world.ts); these lights shine through it.
		const gc = this.glow
		if (night <= 0.01) {
			if (!this.glowClear) {
				gc.setTransform(1, 0, 0, 1, 0, 0)
				gc.clearRect(0, 0, gc.canvas.width, gc.canvas.height)
				this.glowClear = true
			}
			return
		}
		this.glowClear = false
		const dpr = this.dpr
		gc.setTransform(1, 0, 0, 1, 0, 0)
		gc.clearRect(0, 0, gc.canvas.width, gc.canvas.height)
		gc.setTransform(dpr, 0, 0, dpr, 0, 0)
		gc.globalCompositeOperation = 'lighter'
		const strength = Math.min(1, night * 1.3)
		gc.globalAlpha = strength

		for (const [x, y, kind, h] of this.lights) {
			const [sx, sy, ppm] = cam.toScreen(x, y, h)
			if (!ppm || sx < -20 || sy < -20 || sx > cam.w + 20 || sy > cam.h + 20) continue
			const size = Math.max(2.5, Math.min(14, ppm * 9))
			const s = kind === 'taxi' ? size * 0.7 : kind === 'mast' ? Math.max(5, Math.min(20, ppm * 12)) : size * 1.25
			gc.drawImage(this.sprites[kind], sx - s / 2, sy - s / 2, s, s)
		}
		this.tower?.draw(gc, cam, strength)
		gc.globalAlpha = strength

		// Aircraft lights: wingtips, tail, the red beacon's blink, strobes in the air, and landing lights low down.
		const t = nowMs / 1000
		for (const { plane: p, height, k } of this.placed) {
			const cos = Math.cos(p.angle), sin = Math.sin(p.angle)
			const at = (lx: number, ly: number, lz: number) => cam.toScreen(p.x + (lx * cos - ly * sin) * k, p.y + (lx * sin + ly * cos) * k, height + lz * k)
			const phase = (p.id.charCodeAt(p.id.length - 1) % 10) / 10
			gc.globalAlpha = strength * p.alpha
			for (const [lx, ly, lz, kind] of navLights(p.model)) {
				if (kind === 'beacon' && (t + phase) % 1.1 > 0.12) continue
				const [sx, sy, ppm] = at(lx, ly, lz)
				if (!ppm) continue
				const s = Math.max(5, Math.min(kind === 'beacon' ? 16 : 11, ppm * k * 4))
				gc.drawImage(this.sprites[kind], sx - s / 2, sy - s / 2, s, s)
				if (kind !== 'white' && kind !== 'beacon' && !p.ground && (t + phase) % 1.3 < 0.06) gc.drawImage(this.sprites.white, sx - s, sy - s, s * 2, s * 2)
			}
			if (!p.ground && p.alt < 4000 && !p.scheduled) {
				const [sx, sy, ppm] = at(p.model.len * 0.5, 0, p.model.fus * 0.5)
				if (!ppm) continue
				const s = Math.max(24, Math.min(60, ppm * k * 30))
				gc.drawImage(this.sprites.landing, sx - s / 2, sy - s / 2, s, s)
			}
		}
		gc.globalAlpha = 1
		gc.globalCompositeOperation = 'source-over'
	}

	private drawLabels(cam: Camera, selected: Plane | null) {
		const lc = this.labels
		const dpr = this.dpr
		lc.setTransform(1, 0, 0, 1, 0, 0)
		lc.clearRect(0, 0, lc.canvas.width, lc.canvas.height)
		lc.setTransform(dpr, 0, 0, dpr, 0, 0)

		const sel = this.placed.find((p) => p.plane === selected)
		if (sel) {
			lc.save()
			lc.globalAlpha = sel.plane.alpha
			lc.strokeStyle = 'rgb(255 255 255 / 0.95)'
			lc.lineWidth = 2
			lc.shadowColor = 'rgb(29 39 51 / 0.4)'
			lc.shadowBlur = 6
			const r = sel.r * 0.62 + 6
			lc.beginPath()
			lc.ellipse(sel.x, sel.y, r, r * 0.8, 0, 0, Math.PI * 2)
			lc.stroke()
			lc.restore()
		}

		lc.font = '650 11px "Pretendard Variable", Pretendard, system-ui, sans-serif'
		lc.textAlign = 'center'
		lc.textBaseline = 'bottom'
		lc.lineJoin = 'round'

		// Who gets a label when they would overlap: the selected aircraft, then flying, then taxiing, then parked.
		// Ground traffic is labelled only once it is near enough to make out.
		const rank = (p: Plane) => (p === selected ? 0 : !p.ground ? 1 : p.live && (p.live.gs ?? 0) > 3 ? 2 : 3)
		const minPx = [0, 0, SHOW.taxiingLabelPx, SHOW.parkedLabelPx] // its reach on screen, px, at its true size
		const taken: [number, number, number, number][] = []
		const order = this.placed.slice().sort((a, b) => rank(a.plane) - rank(b.plane) || a.y - b.y)
		for (const pl of order) {
			const p = pl.plane
			const r = rank(p)
			if (pl.r / pl.k < minPx[r] || p.alpha < 0.3) continue
			if (pl.x < -40 || pl.x > cam.w + 40 || pl.y < -40 || pl.y > cam.h + 40) continue
			const text = p.label
			const w = lc.measureText(text).width + 4
			const lx = pl.x
			const ly = pl.top - 3
			const box: [number, number, number, number] = [lx - w / 2, ly - 13, lx + w / 2, ly]
			if (r > 0 && taken.some((b) => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1])) continue
			taken.push(box)
			pl.label = box
			lc.globalAlpha = p.alpha * (p.scheduled ? 0.92 : 1)
			lc.strokeStyle = 'rgb(29 39 51 / 0.82)'
			lc.lineWidth = 3
			lc.strokeText(text, lx, ly)
			lc.fillStyle = p.scheduled ? '#eef1f3' : '#fff'
			lc.fillText(text, lx, ly)
		}
		lc.globalAlpha = 1

		// Stand numbers, close in: just past each stop line, ahead of where the nose wheel stops.
		lc.font = '600 10px "Pretendard Variable", Pretendard, system-ui, sans-serif'
		lc.textBaseline = 'middle'
		lc.fillStyle = 'rgb(140 100 20 / 0.85)'
		for (const s of this.map.stands.values()) {
			const [x, y] = s.g
			const a = s.a ?? 0
			const [sx, sy, ppm] = cam.toScreen(x + Math.cos(a) * 6, y + Math.sin(a) * 6)
			if (ppm < SHOW.standNumbers || sx < -10 || sy < -10 || sx > cam.w + 10 || sy > cam.h + 10) continue
			lc.fillText(s.ref!, sx, sy)
		}
	}

	/** The aircraft under a screen point: its body or its label. */
	hit(sx: number, sy: number): Plane | null {
		let best: Plane | null = null
		let bestD = Infinity
		for (const p of this.placed) {
			const d = Math.hypot(p.x - sx, p.y - sy)
			const reach = Math.max(14, p.r * 0.7)
			const onLabel = p.label && sx >= p.label[0] && sx <= p.label[2] && sy >= p.label[1] && sy <= p.label[3]
			if ((d < reach || onLabel) && d < bestD) {
				best = p.plane
				bestD = onLabel ? 0 : d
			}
		}
		return best
	}
}
