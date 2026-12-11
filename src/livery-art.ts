// Artwork painted over a livery's flat colours (airlines.ts `art`): what an airline puts on its aircraft beyond
// them, as drawn in its side view: how far up its belly colour comes, a wordmark along the front of the fuselage,
// an emblem on the fin and on each engine or on the nose, or art over all of the fin and the wordmark on it again.
// plane-draw.ts lays it on as each aircraft is drawn, on both sides, the wordmark and the emblems on the fin and
// engines read the right way round from outside, the emblem on the nose and art over the fin mirrored as the
// airframe is; the ink (plane-mesh.ts `inkFor`) follows its belly line.
//
// Only shapes are drawn here, on black canvases, each in the red, green or blue of one of the art's inks (`INK`),
// or in white for a fourth: they take that ink's colour as they are painted, and the edges blend clean.
import * as THREE from 'three'
import type { Livery } from './airlines.ts'
import { type Airframe, type Anchors, type ArtInk, type FinSide, paletteOf } from './plane-mesh.ts'

interface Art {
	/**
	 * How far up the belly's colour comes: [fraction of the way from nose to tail, height over the centre line in
	 * half heights], in order from the nose; none for none.
	 */
	belly?: [number, number][]
	/** The wordmark's and the emblems' colours, drawn in `INK` (at most four). */
	inks: string[]
	word?: {
		/** Draws it in `INK`, its letters `h` px tall from y 0 and x 0; returns how wide it is. */
		draw(ctx: CanvasRenderingContext2D, h: number): number
		/** Its letters' height, in fuselage widths. */
		height: number
		/** How far behind the front door it begins, in fuselage widths. */
		gap: number
		/** Its middle's height over the centre line, in half heights. */
		centre: number
	}
	/** Draws the emblem in `INK`, filling the square of half-side `r` round (`r`, `r`): round the disc on the fin,
	 * unless the art has `fin`. */
	emblem?(ctx: CanvasRenderingContext2D, r: number): void
	/** The emblem on each engine too, this big (its radius) in nacelle radii. */
	engines?: number
	/**
	 * The emblem on the nose too, as paint: as drawn on the left side (the nose to the left), mirrored on the right.
	 * Its middle `at` of the way from the nose's tip back to the front door and `centre` half heights over the centre
	 * line, its square's half side `r` fuselage widths.
	 */
	nose?: { at: number; centre: number; r: number }
	/**
	 * Art over all of the fin, in place of an emblem there, drawn for each type in `INK` as on its left side (the
	 * nose to the left), so mirrored on its right, as paint is: `at(c, h)` is where on the canvas the fin's side is
	 * `c` of the way from its leading edge to its trailing edge and `h` of the way up from the fuselage to its tip,
	 * `unit` how many px its height is. What falls off the fin is not painted.
	 */
	fin?(ctx: CanvasRenderingContext2D, at: (c: number, h: number) => [number, number], unit: number): void
	/** The wordmark again on the fin, all in ink 3: its letters' height, its middle's height up the fin, and how far
	 * ahead of the trailing edge it ends there, all in the fin's heights. */
	finWord?: { height: number; h: number; aft: number }
}

/** The fill for each of an art's inks: the canvas's red, green and blue, and all three, white. */
const INK = ['#ff0000', '#00ff00', '#0000ff', '#ffffff']

// ─── Korean Air ─────────────────────────────────────────────────────────────────────────────────────────────────

/** KOREAN in heavy geometric capitals, as along the front of Korean Air's aircraft. */
function korean(ctx: CanvasRenderingContext2D, h: number): number {
	const s = h * 0.19
	const gap = h * 0.13
	ctx.fillStyle = ctx.strokeStyle = INK[0]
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
	ctx.fillStyle = INK[0]
	ctx.beginPath()
	for (const [x, y] of [...left, ...right.reverse()]) ctx.lineTo(r + x, r - y)
	ctx.closePath()
	ctx.fill()
}

// ─── Jin Air ────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * jinair.com as along the front of Jin Air's aircraft (references/plane/lj_*.jpg): square-cut geometric letters
 * leaning a little forward, jin and .com in its purple (ink 0), air in its sky blue (ink 1); the arches of n, a, r
 * and m rounded on the outside where the photographs show it, .com a quarter shorter, on the same line.
 */
function jinair(ctx: CanvasRenderingContext2D, h: number): number {
	const s = h * 0.22
	const lean = Math.tan((5 * Math.PI) / 180)
	const xh = h * 0.74
	let x = 0
	ctx.save()
	// Lean the letters forward about their foot.
	ctx.transform(1, 0, -lean, 1, lean * h, 0)
	/** A letter `k` letter heights wide, drawn by `draw` from its top left, then `gap` after it. */
	const letter = (k: number, ink: number, gap: number, draw: (w: number) => void) => {
		const w = h * k
		ctx.save()
		ctx.translate(x, 0)
		ctx.fillStyle = INK[ink]
		draw(w)
		ctx.restore()
		x += w + h * gap
	}
	/** An arch from `top` down to the foot, `w` wide, its outer top corners rounded `tl` and `tr`; its legs clipped to
	 * end `lh` and `rh` down from `top` (the foot, if not given). */
	const arch = (w: number, top: number, tl: number, tr: number, lh = h - top, rh = h - top) => {
		ctx.save()
		ctx.beginPath()
		ctx.rect(0, top, s, lh)
		ctx.rect(s, top, w - 2 * s, s)
		ctx.rect(w - s, top, s, rh)
		ctx.clip()
		ctx.beginPath()
		ctx.roundRect(0, top, w, h * 2, [tl, tr, 0, 0])
		ctx.roundRect(s, top + s, w - 2 * s, h * 2, [Math.max(0, tl - s), Math.max(0, tr - s), 0, 0])
		ctx.fill('evenodd')
		ctx.restore()
	}
	const stem = () => ctx.fillRect(0, 0, s, h)
	const round = h * 0.1
	// j: a stem down, a bar back along the foot and a short tick up.
	letter(1.2, 0, 0.12, (w) => {
		ctx.save()
		ctx.beginPath()
		ctx.rect(w - s, 0, s, h)
		ctx.rect(0, h - s, w, s)
		ctx.rect(0, h * 0.55, s, h)
		ctx.clip()
		ctx.beginPath()
		ctx.roundRect(0, -h, w, h * 2, [0, 0, round, round])
		ctx.roundRect(s, -h, w - 2 * s, h * 2 - s, [0, 0, 0, 0])
		ctx.fill('evenodd')
		ctx.restore()
	})
	letter(0.22, 0, 0.12, stem)
	letter(1.25, 0, 0.14, (w) => arch(w, 0, round * 0.5, h * 0.4))
	// a: an arch with a bar across it.
	letter(1.3, 1, 0.14, (w) => {
		arch(w, 0, round, round)
		ctx.fillRect(0, h * 0.47, w, s * 0.95)
	})
	letter(0.22, 1, 0.12, stem)
	// r: an arch whose right leg stops short.
	letter(1.2, 1, 0.16, (w) => arch(w, 0, round * 0.5, h * 0.25, h, h * 0.38))
	letter(0.22, 0, 0.05, () => ctx.fillRect(0, h - s, s, s))
	// .com, a quarter shorter.
	const top = h - xh
	letter(0.95, 0, 0.12, (w) => {
		ctx.fillRect(0, top, s, xh)
		ctx.fillRect(0, top, w, s)
		ctx.fillRect(0, h - s, w, s)
	})
	letter(0.97, 0, 0.12, (w) => {
		ctx.beginPath()
		ctx.roundRect(0, top, w, xh, round * 0.6)
		ctx.rect(s, top + s, w - 2 * s, xh - 2 * s)
		ctx.fill('evenodd')
	})
	letter(1.1, 0, 0, (w) => {
		arch(w, top, round * 0.4, round * 0.6)
		ctx.fillRect((w - s) / 2, top, s, xh)
	})
	ctx.restore()
	return x + lean * h
}

/**
 * Jin Air's butterfly: on each side of its body a larger upper wing and a smaller lower one, a bite out of the
 * lower's inner edge, the left pair sky blue (ink 2), the right purple (ink 0), as on the fin in the photographs.
 */
function butterfly(ctx: CanvasRenderingContext2D, r: number) {
	// One side, its body on x 0, half as wide as the emblem is 1, y down, its middle on 0.
	const upper: [string, ...number[]][] = [
		['M', 0.06, -0.39],
		['L', 0.74, -0.74],
		['Q', 0.99, -0.87, 0.99, -0.5],
		['Q', 0.99, 0.05, 0.62, 0.19],
		['Q', 0.56, 0.21, 0.5, 0.17],
		['L', 0.08, -0.1],
	]
	const lower: [string, ...number[]][] = [
		['M', 0.08, 0.09],
		['L', 0.52, 0.24],
		['Q', 0.7, 0.31, 0.68, 0.5],
		['Q', 0.64, 0.76, 0.4, 0.76],
		['Q', 0.3, 0.76, 0.24, 0.7],
		['L', 0.08, 0.52],
		['L', 0.16, 0.495],
		['L', 0.05, 0.385],
	]
	const k = r * 0.98
	for (const [side, ink] of [[-1, 2], [1, 0]]) {
		ctx.fillStyle = INK[ink]
		const at = (x: number, y: number): [number, number] => [r + side * x * k, r + (y + 0.05) * k]
		for (const shape of [upper, lower]) {
			ctx.beginPath()
			for (const [op, ...v] of shape) {
				if (op === 'M') ctx.moveTo(...at(v[0], v[1]))
				else if (op === 'L') ctx.lineTo(...at(v[0], v[1]))
				else ctx.quadraticCurveTo(...at(v[0], v[1]), ...at(v[2], v[3]))
			}
			ctx.closePath()
			ctx.fill()
		}
	}
}

// ─── Jeju Air ───────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * JEJUair as along the front of Jeju Air's aircraft (references/plane/7c_*.jpg): heavy capitals leaning well
 * forward, their corners round at the foot, then air a sixth shorter, all in its red orange (ink 0); the i's dot a
 * sky-blue sliver (ink 2) rising to the right, as high as the capitals. Its letters `h` tall are the sliver's top
 * to the foot.
 */
function jejuair(ctx: CanvasRenderingContext2D, h: number): number {
	const cap = h / 1.08
	const base = h, top = h - cap, xh = cap * 0.83, low = base - xh
	const lean = 0.3
	// Stems and bars; the round of a foot's outside corner and of an inside one.
	const w = cap * 0.27, t = cap * 0.21, R = cap * 0.38, ri = cap * 0.1
	let x = 0
	ctx.save()
	// Lean the letters forward about their foot.
	ctx.transform(1, 0, -lean, 1, lean * base, 0)
	const letter = (k: number, draw: (u: number) => void) => {
		ctx.save()
		ctx.translate(x, 0)
		ctx.fillStyle = INK[0]
		draw(cap)
		ctx.restore()
		x += cap * (k + 0.06)
	}
	const path = (pts: (number | [number, number, number, number])[][]) => {
		ctx.beginPath()
		for (const p of pts) {
			if (p.length === 2) ctx.lineTo(p[0] as number, p[1] as number)
			else ctx.quadraticCurveTo(p[0] as number, p[1] as number, p[2] as number, p[3] as number)
		}
		ctx.closePath()
		ctx.fill()
	}
	// J: a stem, its foot hooked back round to the left.
	const j = (u: number) => {
		const s0 = u * 0.53, s1 = u * 0.8
		path([[s0, top], [s1, top], [s1, base - R], [s1, base, s1 - R, base], [0, base], [u * 0.03, base - t], [s0 - ri, base - t], [s0, base - t, s0, base - t - ri]])
	}
	letter(0.8, j)
	letter(0.98, (u) => {
		ctx.fillRect(0, top, w, cap)
		ctx.fillRect(0, top, u * 0.98, t)
		ctx.fillRect(0, top + (cap - t) / 2, u * 0.88, t)
		ctx.fillRect(0, base - t, u * 0.98, t)
	})
	letter(0.8, j)
	letter(1.05, (u) => {
		const r = u * 1.05
		path([[0, top], [w, top], [w, base - t - ri], [w, base - t, w + ri, base - t], [r - w - ri, base - t], [r - w, base - t, r - w, base - t - ri], [r - w, top], [r, top], [r, base - R], [r, base, r - R, base], [R, base], [0, base, 0, base - R]])
	})
	x += cap * 0.01
	// a: an arch down into its stem, and a bowl at its foot.
	letter(1.02, (u) => {
		const r = u * 1.02, R2 = u * 0.3
		path([[u * 0.1, low], [r - R2, low], [r, low, r, low + R2], [r, base], [r - w, base], [r - w, low + t + ri], [r - w, low + t, r - w - ri, low + t], [u * 0.06, low + t]])
		const b0 = low + xh * 0.36, bt = t * 0.72
		ctx.beginPath()
		ctx.roundRect(0, b0, r - w + 1, base - b0, [u * 0.22, 0, 0, u * 0.22])
		ctx.roundRect(w * 0.95, b0 + bt, r - w - w * 0.95, base - b0 - 2 * bt, u * 0.06)
		ctx.fill('evenodd')
	})
	// i, and its dot: a sliver of sky blue.
	letter(0.27, (u) => {
		ctx.fillRect(0, low, w, xh)
		ctx.fillStyle = INK[2]
		path([[u * 0.04, low - u * 0.06], [u * 0.09, low - u * 0.21], [u * 0.47, low - u * 0.23]])
	})
	// r: a stem, its arm out to the right cut on the slant.
	letter(0.88, (u) => {
		const R4 = u * 0.2
		path([[0, low + R4], [0, low, R4, low], [u * 0.88, low], [u * 0.8, low + t], [w, low + t], [w, base], [0, base]])
	})
	ctx.restore()
	return x - cap * 0.06 + lean * cap
}

/** Jeju Air's fin: dots of a lighter orange (ink 1) and of sky blue (ink 2) along its edges, cut off by them, as in
 * the photographs: [of the way from leading to trailing edge, up the fin, radius in its heights, ink]. */
function jejuFin(ctx: CanvasRenderingContext2D, at: (c: number, h: number) => [number, number], unit: number) {
	const dots: [number, number, number, number][] = [
		[0.14, 0.85, 0.085, 1],
		[0, 0.68, 0.11, 2],
		[0.8, 0.58, 0.165, 1],
		[0.07, 0.36, 0.165, 1],
		[0.46, 0.31, 0.1, 1],
		[1, 0.27, 0.145, 2],
	]
	for (const [c, h, r, ink] of dots) {
		ctx.fillStyle = INK[ink]
		ctx.beginPath()
		ctx.arc(...at(c, h), r * unit, 0, Math.PI * 2)
		ctx.fill()
	}
}

// ─── Cathay Pacific ─────────────────────────────────────────────────────────────────────────────────────────────

/**
 * CATHAY PACIFIC as along the front of Cathay Pacific's aircraft (references/plane/cx_*.jpg): wide capitals with
 * heavy stems, hairline bars and small serifs, set close, in its jade (ink 0); their height `h` from y 0.
 */
function cathay(ctx: CanvasRenderingContext2D, h: number): number {
	const T1 = h * 0.185, T2 = h * 0.065, sh = h * 0.05
	ctx.fillStyle = INK[0]
	const fill = (draw: () => void, rule: CanvasFillRule = 'nonzero') => {
		ctx.beginPath()
		draw()
		ctx.fill(rule)
	}
	const rect = (x: number, y: number, w: number, hh: number) => fill(() => ctx.rect(x, y, w, hh))
	const quad = (...pts: [number, number][]) => fill(() => pts.forEach(([x, y]) => ctx.lineTo(x, y)))
	// Serifs `w` long round `x`, at the foot and at the top.
	const foot = (x: number, w: number) => rect(x - w / 2, h - sh, w, sh)
	const head = (x: number, w: number) => rect(x - w / 2, 0, w, sh)
	const C = (x: number) => {
		const w = h * 1.05, cx = x + w / 2, cy = h / 2, ry = h * 0.515, a = 0.62
		fill(() => {
			ctx.ellipse(cx, cy, w / 2, ry, 0, a, Math.PI * 2 - a)
			ctx.ellipse(cx, cy, w / 2 - T1, ry - T2, 0, Math.PI * 2 - a, a, true)
			ctx.closePath()
		})
		// Its ends' serifs, upright.
		const ex = cx + (w / 2) * Math.cos(a), ey = ry * Math.sin(a)
		rect(ex - T2 * 1.3, cy - ey - h * 0.03, T2 * 1.3, h * 0.17)
		rect(ex - T2 * 1.3, cy + ey - h * 0.14, T2 * 1.3, h * 0.17)
	}
	const A = (x: number) => {
		const w = h * 1.12, ax = x + w / 2, l = x + h * 0.13, r = x + w - h * 0.17
		// A hairline up the left, a stem down the right, to a point.
		quad([ax - h * 0.05, 0], [ax, 0], [l + T2 * 0.65, h], [l - T2 * 0.65, h])
		quad([ax - h * 0.02, 0], [ax + h * 0.07, 0], [r + T1 * 0.62, h], [r - T1 * 0.62, h])
		const y = h * 0.6, t = y / h
		const x0 = ax + (l + T2 * 0.65 - ax) * t, x1 = ax - h * 0.02 + (r - T1 * 0.62 - ax + h * 0.02) * t
		rect(x0 - 1, y, x1 - x0 + 2, T2)
		foot(l, h * 0.28)
		foot(r, h * 0.38)
	}
	const T = (x: number) => {
		const w = h * 0.99, m = x + w / 2
		rect(x, 0, w, T2 * 1.25)
		rect(x, 0, T2, h * 0.13)
		rect(x + w - T2, 0, T2, h * 0.13)
		rect(m - T1 / 2, 0, T1, h)
		foot(m, h * 0.38)
	}
	const H = (x: number) => {
		const w = h * 1.09, a = x + h * 0.09, b = x + w - h * 0.09 - T1
		for (const s of [a, b]) {
			rect(s, 0, T1, h)
			head(s + T1 / 2, T1 + h * 0.18)
			foot(s + T1 / 2, T1 + h * 0.18)
		}
		rect(a, h * 0.45, b - a, T2 * 1.1)
	}
	const Y = (x: number) => {
		const w = h * 1.02, m = x + w / 2, j = h * 0.5, l = x + h * 0.11, r = x + w - h * 0.12
		quad([l - T1 * 0.6, 0], [l + T1 * 0.6, 0], [m + T1 / 2, j], [m - T1 / 2, j])
		quad([r - T2 * 0.65, 0], [r + T2 * 0.65, 0], [m + T1 / 2, j], [m + T1 / 2 - T2 * 1.3, j])
		rect(m - T1 / 2, j - h * 0.02, T1, h - j + h * 0.02)
		head(l, h * 0.34)
		head(r, h * 0.26)
		foot(m, h * 0.38)
	}
	const P = (x: number) => {
		const s = x + h * 0.08, e = x + h * 0.93, ry = h * 0.28, bx = e - ry * 1.05
		rect(s, 0, T1, h)
		rect(s - h * 0.08, 0, T1 + h * 0.08, sh)
		foot(s + T1 / 2, T1 + h * 0.2)
		fill(() => {
			ctx.moveTo(s, 0)
			ctx.lineTo(bx, 0)
			ctx.ellipse(bx, ry, e - bx, ry, 0, -Math.PI / 2, Math.PI / 2)
			ctx.lineTo(s, 2 * ry)
			ctx.closePath()
			ctx.moveTo(s + T1, T2)
			ctx.lineTo(bx, T2)
			ctx.ellipse(bx, ry, e - bx - T1, ry - T2, 0, -Math.PI / 2, Math.PI / 2)
			ctx.lineTo(s + T1, 2 * ry - T2)
			ctx.closePath()
		}, 'evenodd')
	}
	const I = (x: number) => {
		const m = x + h * 0.16
		rect(m - T1 / 2, 0, T1, h)
		head(m, h * 0.32)
		foot(m, h * 0.32)
	}
	const F = (x: number) => {
		const s = x + h * 0.08, e = x + h * 0.74
		rect(s, 0, T1, h)
		rect(s - h * 0.08, 0, e - s + h * 0.08, T2 * 1.25)
		rect(e - T2, 0, T2, h * 0.14)
		rect(s, h * 0.46, h * 0.5, T2 * 1.1)
		rect(s + h * 0.5 - T2, h * 0.39, T2, h * 0.21)
		foot(s + T1 / 2, T1 + h * 0.2)
	}
	// Where each letter begins, in letter heights, as along the side of a 777-300ER.
	const word: [(x: number) => void, number][] = [
		[C, 0], [A, 1.12], [T, 2.17], [H, 3.33], [A, 4.62], [Y, 5.63],
		[P, 7.16], [A, 7.92], [C, 9.04], [I, 10.31], [F, 10.86], [I, 11.81], [C, 12.23],
	]
	for (const [draw, x] of word) draw(x * h)
	return h * 13.28
}

/** From where the path is along `pts`, curving through each but the last's midpoint with the next, to the last. */
function through(ctx: CanvasRenderingContext2D, pts: [number, number][]) {
	for (let i = 0; i < pts.length - 1; i++) {
		const [x, y] = pts[i], [nx, ny] = pts[i + 1]
		if (i === pts.length - 2) ctx.quadraticCurveTo(x, y, nx, ny)
		else ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2)
	}
}

/**
 * The brushwing, Cathay Pacific's mark, through points `P` puts where they go: a wing in a stroke of the brush, its
 * point forward, its trailing edge drawn in to a notch and out to a spike low behind, its leading edge sweeping up
 * and back to where the brush lifted. Given in the order: the point, along the leading edge to the top, back down
 * the trailing edge to the notch, the spike's tip, along the foot back to the point.
 */
function brushwing(ctx: CanvasRenderingContext2D, s: { point: [number, number]; lead: [number, number][]; top: [number, number]; trail: [number, number][]; notch: [number, number]; spike: [number, number]; foot: [number, number][] }) {
	ctx.beginPath()
	ctx.moveTo(...s.point)
	through(ctx, [...s.lead, s.top])
	through(ctx, [...s.trail, s.notch])
	ctx.lineTo(...s.spike)
	through(ctx, [...s.foot, s.point])
	ctx.closePath()
	ctx.fill()
}

/** The brushwing on the nose, as on the left side: in jade (ink 0), its tip tapering up and back to a point. */
function brushwingMark(ctx: CanvasRenderingContext2D, r: number) {
	const P = ([x, y]: number[]): [number, number] => [r + x * r * 0.98, r + y * r * 0.98]
	ctx.fillStyle = INK[0]
	brushwing(ctx, {
		point: P([-0.86, 0.33]),
		lead: [[-0.43, 0.27], [0.02, 0.06], [0.38, -0.27], [0.66, -0.62]].map(P),
		top: P([0.86, -0.98]),
		trail: [[0.8, -0.62], [0.64, -0.22], [0.4, 0.13]].map(P),
		notch: P([0.02, 0.5]),
		spike: P([0.68, 0.96]),
		foot: [[0.15, 0.74]].map(P),
	})
}

/**
 * Cathay Pacific's fin: the brushwing over all of it in white (ink 1), as traced off the photographs (in the fin's
 * chords and heights): its point at the leading edge three tenths of the way up, its spike reaching the trailing
 * edge low down, its upper part brushed into streaks to near the top, the wing solid under them up to a dome.
 */
function cathayFin(ctx: CanvasRenderingContext2D, at: (c: number, h: number) => [number, number]) {
	const P = ([c, h]: number[]) => at(c, h)
	// The wing's edges above the notch: [c, h], up from where the streaks begin to the top.
	const lead = [[0.45, 0.475], [0.48, 0.51], [0.505, 0.55], [0.515, 0.6], [0.515, 0.65], [0.5, 0.7], [0.49, 0.76], [0.47, 0.81], [0.445, 0.865]]
	const trail = [[0.785, 0.47], [0.785, 0.53], [0.77, 0.59], [0.75, 0.64], [0.72, 0.69], [0.68, 0.735], [0.62, 0.77], [0.56, 0.81], [0.5, 0.845], [0.445, 0.865]]
	ctx.fillStyle = INK[1]
	brushwing(ctx, {
		point: P([0.03, 0.3]),
		lead: [[0.12, 0.32], [0.25, 0.35], [0.32, 0.38], [0.38, 0.41], [0.42, 0.44], ...lead.slice(0, -1)].map(P),
		top: P(lead[lead.length - 1]),
		trail: [...trail.slice(0, -1).reverse(), [0.775, 0.42], [0.76, 0.37], [0.735, 0.32], [0.7, 0.275], [0.665, 0.24]].map(P),
		notch: P([0.635, 0.215]),
		spike: P([0.975, 0.07]),
		foot: [[0.66, 0.14], [0.39, 0.2], [0.11, 0.265]].map(P),
	})
	// The streaks: the fin's jade between them, in gaps up from the solid part to the top, the middle ones starting
	// highest.
	const cAt = (edge: number[][], h: number) => {
		for (let i = 1; i < edge.length; i++) {
			if (h <= edge[i][1]) return edge[i - 1][0] + ((edge[i][0] - edge[i - 1][0]) * (h - edge[i - 1][1])) / (edge[i][1] - edge[i - 1][1])
		}
		return edge[edge.length - 1][0]
	}
	const STREAKS = 8, GAP = 0.42, N = 32, h1 = 0.855
	ctx.fillStyle = '#000000'
	for (let g = 1; g < STREAKS; g++) {
		const f = g / STREAKS
		const h0 = 0.49 + 0.12 * Math.sin(Math.PI * f)
		const left: [number, number][] = [], right: [number, number][] = []
		for (let i = 0; i <= N; i++) {
			const h = h0 + ((h1 - h0) * i) / N
			const a = cAt(lead, h), b = cAt(trail, h)
			const c = a + (b - a) * f, w = (GAP * (b - a)) / STREAKS / 2
			left.push(at(c - w, h))
			right.push(at(c + w, h))
		}
		ctx.beginPath()
		;[...left, ...right.reverse()].forEach(([x, y]) => ctx.lineTo(x, y))
		ctx.closePath()
		ctx.fill()
	}
}

const ARTS: Record<string, Art> = {
	korean: {
		belly: [[0, -0.8], [0.04, -0.55], [0.1, -0.45], [0.84, -0.45], [0.9, -0.05], [0.95, 0.25], [1, 0.35]],
		inks: ['#1c3a86'],
		word: { draw: korean, height: 0.375, gap: 0.45, centre: 0.28 },
		emblem: koreanEmblem,
		engines: 0.27,
	},
	// White over a lime belly from under the cockpit, sweeping up behind the wing over the whole tail cone, the
	// butterfly on the fin and each engine.
	jinair: {
		belly: [[0, -1.2], [0.17, -0.56], [0.56, -0.5], [0.84, 1.15], [1, 1.2]],
		inks: ['#661c4a', '#1ebdf0', '#0b9bd8'],
		word: { draw: jinair, height: 0.21, gap: 0.55, centre: 0.66 },
		emblem: butterfly,
		engines: 0.32,
	},
	// White over a red-orange band along the belly from the nose to under the tail, JEJUair across the windows
	// up front; the fin orange with dots and JEJUair again in white along its foot.
	jejuair: {
		belly: [[0, -1.1], [0.04, -0.66], [0.72, -0.64], [0.88, -1.15], [1, -1.2]],
		inks: ['#f2561c', '#ffa01e', '#2db3ea', '#ffffff'],
		word: { draw: jejuair, height: 0.37, gap: 0.25, centre: 0.36 },
		fin: jejuFin,
		finWord: { height: 0.095, h: 0.16, aft: 0.12 },
	},
	// White all over, CATHAY PACIFIC in jade over the windows up front, the brushwing on the nose, and on the jade
	// fin in white, brushed into streaks at its top.
	cathay: {
		inks: ['#00656b', '#f4f6f3'],
		word: { draw: cathay, height: 0.16, gap: 0.22, centre: 0.5 },
		emblem: brushwingMark,
		nose: { at: 0.66, centre: -0.02, r: 0.19 },
		fin: cathayFin,
	},
}

// ─── Textures ───────────────────────────────────────────────────────────────────────────────────────────────────

/** Its letters' height on the wordmark's canvas, and the clear margin round it (px). */
const WORD_PX = 120
const WORD_MARGIN = 12
const EMBLEM_PX = 256
const FIN_PX = 512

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
		ctx.fillStyle = '#000000'
		ctx.fillRect(0, 0, c.width, c.height)
		ctx.translate(WORD_MARGIN, WORD_MARGIN)
		art.word.draw(ctx, WORD_PX)
		m.word = textureOf(c)
		m.wordSize = [c.width / WORD_PX, c.height / WORD_PX]
	}
	if (art.emblem) {
		const c = document.createElement('canvas')
		c.width = c.height = EMBLEM_PX
		const ctx = c.getContext('2d')!
		ctx.fillStyle = '#000000'
		ctx.fillRect(0, 0, c.width, c.height)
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
	/** The square the art over all of the fin is drawn in: centre x, y and half side; 0 for none. */
	fin: [number, number, number]
	/** The emblem on the nose: centre x, y and radius; 0 for none. */
	noseMark: [number, number, number]
	/** The wordmark on the fin, as `word`. */
	finWord: [number, number, number, number]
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
		// With none, a line far under the aircraft.
		if (!k) return -10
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
	const mark: Placed['mark'] = art.emblem && !art.fin && a.mark ? a.mark : [0, 0, 0]
	let fin: Placed['fin'] = [0, 0, 0]
	if (art.fin && a.fin) {
		const f = a.fin
		const x0 = Math.min(f.te[0], f.te[1]), x1 = Math.max(f.le[0], f.le[1])
		fin = [(x0 + x1) / 2, (f.y0 + f.y1) / 2, (Math.max(x1 - x0, f.y1 - f.y0) / 2) * 1.02]
	}
	const noseMark: Placed['noseMark'] = art.nose && art.emblem
		? [a.nose - art.nose.at * (a.nose - a.door), a.cy + art.nose.centre * a.hh, art.nose.r * a.hw * 2]
		: [0, 0, 0]
	let finWord: Placed['finWord'] = [0, 0, 0, 0]
	if (art.finWord && art.word && a.fin) {
		const f = a.fin, hf = f.y1 - f.y0
		const [cw, ch] = mapsOf(name, art).wordSize
		const h = art.finWord.height * hf
		const te = f.te[0] + (f.te[1] - f.te[0]) * art.finWord.h
		const margin = (WORD_MARGIN / WORD_PX) * h
		// Its letters end `aft` ahead of the trailing edge; its canvas, margin and all, runs forward from there.
		finWord = [te + art.finWord.aft * hf - margin + cw * h, f.y0 + art.finWord.h * hf, cw * h, ch * h]
	}
	const engines: Placed['engines'] = art.engines && art.emblem
		? a.nacelles.slice(0, ART_ENGINES).map(([x, y, z, r, len]) => [x + len * 0.18, y, z, r * art.engines!])
		: []
	p = { belly, nose: a.nose, length, word, mark, fin, noseMark, finWord, engines }
	placed.set(key, p)
	return p
}

const fins = new Map<string, THREE.Texture>()

/** The art over all of a type's fin, on a canvas over the square `box` (centre x, y, half side). */
function finMapOf(type: string, name: string, art: Art, f: FinSide, box: Placed['fin']): THREE.Texture {
	const key = `${type}|${name}`
	let t = fins.get(key)
	if (t) return t
	const c = document.createElement('canvas')
	c.width = c.height = FIN_PX
	const ctx = c.getContext('2d')!
	ctx.fillStyle = '#000000'
	ctx.fillRect(0, 0, FIN_PX, FIN_PX)
	const [cx, cy, half] = box
	// The canvas as on the left side: x aft from the square's forward edge, y down from its top.
	const px = (x: number, y: number): [number, number] => [((cx + half - x) / (2 * half)) * FIN_PX, ((cy + half - y) / (2 * half)) * FIN_PX]
	const at = (cc: number, h: number) => {
		const le = f.le[0] + (f.le[1] - f.le[0]) * h, te = f.te[0] + (f.te[1] - f.te[0]) * h
		return px(le + (te - le) * cc, f.y0 + (f.y1 - f.y0) * h)
	}
	art.fin!(ctx, at, ((f.y1 - f.y0) / (2 * half)) * FIN_PX)
	t = textureOf(c)
	fins.set(key, t)
	return t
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
	artFin: { value: THREE.Vector3 }
	artNose: { value: THREE.Vector3 }
	artFinWord: { value: THREE.Vector4 }
	artEngines: { value: THREE.Vector4[] }
	artInks: { value: THREE.Color[] }
	artWordMap: { value: THREE.Texture | null }
	artEmblemMap: { value: THREE.Texture | null }
	artFinMap: { value: THREE.Texture | null }
}

export const artUniforms = (): ArtUniforms => ({
	artBelly: { value: new Float32Array(BELLY_N + 1) },
	artSpan: { value: new THREE.Vector2(1, 1) },
	artWord: { value: new THREE.Vector4(0, 0, 1, 1) },
	artMark: { value: new THREE.Vector3(0, 0, 1) },
	artFin: { value: new THREE.Vector3(0, 0, 1) },
	artNose: { value: new THREE.Vector3(0, 0, 1) },
	artFinWord: { value: new THREE.Vector4(0, 0, 1, 1) },
	artEngines: { value: Array.from({ length: ART_ENGINES }, () => new THREE.Vector4()) },
	artInks: { value: INK.map(() => new THREE.Color()) },
	artWordMap: { value: null },
	artEmblemMap: { value: null },
	artFinMap: { value: null },
})

/** Sets `u` for a livery's art on an airframe; false if it has none to lay on it. */
export function applyArt(u: ArtUniforms, af: Airframe, lv: Livery): boolean {
	const art = lv.art ? ARTS[lv.art] : undefined
	if (!art || !af.anchors) return false
	const a = af.anchors
	const p = placedOn(a, af.type, lv.art!, art)
	const m = mapsOf(lv.art!, art)
	const finMap = art.fin && a.fin && p.fin[2] > 0 ? finMapOf(af.type, lv.art!, art, a.fin, p.fin) : null
	u.artBelly.value.set(p.belly)
	u.artSpan.value.set(p.nose, p.length)
	// With no wordmark, emblem or art on the fin, boxes that nothing falls in.
	const off: [number, number, number] = [0, -1e4, 1]
	const offWord: Placed['word'] = [0, -1e4, 1, 1]
	u.artWord.value.set(...(m.word ? p.word : offWord))
	u.artMark.value.set(...(m.emblem && p.mark[2] > 0 ? p.mark : off))
	u.artFin.value.set(...(finMap ? p.fin : off))
	u.artNose.value.set(...(m.emblem && p.noseMark[2] > 0 ? p.noseMark : off))
	u.artFinWord.value.set(...(m.word && p.finWord[2] > 0 ? p.finWord : offWord))
	u.artEngines.value.forEach((v, i) => {
		const e = m.emblem ? p.engines[i] : undefined
		if (e) v.set(...e)
		else v.set(0, -1e4, 0, 0)
	})
	u.artInks.value.forEach((c, i) => c.set(art.inks[i] ?? '#000000'))
	// An empty map would not do for a sampler: with none, another stands in, and its box is off the aircraft.
	const any = m.word ?? m.emblem ?? finMap
	u.artWordMap.value = m.word ?? any
	u.artEmblemMap.value = m.emblem ?? any
	u.artFinMap.value = finMap ?? any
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
	for (const side of art.belly ? [1, -1] : []) {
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
