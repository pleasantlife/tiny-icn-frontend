// The bird's-eye camera: it looks at a point (x, y in map metres, `z` metres up: on the ground, or an aircraft it
// follows) from above and to the south, tilted `pitch` from straight down and turned `bearing` about the vertical,
// at a scale `s` in CSS pixels per metre at that point. Drag moves the ground under the pointer; wheel and pinch zoom about the pointer; a right
// drag, a ctrl/⌘ drag or two fingers turn and tilt it.
//
// The 3D world is three.js's: X is the map's x, Z its y (down the screen when unturned), and Y is up.
import * as THREE from 'three'
import { VIEW } from './config.ts'

const DEG = Math.PI / 180

export const DEFAULT_PITCH = VIEW.pitch * DEG

export class Camera {
	x = 0
	y = 0
	z = 0
	s = 0.2
	pitch = DEFAULT_PITCH
	bearing = 0
	w = 1
	h = 1
	/** The scale limits: as far out as `VIEW.widest` allows (set by the screen's size), and `VIEW.closest`. */
	minS = 0.05
	maxS = VIEW.closest
	maxPitch = VIEW.maxPitch * DEG
	bounds: [number, number, number, number] = [-1e5, -1e5, 1e5, 1e5]
	readonly three = new THREE.PerspectiveCamera(VIEW.fov, 1, 1, 1e6)
	readonly frustum = new THREE.Frustum()
	/** Pixels per metre at one metre from the eye; divided by a point's depth, its scale. */
	focal = 1

	private viewProj = new THREE.Matrix4()
	private vx = 0
	private vy = 0
	private anim: { from: number[]; to: number[]; t0: number; ms: number } | null = null
	private dirty = true
	onUserMove: (() => void) | null = null

	constructor() {
		this.three.rotation.order = 'YXZ'
	}

	/** How far the eye is from the point it looks at. */
	distance() {
		return this.focal / this.s
	}

	private sync() {
		const c = this.three
		this.focal = this.h / 2 / Math.tan((VIEW.fov * DEG) / 2)
		const d = this.distance()
		c.aspect = this.w / this.h
		c.near = Math.max(0.5, d * 0.02)
		c.far = d * 10 + 80000
		c.rotation.set(-(Math.PI / 2 - this.pitch), this.bearing, 0)
		const off = new THREE.Vector3(0, 0, d).applyEuler(c.rotation)
		c.position.set(this.x + off.x, this.z + off.y, this.y + off.z)
		c.updateProjectionMatrix()
		c.updateMatrixWorld(true)
		this.viewProj.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)
		this.frustum.setFromProjectionMatrix(this.viewProj)
	}

	/** Screen position of a point `h` metres above the map point (x, y), and the scale there in px per metre (0 behind the eye). */
	toScreen(x: number, y: number, h = 0): [number, number, number] {
		const e = this.viewProj.elements
		const cw = e[3] * x + e[7] * h + e[11] * y + e[15]
		if (cw <= 0) return [NaN, NaN, 0]
		const cx = e[0] * x + e[4] * h + e[8] * y + e[12]
		const cy = e[1] * x + e[5] * h + e[9] * y + e[13]
		return [((cx / cw + 1) / 2) * this.w, ((1 - cy / cw) / 2) * this.h, this.focal / cw]
	}

	/** The map point under a screen point, or the farthest ground point along its line when it is above the horizon. */
	toWorld(sx: number, sy: number): [number, number] {
		const c = this.three
		const v = new THREE.Vector3((sx / this.w) * 2 - 1, 1 - (sy / this.h) * 2, 0.5).unproject(c)
		const d = v.sub(c.position).normalize()
		const far = this.distance() * 6
		const t = d.y < -1e-4 ? Math.min(-c.position.y / d.y, far) : far
		return [c.position.x + d.x * t, c.position.z + d.z * t]
	}

	/** The map rectangle on screen (to the horizon's limit), with a margin in pixels. */
	view(margin = 0): [number, number, number, number] {
		let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
		for (const [sx, sy] of [[-margin, -margin], [this.w + margin, -margin], [-margin, this.h + margin], [this.w + margin, this.h + margin]]) {
			const [x, y] = this.toWorld(sx, sy)
			x0 = Math.min(x0, x); x1 = Math.max(x1, x)
			y0 = Math.min(y0, y); y1 = Math.max(y1, y)
		}
		return [x0, y0, x1, y1]
	}

	/**
	 * Moves the point looked at down to the ground along the line of sight, keeping the eye where it is: the view
	 * does not change, but zooming and panning work on the ground again after following an aircraft in the air.
	 */
	ground() {
		if (!this.z || this.anim) return
		const c = this.three
		const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion)
		const t = c.position.y / -dir.y
		this.x = c.position.x + dir.x * t
		this.y = c.position.z + dir.z * t
		this.z = 0
		this.s = Math.max(this.minS, Math.min(this.maxS, this.focal / t))
		this.clamp()
		this.sync()
		this.dirty = true
	}

	resize(w: number, h: number) {
		this.w = w
		this.h = h
		this.minS = Math.hypot(w, h) / VIEW.widest
		this.s = Math.max(this.minS, this.s)
		this.sync()
		this.dirty = true
	}

	set(x: number, y: number, s: number, pitch = this.pitch, bearing = this.bearing) {
		this.x = x
		this.y = y
		this.s = Math.max(this.minS, Math.min(this.maxS, s))
		this.pitch = Math.max(0, Math.min(this.maxPitch, pitch))
		this.bearing = bearing
		this.clamp()
		this.sync()
		this.dirty = true
	}

	/** Frames a map rectangle, allowing for the tilt foreshortening it. */
	fit(x0: number, y0: number, x1: number, y1: number, padding = 40) {
		const fore = Math.max(0.4, Math.cos(this.pitch))
		const s = Math.min((this.w - padding * 2) / (x1 - x0), (this.h - padding * 2) / ((y1 - y0) * fore))
		this.set((x0 + x1) / 2, (y0 + y1) / 2, s)
	}

	zoomAt(factor: number, sx: number, sy: number) {
		const [bx, by] = this.toWorld(sx, sy)
		this.s = Math.max(this.minS, Math.min(this.maxS, this.s * factor))
		this.sync()
		// Keep the ground under the pointer where it was.
		const [ax, ay] = this.toWorld(sx, sy)
		this.x += bx - ax
		this.y += by - ay
		this.clamp()
		this.sync()
		this.dirty = true
	}

	/** Moves the view so the ground slides by (dx, dy) screen pixels around the middle of the screen. */
	panBy(dx: number, dy: number) {
		const [ax, ay] = this.toWorld(this.w / 2, this.h / 2)
		const [bx, by] = this.toWorld(this.w / 2 + dx, this.h / 2 + dy)
		this.x -= bx - ax
		this.y -= by - ay
		this.clamp()
		this.sync()
		this.dirty = true
	}

	turn(dBearing: number, dPitch: number) {
		this.bearing += dBearing
		this.pitch = Math.max(0, Math.min(this.maxPitch, this.pitch + dPitch))
		this.sync()
		this.dirty = true
	}

	flyTo(x: number, y: number, s = this.s, ms = 900, pitch = this.pitch, bearing = this.bearing, z = 0) {
		// Turn the short way round.
		const b = this.bearing + Math.atan2(Math.sin(bearing - this.bearing), Math.cos(bearing - this.bearing))
		this.anim = { from: [this.x, this.y, this.s, this.pitch, this.bearing, this.z], to: [x, y, Math.max(this.minS, Math.min(this.maxS, s)), Math.max(0, Math.min(this.maxPitch, pitch)), b, z], t0: performance.now(), ms }
		this.vx = this.vy = 0
	}

	/** Eases towards a moving point (following an aircraft). */
	follow(x: number, y: number, z: number, dt: number) {
		if (this.anim) return
		const k = 1 - Math.exp(-dt / 250)
		this.x += (x - this.x) * k
		this.y += (y - this.y) * k
		this.z += (z - this.z) * k
		this.sync()
		this.dirty = true
	}

	get animating() {
		return this.anim !== null
	}

	private clamp() {
		const [x0, y0, x1, y1] = this.bounds
		this.x = Math.max(x0, Math.min(x1, this.x))
		this.y = Math.max(y0, Math.min(y1, this.y))
	}

	/** Advances animation and inertia; true when the view changed since the last call. */
	update(now: number, dt: number): boolean {
		if (this.anim) {
			const t = Math.min(1, (now - this.anim.t0) / this.anim.ms)
			const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
			const [fx, fy, fs, fp, fb, fz] = this.anim.from
			const [tx, ty, ts, tp, tb, tz] = this.anim.to
			this.s = Math.exp(Math.log(fs) + (Math.log(ts) - Math.log(fs)) * e)
			this.x = fx + (tx - fx) * e
			this.y = fy + (ty - fy) * e
			this.pitch = fp + (tp - fp) * e
			this.bearing = fb + (tb - fb) * e
			this.z = fz + (tz - fz) * e
			this.sync()
			this.dirty = true
			if (t >= 1) this.anim = null
		} else if (Math.abs(this.vx) + Math.abs(this.vy) > 0.0005) {
			this.x += this.vx * dt
			this.y += this.vy * dt
			this.clamp()
			this.sync()
			this.dirty = true
			const decay = Math.exp(-dt / 220)
			this.vx *= decay
			this.vy *= decay
		}
		const changed = this.dirty
		this.dirty = false
		return changed
	}

	attach(el: HTMLElement) {
		const pointers = new Map<number, { x: number; y: number }>()
		let grab: [number, number] | null = null
		let turning = false
		let last = { x: 0, y: 0, t: 0 }
		let two: { d: number; a: number; cx: number; cy: number; y0: number; y1: number } | null = null
		let moved = 0

		const pair = () => {
			const [a, b] = [...pointers.values()]
			return { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, y0: a.y, y1: b.y }
		}

		el.addEventListener('contextmenu', (e) => e.preventDefault())
		el.addEventListener('pointerdown', (e) => {
			el.setPointerCapture(e.pointerId)
			pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY })
			this.anim = null
			this.vx = this.vy = 0
			moved = 0
			this.ground()
			last = { x: e.offsetX, y: e.offsetY, t: performance.now() }
			turning = e.button === 2 || e.ctrlKey || e.metaKey
			grab = pointers.size === 1 && !turning ? this.toWorld(e.offsetX, e.offsetY) : null
			if (pointers.size === 2) {
				two = pair()
				grab = null
			}
		})
		el.addEventListener('pointermove', (e) => {
			if (!pointers.has(e.pointerId)) return
			const prev = pointers.get(e.pointerId)!
			pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY })
			if (pointers.size === 2 && two) {
				const p = pair()
				const dy0 = p.y0 - two.y0, dy1 = p.y1 - two.y1
				// Both fingers sliding up or down together, without spreading: tilt. Otherwise pinch, turn and move.
				if (Math.sign(dy0) === Math.sign(dy1) && Math.abs(dy0) > 1 && Math.abs(dy1) > 1 && Math.abs(p.d - two.d) < 4 && Math.abs(p.cx - two.cx) < Math.abs(dy0)) {
					this.turn(0, -((dy0 + dy1) / 2) * 0.005)
				} else {
					this.zoomAt(p.d / two.d, p.cx, p.cy)
					this.turn(-(p.a - two.a), 0)
					this.panBy(p.cx - two.cx, p.cy - two.cy)
				}
				two = p
				moved += 10
				this.onUserMove?.()
				return
			}
			if (pointers.size !== 1) return
			const dx = e.offsetX - prev.x
			const dy = e.offsetY - prev.y
			moved += Math.abs(dx) + Math.abs(dy)
			if (moved < 4) return
			el.classList.add('dragging')
			if (turning) {
				this.turn(-dx * 0.006, -dy * 0.005)
			} else if (grab) {
				// Keep the grabbed ground point under the pointer.
				const [wx, wy] = this.toWorld(e.offsetX, e.offsetY)
				const ox = this.x, oy = this.y
				this.x += grab[0] - wx
				this.y += grab[1] - wy
				this.clamp()
				this.sync()
				this.dirty = true
				const now = performance.now()
				const dt = Math.max(1, now - last.t)
				this.vx = this.vx * 0.6 + ((this.x - ox) / dt) * 0.4
				this.vy = this.vy * 0.6 + ((this.y - oy) / dt) * 0.4
				last = { x: e.offsetX, y: e.offsetY, t: now }
			}
			this.onUserMove?.()
		})
		const end = (e: PointerEvent) => {
			pointers.delete(e.pointerId)
			el.classList.remove('dragging')
			if (pointers.size < 2) two = null
			if (pointers.size === 1) {
				const [p] = pointers.values()
				grab = this.toWorld(p.x, p.y)
			}
			// A pause before letting go, or a turn, means no fling.
			if (turning || performance.now() - last.t > 80) this.vx = this.vy = 0
		}
		el.addEventListener('pointerup', end)
		el.addEventListener('pointercancel', end)

		el.addEventListener(
			'wheel',
			(e) => {
				e.preventDefault()
				this.anim = null
				const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
				// Trackpad pinches arrive as ctrl+wheel with small deltas; mouse wheels in larger steps.
				this.zoomAt(Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0018)), e.offsetX, e.offsetY)
			},
			{ passive: false },
		)
		el.addEventListener('dblclick', (e) => {
			this.ground()
			const [wx, wy] = this.toWorld(e.offsetX, e.offsetY)
			const s = this.s * (e.shiftKey ? 0.5 : 2)
			this.flyTo(this.x + (wx - this.x) * (1 - this.s / s), this.y + (wy - this.y) * (1 - this.s / s), s, 450)
		})
		window.addEventListener('keydown', (e) => {
			// Keys pressed in the panel scroll and type there.
			if (e.target instanceof Element && e.target.closest('#hud, input')) return
			const step = 120
			switch (e.key) {
				case '+': case '=': this.flyTo(this.x, this.y, this.s * 1.6, 300); break
				case '-': case '_': this.flyTo(this.x, this.y, this.s / 1.6, 300); break
				case 'ArrowLeft': e.shiftKey ? this.turn(0.08, 0) : this.panBy(step, 0); break
				case 'ArrowRight': e.shiftKey ? this.turn(-0.08, 0) : this.panBy(-step, 0); break
				case 'ArrowUp': e.shiftKey ? this.turn(0, 0.06) : this.panBy(0, step); break
				case 'ArrowDown': e.shiftKey ? this.turn(0, -0.06) : this.panBy(0, -step); break
				default: return
			}
			e.preventDefault()
		})
		/** Whether the last pointer gesture was a click rather than a drag. */
		return { wasClick: () => moved < 4 }
	}
}
