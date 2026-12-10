// A smooth roof over any outline, for buildings whose roof is one sculpted shell rather than flat or swept (the
// Transportation Center): the roof rises with how far a point is from the outline's edge, so a broad part swells
// into a dome and a narrow one into a low rounded ridge, and it comes down to the eave all round. How far in a point
// is, for this, is the lesser of its true distance from the edge and that distance smoothed, blended where they
// cross: near an edge the true one, so the roof meets the eave cleanly; along the ridge over a narrow part the
// smoothed one, so the ridge comes out round, not peaked. An edge can be left open (the cut end of a wing, glazed):
// it does not pull the roof down, so the roof's section stands over it, for a wall to fill. The roof is cut into a
// grid of cells clipped to the outline, so its edge follows the outline exactly, and each vertex carries the
// surface's own normal (on the edge itself, straight in from it), so it is shaded smooth. Colours can be laid on it
// (glass, ribs): the roof is cut along their straight edges and along the zero line of a field, so a colour's edge
// is exact, not stepped by the grid.
import * as THREE from 'three'
import type { Builder } from './buildings.ts'

export type Pt = [number, number]
type V3 = [number, number, number]

export interface ShellShape {
	/** Height of the eave, where the roof meets the outline. */
	eave: number
	/** How much higher than the eave the roof rises at most, and how far in from the edge it gets there. */
	rise: number
	reach: number
	/** How the rise goes with the distance in: 1 is a straight slope, less rises steeply from the edge and then
	 * levels off, as a mound does. */
	power: number
	/** With a power under 1 the roof would stand sheer at the eave: this far in, metres, its foot eases, so it
	 * meets the eave steep but not sheer, and shades smoothly however the mesh falls across it. */
	toe?: number
	/** How far the distance from the edge is smoothed, metres: more rounds narrow parts' ridges more. */
	soften: number
	/** Edges (by the index of their first point) that are open: they do not bring the roof down. */
	open?: Set<number>
	/** In place of rise, reach, power and toe: the roof's height over the eave at a distance in from the edge, and
	 * how steeply it rises there (metres up per metre in), for a roof whose section is not one simple curve. */
	curve?: (d: number) => [number, number]
	/** A height added on top, wherever the point is (a dome over one part of a long roof), and its slope along x and
	 * along y. */
	lift?: (p: Pt) => [number, number, number]
}

export interface Shell {
	/** The roof's height at a point (the eave's, outside the outline). */
	height(p: Pt): number
	/** The roof's normal at a point. */
	normal(p: Pt): V3
	/** How far a point is inside the outline's closed edges (0 outside the outline). */
	inset(p: Pt): number
}

/** A closed ring of flat [x, y, …] as points, without its repeated last point. */
export function ringOf(r: number[]): Pt[] {
	const out: Pt[] = []
	for (let i = 0; i < r.length; i += 2) out.push([r[i], r[i + 1]])
	if (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop()
	return out
}

export function ringArea(r: Pt[]) {
	let a = 0
	for (let i = 0; i < r.length; i++) {
		const p = r[i], q = r[(i + 1) % r.length]
		a += p[0] * q[1] - q[0] * p[1]
	}
	return a / 2
}

/** Each edge's outward normal (with y down the map, a positive-area ring has its outside on the left of travel). */
export function outward(r: Pt[]): Pt[] {
	const s = ringArea(r) > 0 ? 1 : -1
	return r.map((p, i) => {
		const q = r[(i + 1) % r.length]
		const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
		return [((q[1] - p[1]) / L) * s, (-(q[0] - p[0]) / L) * s]
	})
}

/** The ring pushed out by `d` metres (in, if negative), corners mitred (and the sharpest clipped). */
export function grow(r: Pt[], d: number): Pt[] {
	const n = outward(r)
	return r.map((p, i) => {
		const a = n[(i + r.length - 1) % r.length], b = n[i]
		let mx = a[0] + b[0], my = a[1] + b[1]
		const L = Math.hypot(mx, my) || 1
		mx /= L
		my /= L
		const k = d / Math.max(0.5, mx * b[0] + my * b[1])
		return [p[0] + mx * k, p[1] + my * k]
	})
}

export function inside(r: Pt[], p: Pt) {
	let c = false
	for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
		const a = r[i], b = r[j]
		if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c
	}
	return c
}

/** The nearest point on the ring's edges to `p` (leaving out the `skip`ped ones), how far it is, and its edge.
 * Called for every vertex and grid point, so it allocates only its answer. */
export function nearestEdge(r: Pt[], p: Pt, skip?: Set<number>): { d: number; at: Pt; edge: number } {
	let best = Infinity, bx = p[0], by = p[1], edge = -1
	const px = p[0], py = p[1], n = r.length
	for (let i = 0; i < n; i++) {
		if (skip !== undefined && skip.has(i)) continue
		const a = r[i], b = r[i + 1 === n ? 0 : i + 1]
		const ax = a[0], ay = a[1], ex = b[0] - ax, ey = b[1] - ay
		const L2 = ex * ex + ey * ey || 1
		let t = ((px - ax) * ex + (py - ay) * ey) / L2
		t = t < 0 ? 0 : t > 1 ? 1 : t
		const x = ax + ex * t, y = ay + ey * t
		const d2 = (x - px) * (x - px) + (y - py) * (y - py)
		if (d2 < best) (best = d2), (bx = x), (by = y), (edge = i)
	}
	return { d: Math.sqrt(best), at: [bx, by], edge }
}

/** How far `p` is from the ring's nearest edge (leaving out the `skip`ped ones). */
export function edgeDistance(r: Pt[], p: Pt, skip?: Set<number>) {
	let best = Infinity
	const px = p[0], py = p[1], n = r.length
	for (let i = 0; i < n; i++) {
		if (skip !== undefined && skip.has(i)) continue
		const a = r[i], b = r[i + 1 === n ? 0 : i + 1]
		const ax = a[0], ay = a[1], ex = b[0] - ax, ey = b[1] - ay
		const L2 = ex * ex + ey * ey || 1
		let t = ((px - ax) * ex + (py - ay) * ey) / L2
		t = t < 0 ? 0 : t > 1 ? 1 : t
		const dx = ax + ex * t - px, dy = ay + ey * t - py
		const d2 = dx * dx + dy * dy
		if (d2 < best) best = d2
	}
	return Math.sqrt(best)
}

/** The point furthest in from the ring's edges, to within `step` metres. */
export function poleOf(ring: Pt[], step = 3): Pt {
	let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
	for (const [x, y] of ring) (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y))
	let pole: Pt = [(x0 + x1) / 2, (y0 + y1) / 2], deepest = -1
	for (let y = y0; y <= y1; y += step)
		for (let x = x0; x <= x1; x += step) {
			if (!inside(ring, [x, y])) continue
			const d = edgeDistance(ring, [x, y])
			if (d > deepest) (deepest = d), (pole = [x, y])
		}
	return pole
}

/** A point's key, to the centimetre, as one number (for maps: much quicker than a string). */
const keyOf = (p: Pt) => (Math.round(p[0] * 100) + 2 ** 24) * 2 ** 25 + Math.round(p[1] * 100) + 2 ** 24

/** The shell over a ring. */
export function shellOver(ring: Pt[], shape: ShellShape): Shell {
	const g = 2
	const open = shape.open
	let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
	for (const [x, y] of ring) (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y))
	x0 -= g * 4
	y0 -= g * 4
	const nx = Math.ceil((x1 - x0) / g) + 9, ny = Math.ceil((y1 - y0) / g) + 9
	// The distance in from the closed edges on a grid, then smoothed by a few passes of a box blur. Past an open
	// edge it carries on as if the roof did, so the smoothing does not pull the roof down towards it (as far out as
	// the smoothing reaches, which is all that matters).
	const radius = Math.max(1, Math.round(shape.soften / g))
	const openEdges = !!open?.size
	const closed = openEdges ? new Set(ring.map((_, i) => i).filter((i) => !open!.has(i))) : undefined
	const reachOut = radius * g * 3 + g
	let field = new Float32Array(nx * ny)
	// Which cells are inside, row by row, from where each row's line crosses the outline.
	const isIn = new Uint8Array(nx * ny)
	for (let j = 0; j < ny; j++) {
		const y = y0 + j * g
		const xs: number[] = []
		for (let k = 0, l = ring.length - 1; k < ring.length; l = k++) {
			const a = ring[k], b = ring[l]
			if (a[1] > y !== b[1] > y) xs.push(((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0])
		}
		xs.sort((a, b) => a - b)
		for (let m = 0; m + 1 < xs.length; m += 2)
			for (let i = Math.max(0, Math.ceil((xs[m] - x0) / g)); i < nx && x0 + i * g < xs[m + 1]; i++) isIn[j * nx + i] = 1
	}
	for (let j = 0; j < ny; j++)
		for (let i = 0; i < nx; i++) {
			const p: Pt = [x0 + i * g, y0 + j * g]
			if (isIn[j * nx + i]) field[j * nx + i] = edgeDistance(ring, p, open)
			else if (openEdges && edgeDistance(ring, p, closed) < reachOut && open!.has(nearestEdge(ring, p).edge)) field[j * nx + i] = edgeDistance(ring, p, open)
		}
	for (let pass = 0; pass < 3; pass++)
		for (const [len, stride, lines, step] of [[nx, 1, ny, nx], [ny, nx, nx, 1]] as const) {
			const out = new Float32Array(nx * ny)
			// A running sum along each line (its ends held), so each cell costs the same however wide the blur.
			const at = (base: number, k: number) => field[base + Math.max(0, Math.min(len - 1, k)) * stride]
			for (let l = 0; l < lines; l++) {
				const base = l * step
				let sum = 0
				for (let m = -radius; m <= radius; m++) sum += at(base, m)
				for (let k = 0; k < len; k++) {
					out[base + k * stride] = sum / (radius * 2 + 1)
					sum += at(base, k + radius + 1) - at(base, k - radius)
				}
			}
			field = out
		}
	const smoothed = (p: Pt) => {
		const fx = Math.max(0, Math.min(nx - 1.001, (p[0] - x0) / g)), fy = Math.max(0, Math.min(ny - 1.001, (p[1] - y0) / g))
		const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j
		const at = (a: number, b: number) => field[b * nx + a]
		return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
	}
	const inset = (p: Pt) => (inside(ring, p) ? edgeDistance(ring, p, open) : 0)
	// How far in a point counts as, and which way that grows fastest: the lesser of the true distance and the
	// smoothed one, blended where they cross (a hard switch would crease the roof along a narrow part's sides), the
	// blend narrowing to nothing at the edge so the roof still comes down to the eave there.
	const blend = shape.soften / 2
	const outN = outward(ring)
	const depth = (p: Pt): { f: number; grad: Pt } => {
		// A point on the outline itself counts as inside (whichever way the crossing test falls), so an open edge's
		// points take the roof's height there, not the eave's.
		const all = nearestEdge(ring, p)
		if (all.d > 0.01 && !inside(ring, p)) return { f: 0, grad: [0, 0] }
		const near = openEdges ? nearestEdge(ring, p, open) : all
		const d = near.d
		// Which way the distance grows: away from the nearest point, or on the edge itself straight in from it.
		const gd: Pt = d > 1e-6 ? [(p[0] - near.at[0]) / d, (p[1] - near.at[1]) / d] : near.edge >= 0 ? [-outN[near.edge][0], -outN[near.edge][1]] : [0, 0]
		const s = smoothed(p)
		const k = Math.min(blend, d)
		if (k < 1e-6 || s >= d + k) return { f: d, grad: gd }
		const gs: Pt = [(smoothed([p[0] + g, p[1]]) - smoothed([p[0] - g, p[1]])) / (2 * g), (smoothed([p[0], p[1] + g]) - smoothed([p[0], p[1] - g])) / (2 * g)]
		if (d >= s + k) return { f: s, grad: gs }
		// The polynomial smooth minimum, whose gradient is the same mix of the two gradients.
		const h = 0.5 + (0.5 * (d - s)) / k
		return { f: Math.max(0, d * (1 - h) + s * h - k * h * (1 - h)), grad: [gd[0] * (1 - h) + gs[0] * h, gd[1] * (1 - h) + gs[1] * h] }
	}
	const toe = (shape.toe ?? 0) / shape.reach
	const span = Math.pow(1 + toe, shape.power) - Math.pow(toe, shape.power)
	const profile = (t: number) => (Math.pow(Math.min(1, Math.max(0, t)) + toe, shape.power) - Math.pow(toe, shape.power)) / span
	const cache = new Map<number, { h: number; n: V3 }>()
	const sample = (p: Pt) => {
		const key = keyOf(p)
		let got = cache.get(key)
		if (!got) {
			const { f, grad } = depth(p)
			const t = f / shape.reach
			let h: number, k: number
			if (shape.curve) {
				const [up, slope] = shape.curve(f)
				;(h = shape.eave + up), (k = slope)
			} else {
				h = shape.eave + shape.rise * profile(t)
				// The slope: the profile's steepness there (held finite right at the edge) along the depth's gradient.
				k = t >= 1 ? 0 : ((shape.rise / shape.reach) * shape.power * Math.pow(Math.max(toe > 0 ? 0 : 0.02, t) + toe, shape.power - 1)) / span
			}
			let hx = k * grad[0], hy = k * grad[1]
			if (shape.lift) {
				const [up, gx, gy] = shape.lift(p)
				;(h += up), (hx += gx), (hy += gy)
			}
			const L = Math.hypot(hx, 1, hy)
			got = { h, n: [-hx / L, 1 / L, -hy / L] }
			cache.set(key, got)
		}
		return got
	}
	return { height: (p) => sample(p).h, normal: (p) => sample(p).n, inset }
}

/** How near a cut a point counts as on it (so no cut leaves a sliver, whose own facing is no guide to the roof's). */
const SNAP = 0.1

/** Clips a polygon to the side of an axis-aligned line where `side` holds, putting cut points exactly on the line. */
function clipAxis(poly: Pt[], axis: 0 | 1, at: number, keepAbove: boolean): Pt[] {
	const out: Pt[] = []
	// A point all but on the line counts as on it, so the cut leaves no sliver beside it.
	const ok = (p: Pt) => Math.abs(p[axis] - at) < SNAP || (keepAbove ? p[axis] >= at : p[axis] <= at)
	for (let i = 0; i < poly.length; i++) {
		const p = poly[i], q = poly[(i + 1) % poly.length]
		if (ok(p)) out.push(p)
		if (ok(p) !== ok(q) && Math.abs(p[axis] - at) >= SNAP && Math.abs(q[axis] - at) >= SNAP) {
			const t = (at - p[axis]) / (q[axis] - p[axis])
			const o = 1 - axis
			const c: Pt = [0, 0]
			c[axis] = at
			c[o] = p[o] + (q[o] - p[o]) * t
			out.push(c)
		}
	}
	return out
}

/** Colours laid on a roof. */
export interface ShellPaint {
	/** The roof's colour at a triangle's middle, given which side of each field's zero line the triangle is on
	 * (inside[k]: field k is positive there). */
	color: (p: Pt, inside: boolean[]) => string
	/** Straight lines (the points p where n·p = c) that the roof is cut along as well, so that `color` can change
	 * exactly there and not in steps from one triangle to the next. */
	cuts?: { n: Pt; c: number }[]
	/** Fields over the roof, roughly in metres: the roof is cut along each one's zero line too, so a colour's edge
	 * can follow a curve exactly. */
	fields?: ((p: Pt) => number)[]
	/** The fields' zero lines are drawn into this, as fine lines a hair above the roof. */
	lines?: number[]
}

/** Splits a convex polygon by the line n·p = c into the parts either side of it (one, if it does not cross). */
function splitBy(poly: Pt[], n: Pt, c: number): Pt[][] {
	const d = poly.map((p) => {
		const x = p[0] * n[0] + p[1] * n[1] - c
		return Math.abs(x) < SNAP ? 0 : x
	})
	if (d.every((x) => x >= 0) || d.every((x) => x <= 0)) return [poly]
	const a: Pt[] = [], b: Pt[] = []
	for (let i = 0; i < poly.length; i++) {
		const j = (i + 1) % poly.length
		const [p, q, dp, dq] = [poly[i], poly[j], d[i], d[j]]
		if (dp >= 0) a.push(p)
		if (dp <= 0) b.push(p)
		if ((dp > 0 && dq < 0) || (dp < 0 && dq > 0)) {
			const t = dp / (dp - dq)
			const x: Pt = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
			a.push(x)
			b.push(x)
		}
	}
	return [a, b]
}

/** How thin a triangle may be, metres across its longest side, before it is a sliver: so thin that the roof's
 * own curve across its length tilts it well off the roof's facing there, which its inked creases would show. */
const SLIVER = 0.2

/** The least height of a triangle over its longest side. */
function thinness(a: Pt, b: Pt, c: Pt) {
	const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2
	const longest = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1]), Math.hypot(a[0] - c[0], a[1] - c[1]))
	return (2 * area) / (longest || 1)
}

/** Cuts a convex polygon into triangles: fanned from its first corner, or, where that would leave a sliver (beside a
 * very short side) and fanning from its middle would not, from its middle. */
function fan(poly: Pt[], tri: (a: Pt, b: Pt, c: Pt) => void) {
	let corner = Infinity
	for (let m = 1; m < poly.length - 1; m++) corner = Math.min(corner, thinness(poly[0], poly[m], poly[m + 1]))
	const c: Pt = [poly.reduce((s, p) => s + p[0], 0) / poly.length, poly.reduce((s, p) => s + p[1], 0) / poly.length]
	let middle = Infinity
	if (corner < SLIVER && poly.length > 3) for (let m = 0; m < poly.length; m++) middle = Math.min(middle, thinness(c, poly[m], poly[(m + 1) % poly.length]))
	if (middle === Infinity || middle <= corner) for (let m = 1; m < poly.length - 1; m++) tri(poly[0], poly[m], poly[m + 1])
	else for (let m = 0; m < poly.length; m++) tri(c, poly[m], poly[(m + 1) % poly.length])
}

/** The polygon without repeated points (which a cut through a corner leaves), or null if nothing is left of it. */
function clean(poly: Pt[]): Pt[] | null {
	const out = poly.filter((p, n) => {
		const q = poly[(n + 1) % poly.length]
		return Math.abs(p[0] - q[0]) > 1e-6 || Math.abs(p[1] - q[1]) > 1e-6
	})
	return out.length < 3 || Math.abs(ringArea(out)) < 1e-4 ? null : out
}

/**
 * Writes the shell's roof over `ring` into `b`, fine enough to follow its curve, in `paint`'s colours. The outline is
 * cut into triangles first, and each of those into the cells of a grid `cell` metres across: a triangle and a cell
 * are both convex, so each piece is one convex polygon, and neighbouring pieces meet at the same points. (Cutting the
 * outline itself by each cell would leave a cell that the outline crosses twice as one polygon joined along the
 * cell's side, whose triangles reach outside the outline.) Then the pieces are cut along the paint's lines, and
 * each triangle across each field's zero line along that line, so a colour's edge follows it exactly.
 */
export function buildShell(b: Builder, ring: Pt[], shell: Shell, cell: number, paint: ShellPaint) {
	const v = (p: Pt): V3 => [p[0], shell.height(p), p[1]]
	const put = (a: Pt, c: Pt, d: Pt, color: string) => b.triSmooth(v(a), v(c), v(d), shell.normal(a), shell.normal(c), shell.normal(d), color)
	const middle = (...ps: Pt[]): Pt => [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length]
	// A field at a point, kept off zero so that no cut comes within a few centimetres of a corner (which would
	// leave a sliver, whose own facing is no guide to the roof's).
	const fields = paint.fields ?? []
	const values = fields.map(() => new Map<number, number>())
	const field = (k: number, p: Pt) => {
		const key = keyOf(p)
		let f = values[k].get(key)
		if (f === undefined) {
			f = fields[k](p)
			f = f >= 0 ? Math.max(f, 0.2) : Math.min(f, -0.2)
			values[k].set(key, f)
		}
		return f
	}
	// Where the field crosses zero between two points, worked out the same way from either end.
	const cross = (p: Pt, q: Pt, fp: number, fq: number): Pt => {
		if (p[0] > q[0] || (p[0] === q[0] && p[1] > q[1])) [p, q, fp, fq] = [q, p, fq, fp]
		const t = fp / (fp - fq)
		return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
	}
	// A triangle cut along each field's zero line in turn, its pieces coloured by which sides they are on.
	const split = (a: Pt, c: Pt, d: Pt, sides: boolean[]) => {
		const k = sides.length
		if (k === fields.length) return put(a, c, d, paint.color(middle(a, c, d), sides))
		const P = [a, c, d], F = P.map((p) => field(k, p)), In = F.map((f) => f >= 0)
		if (In[0] === In[1] && In[1] === In[2]) return split(a, c, d, [...sides, In[0]])
		// The corner alone on its side, and where the zero line crosses its two sides.
		const j = In[0] === In[1] ? 2 : In[0] === In[2] ? 1 : 0
		const [p0, p1, p2] = [P[j], P[(j + 1) % 3], P[(j + 2) % 3]]
		const [f0, f1, f2] = [F[j], F[(j + 1) % 3], F[(j + 2) % 3]]
		const x1 = cross(p0, p1, f0, f1), x2 = cross(p0, p2, f0, f2)
		split(p0, x1, x2, [...sides, In[j]])
		const rest = [...sides, !In[j]]
		if (Math.min(thinness(x1, p1, p2), thinness(x1, p2, x2)) >= Math.min(thinness(x1, p1, x2), thinness(p1, p2, x2))) {
			split(x1, p1, p2, rest)
			split(x1, p2, x2, rest)
		} else {
			split(x1, p1, x2, rest)
			split(p1, p2, x2, rest)
		}
		if (paint.lines) paint.lines.push(x1[0], shell.height(x1) + 0.08, x1[1], x2[0], shell.height(x2) + 0.08, x2[1])
	}
	const tri = (a: Pt, c: Pt, d: Pt) => split(a, c, d, [])
	const contour = ring.map((p) => new THREE.Vector2(p[0], p[1]))
	for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, [])) {
		const t: Pt[] = [ring[i], ring[j], ring[k]]
		const cx0 = Math.floor(Math.min(t[0][0], t[1][0], t[2][0]) / cell), cx1 = Math.floor(Math.max(t[0][0], t[1][0], t[2][0]) / cell)
		const cy0 = Math.floor(Math.min(t[0][1], t[1][1], t[2][1]) / cell), cy1 = Math.floor(Math.max(t[0][1], t[1][1], t[2][1]) / cell)
		for (let cy = cy0; cy <= cy1; cy++)
			for (let cx = cx0; cx <= cx1; cx++) {
				let poly = clipAxis(t, 0, cx * cell, true)
				if (poly.length >= 3) poly = clipAxis(poly, 0, (cx + 1) * cell, false)
				if (poly.length >= 3) poly = clipAxis(poly, 1, cy * cell, true)
				if (poly.length >= 3) poly = clipAxis(poly, 1, (cy + 1) * cell, false)
				const first = clean(poly)
				if (!first) continue
				let pieces = [first]
				for (const { n, c } of paint.cuts ?? []) {
					// Most cuts miss most pieces: look before cutting.
					let lo = Infinity, hi = -Infinity
					for (const piece of pieces) for (const p of piece) {
						const d = p[0] * n[0] + p[1] * n[1] - c
						lo = Math.min(lo, d)
						hi = Math.max(hi, d)
					}
					if (lo > -SNAP || hi < SNAP) continue
					const next: Pt[][] = []
					for (const piece of pieces) for (const part of splitBy(piece, n, c)) {
						const ok = clean(part)
						if (ok) next.push(ok)
					}
					pieces = next
				}
				for (const piece of pieces) fan(piece, tri)
			}
	}
}
