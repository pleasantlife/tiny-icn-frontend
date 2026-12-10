// Artwork painted over a livery's flat colours (airlines.ts `art`): what an airline puts on its aircraft beyond
// them, as drawn in its side view: how far up its belly colour comes, a wordmark along the front of the fuselage,
// an emblem on the fin and on each engine. plane-draw.ts lays it on as each aircraft is drawn, on both sides, each
// read the right way round from outside; the ink (plane-mesh.ts `inkFor`) follows its belly line.
//
// Only shapes are drawn here, in white on clear canvases: they take the art's ink colour as they are painted.
import * as THREE from 'three'
import type { Livery } from './airlines.ts'
import { type Airframe, type Anchors, type ArtInk, paletteOf } from './plane-mesh.ts'

interface Art {
	/**
	 * How far up the belly's colour comes: [fraction of the way from nose to tail, height over the centre line in
	 * half heights], in order from the nose.
	 */
	belly: [number, number][]
	/** The wordmark's and the emblems' colour. */
	ink: string
	word?: {
		/** Draws it in white, its letters `h` px tall from y 0 and x 0; returns how wide it is. */
		draw(ctx: CanvasRenderingContext2D, h: number): number
		/** Its letters' height, in fuselage widths. */
		height: number
		/** How far behind the front door it begins, in fuselage widths. */
		gap: number
		/** Its middle's height over the centre line, in half heights. */
		centre: number
	}
	/** Draws the emblem in white, filling the circle of radius `r` round (`r`, `r`). It fills the disc on the fin. */
	emblem?(ctx: CanvasRenderingContext2D, r: number): void
	/** The emblem on each engine too, this big (its radius) in nacelle radii. */
	engines?: number
}

// ─── Korean Air ─────────────────────────────────────────────────────────────────────────────────────────────────

/** KOREAN in heavy geometric capitals, as along the front of Korean Air's aircraft. */
function korean(ctx: CanvasRenderingContext2D, h: number): number {
	const s = h * 0.19
	const gap = h * 0.13
	ctx.fillStyle = ctx.strokeStyle = '#ffffff'
	ctx.lineWidth = s
	ctx.lineCap = 'butt'
	ctx.lineJoin = 'miter'
	ctx.miterLimit = 8
	/**
	 * A stroke through `pts`, run on past its first and last points (`start`, `end` px): for the letter's box to cut
	 * an end square, or for it to go into a stroke it meets.
	 */
	const stroke = (pts: [number, number][], start = s * 1.5, end = s * 1.5) => {
		const run = (a: [number, number], b: [number, number], over: number): [number, number] => {
			const l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1
			return [a[0] + ((a[0] - b[0]) / l) * over, a[1] + ((a[1] - b[1]) / l) * over]
		}
		const p = [run(pts[0], pts[1], start), ...pts.slice(1, -1), run(pts[pts.length - 1], pts[pts.length - 2], end)]
		ctx.beginPath()
		ctx.moveTo(...p[0])
		for (const q of p.slice(1)) ctx.lineTo(...q)
		ctx.stroke()
	}
	let x = 0
	const letter = (k: number, draw: (w: number) => void) => {
		const w = h * k
		ctx.save()
		ctx.translate(x, 0)
		ctx.beginPath()
		ctx.rect(0, 0, w, h)
		ctx.clip()
		draw(w)
		ctx.restore()
		x += w + gap
	}
	letter(0.89, (w) => {
		ctx.fillRect(0, 0, s, h)
		stroke([[w - s * 0.62, 0], [s * 0.7, h * 0.6]], s * 1.5, s * 0.5)
		stroke([[w * 0.36, h * 0.43], [w - s * 0.62, h]], 0)
	})
	letter(0.96, (w) => {
		ctx.beginPath()
		ctx.ellipse(w / 2, h / 2, w / 2 - s / 2, h / 2 - s / 2, 0, 0, Math.PI * 2)
		ctx.stroke()
	})
	letter(0.81, (w) => {
		ctx.fillRect(0, 0, s, h)
		const top = s / 2, bottom = h * 0.56, r = (bottom - top) / 2
		ctx.beginPath()
		ctx.moveTo(0, top)
		ctx.lineTo(w - s / 2 - r, top)
		ctx.arc(w - s / 2 - r, top + r, r, -Math.PI / 2, Math.PI / 2)
		ctx.lineTo(0, bottom)
		ctx.stroke()
		stroke([[w * 0.46, bottom], [w - s * 0.6, h]], 0)
	})
	letter(0.63, (w) => {
		ctx.fillRect(0, 0, s, h)
		ctx.fillRect(0, 0, w, s)
		ctx.fillRect(0, (h - s) / 2, w * 0.9, s)
		ctx.fillRect(0, h - s, w, s)
	})
	letter(1.07, (w) => {
		const foot = s * 0.6
		stroke([[foot, h], [w / 2, s * 0.4], [w - foot, h]], s, s)
		// The bar, between the two strokes' middles.
		const y = h * 0.62
		const at = (w / 2) - (y / h) * (w / 2 - foot)
		ctx.fillRect(at, y, w - 2 * at, s * 0.85)
	})
	letter(0.93, (w) => {
		ctx.fillRect(0, 0, s, h)
		ctx.fillRect(w - s, 0, s, h)
		stroke([[s * 0.5, 0], [w - s * 0.5, h]])
	})
	return x - gap
}

/**
 * Korean Air's emblem: a ring broken twice, its two halves joined through the middle by an S of two half circles,
 * all one stroke swelling and thinning as it goes.
 */
function koreanEmblem(ctx: CanvasRenderingContext2D, r: number) {
	const W = r * 0.23
	const rc = r - W * 0.5
	// One half, from the ring's free end at the top right round over the top and down into the lower bowl, to the
	// middle: [x, y (up), width].
	const half: [number, number, number][] = []
	const bump = (t: number, k: [number, number][]) => {
		for (let i = 1; i < k.length; i++) {
			if (t <= k[i][0]) {
				const u = (t - k[i - 1][0]) / (k[i][0] - k[i - 1][0])
				return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * (0.5 - 0.5 * Math.cos(Math.PI * u))
			}
		}
		return k[k.length - 1][1]
	}
	const a0 = (40 * Math.PI) / 180
	for (let i = 0; i <= 48; i++) {
		const t = i / 48
		const a = a0 + (Math.PI - a0) * t
		half.push([rc * Math.cos(a), rc * Math.sin(a), W * bump(t, [[0, 0.1], [0.18, 0.62], [0.5, 1], [0.85, 0.72], [1, 0.55]])])
	}
	for (let i = 1; i <= 32; i++) {
		const t = i / 32
		const a = Math.PI + Math.PI * t
		half.push([-rc / 2 + (rc / 2) * Math.cos(a), (rc / 2) * Math.sin(a), W * bump(t, [[0, 0.55], [0.5, 1.15], [1, 0.7]])])
	}
	// The other half is this one turned half way round, run backwards.
	const line = [...half, ...half.slice(0, -1).reverse().map(([x, y, w]): [number, number, number] => [-x, -y, w])]
	const left: [number, number][] = [], right: [number, number][] = []
	for (let i = 0; i < line.length; i++) {
		const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)]
		const tx = b[0] - a[0], ty = b[1] - a[1]
		const l = Math.hypot(tx, ty) || 1
		const nx = -ty / l, ny = tx / l
		const [x, y, w] = line[i]
		left.push([x + (nx * w) / 2, y + (ny * w) / 2])
		right.push([x - (nx * w) / 2, y - (ny * w) / 2])
	}
	ctx.fillStyle = '#ffffff'
	ctx.beginPath()
	for (const [x, y] of [...left, ...right.reverse()]) ctx.lineTo(r + x, r - y)
	ctx.closePath()
	ctx.fill()
}

const ARTS: Record<string, Art> = {
	korean: {
		belly: [[0, -0.8], [0.04, -0.55], [0.1, -0.45], [0.84, -0.45], [0.9, -0.05], [0.95, 0.25], [1, 0.35]],
		ink: '#1c3a86',
		word: { draw: korean, height: 0.375, gap: 0.45, centre: 0.28 },
		emblem: koreanEmblem,
		engines: 0.27,
	},
}

// ─── Textures ───────────────────────────────────────────────────────────────────────────────────────────────────

/** Its letters' height on the wordmark's canvas, and the clear margin round it (px). */
const WORD_PX = 120
const WORD_MARGIN = 12
const EMBLEM_PX = 256

interface Maps {
	word: THREE.Texture | null
	/** The wordmark's canvas, letters and margin, in letter heights. */
	wordSize: [number, number]
	emblem: THREE.Texture | null
}
const maps = new Map<string, Maps>()

function textureOf(canvas: HTMLCanvasElement) {
	const t = new THREE.CanvasTexture(canvas)
	t.anisotropy = 8
	t.minFilter = THREE.LinearMipmapLinearFilter
	return t
}

function mapsOf(name: string, art: Art): Maps {
	let m = maps.get(name)
	if (m) return m
	m = { word: null, wordSize: [0, 0], emblem: null }
	if (art.word) {
		// Measure it first, then draw it on a canvas its size.
		const probe = document.createElement('canvas').getContext('2d')!
		const w = art.word.draw(probe, WORD_PX)
		const c = document.createElement('canvas')
		c.width = Math.ceil(w) + WORD_MARGIN * 2
		c.height = WORD_PX + WORD_MARGIN * 2
		const ctx = c.getContext('2d')!
		ctx.translate(WORD_MARGIN, WORD_MARGIN)
		art.word.draw(ctx, WORD_PX)
		m.word = textureOf(c)
		m.wordSize = [c.width / WORD_PX, c.height / WORD_PX]
	}
	if (art.emblem) {
		const c = document.createElement('canvas')
		c.width = c.height = EMBLEM_PX
		const ctx = c.getContext('2d')!
		// A hair inside the canvas, for its edge to stay clear.
		const r = EMBLEM_PX / 2 - 2
		ctx.translate(2, 2)
		art.emblem(ctx, r)
		m.emblem = textureOf(c)
	}
	maps.set(name, m)
	return m
}

// ─── Laid on an airframe ────────────────────────────────────────────────────────────────────────────────────────

/** How many lengths the belly line is sampled in, nose to tail (`BELLY_N` + 1 heights). */
export const BELLY_N = 32
/** At most this many engines carry the emblem. */
export const ART_ENGINES = 4

/** Where an art goes on one type: the side-view numbers plane-draw.ts paints it from. */
interface Placed {
	/** The belly line's height at `BELLY_N` + 1 points from the nose's tip to the tail's end. */
	belly: Float32Array
	nose: number
	length: number
	/** The wordmark's canvas: its forward end, middle height, length and height (m); 0 long for none. */
	word: [number, number, number, number]
	/** The emblem on the fin: centre x, y and radius; 0 for none. */
	mark: [number, number, number]
	/** On each engine: centre x, y, the nacelle's z, radius. */
	engines: [number, number, number, number][]
}
const placed = new Map<string, Placed>()

function placedOn(a: Anchors, type: string, name: string, art: Art): Placed {
	const key = `${type}|${name}`
	let p = placed.get(key)
	if (p) return p
	const length = a.nose - a.end
	const belly = new Float32Array(BELLY_N + 1)
	const g = (u: number) => {
		const k = art.belly
		for (let i = 1; i < k.length; i++) {
			if (u <= k[i][0]) {
				const t = (u - k[i - 1][0]) / (k[i][0] - k[i - 1][0])
				return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * t * t * (3 - 2 * t)
			}
		}
		return k[k.length - 1][1]
	}
	for (let i = 0; i <= BELLY_N; i++) {
		const u = i / BELLY_N
		const s = a.at(a.nose - u * length)
		belly[i] = s.cy + g(u) * s.hh
	}
	let word: Placed['word'] = [0, 0, 0, 0]
	if (art.word) {
		const [cw, ch] = mapsOf(name, art).wordSize
		const h = art.word.height * a.hw * 2
		const fore = a.door - art.word.gap * a.hw * 2
		const margin = (WORD_MARGIN / WORD_PX) * h
		word = [fore + margin, a.cy + art.word.centre * a.hh, cw * h, ch * h]
	}
	const mark: Placed['mark'] = art.emblem && a.mark ? a.mark : [0, 0, 0]
	const engines: Placed['engines'] = art.engines && art.emblem
		? a.nacelles.slice(0, ART_ENGINES).map(([x, y, z, r, len]) => [x + len * 0.18, y, z, r * art.engines!])
		: []
	p = { belly, nose: a.nose, length, word, mark, engines }
	placed.set(key, p)
	return p
}

/** The belly line's height at `x`, as plane-draw.ts takes it: straight between its samples. */
function bellyAt(p: Placed, x: number) {
	const u = Math.min(1, Math.max(0, (p.nose - x) / p.length)) * BELLY_N
	const i = Math.min(BELLY_N - 1, Math.floor(u))
	return p.belly[i] + (p.belly[i + 1] - p.belly[i]) * (u - i)
}

export interface ArtUniforms {
	artBelly: { value: Float32Array }
	artSpan: { value: THREE.Vector2 }
	artWord: { value: THREE.Vector4 }
	artMark: { value: THREE.Vector3 }
	artEngines: { value: THREE.Vector4[] }
	artInk: { value: THREE.Color }
	artWordMap: { value: THREE.Texture | null }
	artEmblemMap: { value: THREE.Texture | null }
}

export const artUniforms = (): ArtUniforms => ({
	artBelly: { value: new Float32Array(BELLY_N + 1) },
	artSpan: { value: new THREE.Vector2(1, 1) },
	artWord: { value: new THREE.Vector4(0, 0, 1, 1) },
	artMark: { value: new THREE.Vector3(0, 0, 1) },
	artEngines: { value: Array.from({ length: ART_ENGINES }, () => new THREE.Vector4()) },
	artInk: { value: new THREE.Color() },
	artWordMap: { value: null },
	artEmblemMap: { value: null },
})

/** Sets `u` for a livery's art on an airframe; false if it has none to lay on it. */
export function applyArt(u: ArtUniforms, af: Airframe, lv: Livery): boolean {
	const art = lv.art ? ARTS[lv.art] : undefined
	if (!art || !af.anchors) return false
	const p = placedOn(af.anchors, af.type, lv.art!, art)
	const m = mapsOf(lv.art!, art)
	u.artBelly.value.set(p.belly)
	u.artSpan.value.set(p.nose, p.length)
	// With no wordmark or emblem, boxes that nothing falls in.
	const word: Placed['word'] = m.word ? p.word : [0, -1e4, 1, 1]
	const mark: Placed['mark'] = m.emblem && p.mark[2] > 0 ? p.mark : [0, -1e4, 1]
	u.artWord.value.set(...word)
	u.artMark.value.set(...mark)
	u.artEngines.value.forEach((v, i) => {
		const e = m.emblem ? p.engines[i] : undefined
		if (e) v.set(...e)
		else v.set(0, -1e4, 0, 0)
	})
	u.artInk.value.set(art.ink)
	// An empty map would not do for a sampler: with none, the other stands in, and its box is off the aircraft.
	u.artWordMap.value = m.word ?? m.emblem
	u.artEmblemMap.value = m.emblem ?? m.word
	return true
}

const inks = new Map<string, ArtInk>()

/** The art's ink for `inkFor`: the fuselage's colours split at the belly line, and that line inked. */
export function artInk(af: Airframe, lv: Livery): ArtInk | undefined {
	const art = lv.art ? ARTS[lv.art] : undefined
	if (!art || !af.anchors) return undefined
	const key = `${af.type}|${lv.art}|${lv.body}|${lv.belly}`
	let ink = inks.get(key)
	if (ink) return ink
	const a = af.anchors
	const p = placedOn(a, af.type, lv.art!, art)
	const [body, belly] = paletteOf(lv)
	const mid = body.clone().lerp(belly, 0.5)
	const pos: number[] = [], col: number[] = []
	const n = 96
	for (const side of [1, -1]) {
		let prev: [number, number, number] | null = null
		for (let i = 0; i <= n; i++) {
			const x = a.nose - (i / n) * p.length
			const s = a.side(x, bellyAt(p, x), side)
			const q: [number, number, number] | null = s ? [s.p[0] + s.n[0] * 0.03, s.p[1] + s.n[1] * 0.03, s.p[2] + s.n[2] * 0.03] : null
			if (prev && q) {
				pos.push(...prev, ...q)
				col.push(mid.r, mid.g, mid.b, mid.r, mid.g, mid.b)
			}
			prev = q
		}
	}
	ink = {
		key: lv.art!,
		colour: (slot, x, y) => (slot === 1 || slot === 2 ? (y < bellyAt(p, x) ? belly : body) : null),
		lines: { pos, col },
	}
	inks.set(key, ink)
	return ink
}
