// Paints one tile of the ground: the land, the airfield and its markings, the car parks, and the soft shadows the
// buildings (built in 3D by buildings.ts) throw on it. Everything is drawn in metres (the tile's transform does the
// scaling), in the bright, inked palette of an illustrated airport (references/icn_bird_view.png): pale grey
// concrete, light cool asphalt, fresh green grass, every edge traced in a thin blue-grey ink line.
import { type Feature, pathOf, ringArea, SHADOW } from './map-data.ts'
import { angleToTrack } from './geo.ts'
import { BAY, BAY_DEPTH, CAR_LENGTH, CAR_WIDTH, carIn, eachBay, hash, occupancyOf } from './parking.ts'

export const COLORS = {
	sea: '#8cbfd6',
	land: '#d3d0bc',
	settled: '#d6d3c7',
	construction: '#d2cab2',
	grass: '#9fb96f',
	park: '#98b766',
	golf: '#a3c06c',
	pitch: '#93b866',
	farmland: '#b7b67c',
	scrub: '#93a066',
	wood: '#6f8a55',
	sand: '#e2dbc4',
	rock: '#bbb8ad',
	water: '#8fc2d8',
	tidal: '#b7c7c1',
	apron: '#dcd8ca',
	taxiway: '#9a9f9a',
	shoulder: '#cfcbbb',
	runway: '#8a908c',
	runwayShoulder: '#c4c0b0',
	marking: '#fbfbf6',
	yellow: '#e3bd47',
	road: '#9ba09e',
	parking: '#a9aba7',
	aisle: '#999c99',
	rail: '#938f88',
	deck: '#b8bab6',
	/** The ink every edge is traced in, as in the illustration. */
	ink: '#40525c',
}

/** The ink round grass and water, lighter than the pavement's: their edges are softer in the illustration. */
const INK_SOFT = 'rgb(64 82 92 / 0.45)'

// ─── Textures ───────────────────────────────────────────────────────────────────────────────────────────────────
// Each is a 256 px square drawn once, laid in world space so tiles meet seamlessly; one texture pixel is one CSS
// pixel at the tile's own zoom, so the grain stays fine however far out the map is.

function random(seed: number) {
	return () => {
		seed = (seed * 1664525 + 1013904223) >>> 0
		return seed / 4294967296
	}
}

function makeTexture(base: string, draw: (ctx: CanvasRenderingContext2D, r: () => number) => void, seed: number) {
	const c = document.createElement('canvas')
	c.width = c.height = 256
	const ctx = c.getContext('2d')!
	ctx.fillStyle = base
	ctx.fillRect(0, 0, 256, 256)
	draw(ctx, random(seed))
	return c
}

/** Dots of the given colours, wrapped at the edges so the texture tiles. */
function speckle(ctx: CanvasRenderingContext2D, r: () => number, colors: string[], count: number, size: [number, number]) {
	for (let i = 0; i < count; i++) {
		ctx.fillStyle = colors[Math.floor(r() * colors.length)]
		const s = size[0] + r() * (size[1] - size[0])
		const x = r() * 256
		const y = r() * 256
		// The copies one texture-width up and left catch a dot that runs over the edge; the rest fall off the canvas.
		for (const dx of [0, -256]) for (const dy of [0, -256]) ctx.fillRect(x + dx, y + dy, s, s)
	}
}

function blobs(ctx: CanvasRenderingContext2D, r: () => number, color: string, count: number, radius: [number, number], alpha: number) {
	ctx.globalAlpha = alpha
	ctx.fillStyle = color
	for (let i = 0; i < count; i++) {
		const x = r() * 256
		const y = r() * 256
		const rad = radius[0] + r() * (radius[1] - radius[0])
		for (const dx of [-256, 0, 256])
			for (const dy of [-256, 0, 256]) {
				ctx.beginPath()
				ctx.ellipse(x + dx, y + dy, rad, rad * (0.6 + r() * 0.4), r() * Math.PI, 0, Math.PI * 2)
				ctx.fill()
			}
	}
	ctx.globalAlpha = 1
}

let textures: Record<string, HTMLCanvasElement> | null = null
function tex() {
	textures ??= {
		// Flat washes with only a hint of grain, as an illustration is painted, not a photograph.
		land: makeTexture(COLORS.land, (c, r) => { blobs(c, r, '#c9c6af', 16, [12, 30], 0.3); speckle(c, r, ['#cdcab5', '#dad7c5'], 900, [1, 1.5]) }, 1),
		settled: makeTexture(COLORS.settled, (c, r) => speckle(c, r, ['#d0cdc0', '#dcd9ce'], 700, [1, 1.4]), 2),
		grass: makeTexture(COLORS.grass, (c, r) => {
			blobs(c, r, '#adc67f', 12, [14, 34], 0.35)
			blobs(c, r, '#8fac64', 10, [10, 26], 0.3)
			speckle(c, r, ['#97b169', '#a8c179'], 1400, [1, 1.6])
		}, 3),
		park: makeTexture(COLORS.park, (c, r) => speckle(c, r, ['#90af60', '#a3c072'], 1400, [1, 1.6]), 4),
		farmland: makeTexture(COLORS.farmland, (c, r) => {
			c.globalAlpha = 0.18
			c.fillStyle = '#9a9b62'
			for (let y = 0; y < 256; y += 4) c.fillRect(0, y, 256, 1.5)
			c.globalAlpha = 1
			speckle(c, r, ['#aeae74', '#c0bf86'], 900, [1, 1.4])
		}, 5),
		scrub: makeTexture(COLORS.scrub, (c, r) => { blobs(c, r, '#7d8c56', 60, [2, 4], 0.6); speckle(c, r, ['#8a985f', '#a0ad72'], 1200, [1, 1.6]) }, 6),
		wood: makeTexture(COLORS.wood, (c, r) => {
			// Tree crowns, as an illustrator draws them: a round crown in a fresh green, its lit cap, and an ink rim.
			for (let i = 0; i < 420; i++) {
				const x = r() * 256
				const y = r() * 256
				const rad = 2.4 + r() * 2.4
				const tone = r() < 0.5 ? '#7f9c5e' : '#88a665'
				for (const dx of [-256, 0, 256])
					for (const dy of [-256, 0, 256]) {
						c.fillStyle = '#4f6748'
						c.beginPath(); c.arc(x + dx + 0.7, y + dy + 0.7, rad, 0, Math.PI * 2); c.fill()
						c.fillStyle = tone
						c.beginPath(); c.arc(x + dx, y + dy, rad * 0.88, 0, Math.PI * 2); c.fill()
						c.fillStyle = '#a3bf7c'
						c.beginPath(); c.arc(x + dx - rad * 0.3, y + dy - rad * 0.3, rad * 0.38, 0, Math.PI * 2); c.fill()
					}
			}
		}, 7),
		tidal: makeTexture(COLORS.tidal, (c, r) => {
			c.strokeStyle = '#a8bab4'
			c.lineWidth = 1
			for (let i = 0; i < 70; i++) {
				const x = r() * 256
				const y = r() * 256
				c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + 10, y - 3, x + 20, y + 3, x + 34, y); c.stroke()
			}
			speckle(c, r, ['#adbfb9', '#c2d1cc'], 900, [1, 1.4])
		}, 8),
		apron: makeTexture(COLORS.apron, (c, r) => { blobs(c, r, '#d3cfc0', 10, [16, 36], 0.3); speckle(c, r, ['#d6d2c3', '#e2ded1'], 700, [1, 1.3]) }, 9),
		runway: makeTexture(COLORS.runway, (c, r) => speckle(c, r, ['#858b87', '#8f9591'], 1200, [1, 1.4]), 10),
		taxiway: makeTexture(COLORS.taxiway, (c, r) => speckle(c, r, ['#959a95', '#9fa49f'], 1000, [1, 1.4]), 11),
		sand: makeTexture(COLORS.sand, (c, r) => speckle(c, r, ['#dbd3ba', '#e9e2cd'], 1000, [1, 1.4]), 12),
	}
	return textures
}

function pattern(ctx: CanvasRenderingContext2D, name: string, scale: number) {
	const p = ctx.createPattern(tex()[name], 'repeat')!
	p.setTransform(new DOMMatrix([1 / scale, 0, 0, 1 / scale, 0, 0]))
	return p
}

// ─── Helpers ────────────────────────────────────────────────────────────────────────────────────────────────────

function strokeLines(ctx: CanvasRenderingContext2D, list: Feature[], style: string | CanvasPattern, width: (f: Feature) => number, cap: CanvasLineCap = 'round') {
	ctx.strokeStyle = style
	ctx.lineCap = cap
	ctx.lineJoin = 'round'
	for (const f of list) {
		ctx.lineWidth = width(f)
		ctx.stroke(pathOf(f))
	}
}

function fillAll(ctx: CanvasRenderingContext2D, list: Feature[], style: string | CanvasPattern) {
	ctx.fillStyle = style
	for (const f of list) ctx.fill(pathOf(f), 'evenodd')
}

// ─── Runways ────────────────────────────────────────────────────────────────────────────────────────────────────

/** The designator painted at the start of a runway end, from "15L/33R" and the direction it is landed in. */
function designators(f: Feature, angle: number): [string, string] {
	const parts = (f.ref ?? '').split('/')
	if (parts.length !== 2) return ['', '']
	// Korea's magnetic variation is about 8° west: a runway's number is its magnetic heading over ten.
	const magnetic = (angleToTrack(angle) + 8 + 360) % 360
	const n = parseInt(parts[0], 10)
	const diff = Math.abs(((n * 10 - magnetic + 540) % 360) - 180)
	return diff < 90 ? [parts[0], parts[1]] : [parts[1], parts[0]]
}

/** Threshold, designator, touchdown and aiming point markings of one runway end, drawn with x into the runway. */
function runwayEnd(ctx: CanvasRenderingContext2D, w: number, length: number, label: string, scale: number) {
	const keys = w >= 60 ? 8 : w >= 45 ? 6 : w >= 30 ? 4 : 2
	for (let i = 0; i < keys; i++) {
		const y = 1.8 + i * 3.6
		ctx.fillRect(6, y, 30, 1.8)
		ctx.fillRect(6, -y - 1.8, 30, 1.8)
	}
	if (length < 800) return
	if (scale >= 0.35 && label) {
		const m = /^(\d+)([LRC]?)$/.exec(label)
		if (m) {
			ctx.save()
			ctx.font = '700 11px "Pretendard Variable", Pretendard, system-ui, sans-serif'
			ctx.textAlign = 'center'
			ctx.textBaseline = 'middle'
			ctx.translate(m[2] ? 72 : 56, 0)
			ctx.rotate(Math.PI / 2)
			ctx.scale(1, 1.6) // runway figures are drawn tall, to read from an approach
			ctx.fillText(m[1], 0, 0)
			ctx.restore()
			if (m[2]) {
				ctx.save()
				ctx.font = '700 11px "Pretendard Variable", Pretendard, system-ui, sans-serif'
				ctx.textAlign = 'center'
				ctx.textBaseline = 'middle'
				ctx.translate(50, 0)
				ctx.rotate(Math.PI / 2)
				ctx.scale(1, 1.6)
				ctx.fillText(m[2], 0, 0)
				ctx.restore()
			}
		}
	}
	// Aiming point, then the touchdown zone's bars.
	ctx.fillRect(400, 9, 60, 9)
	ctx.fillRect(400, -18, 60, 9)
	for (const [at, n] of [[150, 3], [300, 3], [600, 2], [750, 2], [900, 1]]) {
		for (let k = 0; k < n; k++) {
			const y = 9 + k * 3.3
			ctx.fillRect(at, y, 22.5, 1.8)
			ctx.fillRect(at, -y - 1.8, 22.5, 1.8)
		}
	}
}

function paintRunwayMarkings(ctx: CanvasRenderingContext2D, f: Feature, scale: number) {
	const g: number[] = f.g
	const ax = g[0], ay = g[1], bx = g[g.length - 2], by = g[g.length - 1]
	const length = Math.hypot(bx - ax, by - ay)
	const angle = Math.atan2(by - ay, bx - ax)
	const w = f.w ?? 45
	const [atA, atB] = designators(f, angle)
	ctx.fillStyle = COLORS.marking
	for (const [x, y, a, label] of [[ax, ay, angle, atA], [bx, by, angle + Math.PI, atB]] as const) {
		ctx.save()
		ctx.translate(x, y)
		ctx.rotate(a)
		runwayEnd(ctx, w, length, label, scale)
		ctx.restore()
	}
	// Side stripes along both edges and the dashed centreline.
	ctx.save()
	ctx.translate(ax, ay)
	ctx.rotate(angle)
	ctx.fillRect(0, w / 2 - 1.6, length, 0.9)
	ctx.fillRect(0, -w / 2 + 0.7, length, 0.9)
	for (let x = 90; x < length - 120; x += 50) ctx.fillRect(x, -0.45, 30, 0.9)
	ctx.restore()
}

// ─── Buildings ──────────────────────────────────────────────────────────────────────────────────────────────────

const ROOFS = ['#e6e9e6', '#dfe3e2', '#eef0ec', '#d6dcdc', '#e5e6df', '#dadfdf']

export function roofColor(f: Feature) {
	if (f.kind === 'terminal') return '#dbe6ea'
	if (f.kind === 'hangar') return '#cfd8dc'
	const r = hash((f.id ?? 0) + f.i * 7919)
	if (r < 0.06) return '#b9cfdc'
	if (r < 0.1) return '#a9c3b4'
	return ROOFS[Math.floor(r * 1000) % ROOFS.length]
}

function shadowPath(f: Feature): Path2D {
	const h = f.h ?? 9
	const sx = h * SHADOW[0]
	const sy = h * SHADOW[1]
	const p = new Path2D()
	const r: number[] = f.g[0]
	// Every piece wound the same way, so their union fills under the nonzero rule.
	const add = (pts: number[]) => {
		const ccw = ringArea(pts) < 0
		const n = pts.length / 2
		p.moveTo(pts[ccw ? 0 : pts.length - 2], pts[ccw ? 1 : pts.length - 1])
		for (let k = 1; k < n; k++) {
			const i = ccw ? k * 2 : pts.length - 2 - k * 2
			p.lineTo(pts[i], pts[i + 1])
		}
		p.closePath()
	}
	add(r)
	const moved = r.map((v, i) => (i % 2 ? v + sy : v + sx))
	add(moved)
	for (let i = 0; i < r.length - 2; i += 2) add([r[i], r[i + 1], r[i + 2], r[i + 3], r[i + 2] + sx, r[i + 3] + sy, r[i] + sx, r[i + 1] + sy, r[i], r[i + 1]])
	return p
}

// ─── Car parks ──────────────────────────────────────────────────────────────────────────────────────────────────

/** Bay lines along both sides of each aisle, and a car in a bay as often as the lot's group is full. */
function paintBays(ctx: CanvasRenderingContext2D, aisles: Feature[], scale: number, px: number) {
	const ticks = new Path2D()
	const shadows = new Path2D()
	const cars = new Map<string, Path2D>()
	const hl = CAR_LENGTH / 2, hw = CAR_WIDTH / 2
	// Close in, where the 3D cars stand over these, each throws a shadow (a car is about a metre and a half tall).
	const sx = 1.5 * SHADOW[0], sy = 1.5 * SHADOW[1]
	for (const f of aisles) {
		const full = occupancyOf(f.lot?.group)
		const half = (f.w ?? 6) / 2
		eachBay(f, (x, y, ux, uy, nx, ny, n, side) => {
			if (scale >= 0.7) {
				const tx = x - ux * (BAY / 2), ty = y - uy * (BAY / 2)
				ticks.moveTo(tx + nx * half, ty + ny * half)
				ticks.lineTo(tx + nx * (half + BAY_DEPTH), ty + ny * (half + BAY_DEPTH))
			}
			if (full === undefined) return
			const c = carIn(f, full, x, y, ux, uy, nx, ny, n, side)
			if (!c) return
			// Its corners, always wound the same way, so overlapping shadows fill once.
			const s = side > 0 ? 1 : -1
			const k = [
				[c.x + nx * hl + ux * hw * s, c.y + ny * hl + uy * hw * s],
				[c.x - nx * hl + ux * hw * s, c.y - ny * hl + uy * hw * s],
				[c.x - nx * hl - ux * hw * s, c.y - ny * hl - uy * hw * s],
				[c.x + nx * hl - ux * hw * s, c.y + ny * hl - uy * hw * s],
			]
			const p = cars.get(c.color) ?? new Path2D()
			p.moveTo(k[0][0], k[0][1])
			for (let i = 1; i < 4; i++) p.lineTo(k[i][0], k[i][1])
			p.closePath()
			cars.set(c.color, p)
			if (scale >= 1) {
				shadows.moveTo(k[0][0] + sx, k[0][1] + sy)
				for (let i = 1; i < 4; i++) shadows.lineTo(k[i][0] + sx, k[i][1] + sy)
				shadows.closePath()
			}
		})
	}
	if (scale >= 0.7) {
		ctx.strokeStyle = 'rgb(255 255 255 / 0.7)'
		ctx.lineWidth = Math.max(0.15, px)
		ctx.lineCap = 'butt'
		ctx.stroke(ticks)
	}
	if (scale >= 1) {
		ctx.fillStyle = 'rgb(40 58 72 / 0.28)'
		ctx.fill(shadows)
	}
	for (const [color, p] of cars) {
		ctx.fillStyle = color
		ctx.fill(p)
	}
	if (cars.size && scale >= 1.2) {
		ctx.strokeStyle = 'rgb(30 30 40 / 0.25)'
		ctx.lineWidth = px
		for (const p of cars.values()) ctx.stroke(p)
	}
}

// ─── The tile ───────────────────────────────────────────────────────────────────────────────────────────────────

export interface TileJob {
	ctx: CanvasRenderingContext2D
	/** A scratch canvas as big as the tile, for shadows. */
	scratch: CanvasRenderingContext2D
	features: Feature[]
	/** CSS pixels per metre. */
	scale: number
	/** Device pixels per CSS pixel. */
	dpr: number
	/** The tile's world rectangle. */
	x0: number
	y0: number
	size: number
}

export function paintTile(job: TileJob) {
	const { ctx, features, scale, dpr, x0, y0, size } = job
	const k = scale * dpr
	const px = 1 / k // one device pixel, in metres
	const by: Record<string, Feature[]> = {}
	for (const f of features) (by[f.k] ??= []).push(f)
	const list = (...kinds: string[]) => kinds.flatMap((kind) => by[kind] ?? []).sort((a, b) => a.i - b.i)
	const minArea = (2 / scale) ** 2 // skip polygons smaller than a couple of pixels

	ctx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k)
	ctx.fillStyle = COLORS.sea
	ctx.fillRect(x0, y0, size, size)

	fillAll(ctx, list('land'), pattern(ctx, 'land', scale))
	fillAll(ctx, list('residential', 'industrial', 'cemetery'), pattern(ctx, 'settled', scale))
	fillAll(ctx, list('construction'), COLORS.construction)
	// Ground cover in the order it was mapped, each with its own texture.
	for (const f of list('farmland', 'grass', 'park', 'golf', 'scrub', 'sand', 'rock', 'pitch', 'wood')) {
		if ((f.area ?? 0) < minArea) continue
		const t = f.k === 'golf' ? COLORS.golf : f.k === 'pitch' ? COLORS.pitch : f.k === 'rock' ? COLORS.rock : pattern(ctx, f.k === 'park' ? 'park' : f.k, scale)
		ctx.fillStyle = t
		ctx.fill(pathOf(f), 'evenodd')
	}
	fillAll(ctx, list('wetland'), COLORS.tidal)
	fillAll(ctx, list('tidal'), pattern(ctx, 'tidal', scale))
	fillAll(ctx, list('water'), COLORS.water)

	// The ink: one CSS pixel wide however near the camera, as an illustrator's pen keeps its weight. Grass and woods
	// are traced round; the pavement laid over them later is traced round as a whole (below), so where it meets the
	// grass there is one line, not two.
	const ink = Math.max(px, px * dpr * 0.9)
	ctx.strokeStyle = INK_SOFT
	ctx.lineWidth = ink
	ctx.lineJoin = 'round'
	for (const f of list('grass', 'park', 'golf', 'pitch', 'wood', 'scrub', 'farmland')) if ((f.area ?? 0) >= minArea * 4) ctx.stroke(pathOf(f))
	strokeLines(ctx, list('water'), INK_SOFT, () => ink)

	// Car parks: asphalt, aisles, and bays along the aisles, with as many cars in them as the feed says are parked.
	const parks = list('parking').filter((f) => (f.area ?? 0) >= minArea)
	fillAll(ctx, parks, COLORS.parking)
	const aisles = [...list('road').filter((f) => f.svc === 'parking_aisle'), ...parks.flatMap((f) => f.aisles ?? [])]
	if (scale >= 0.1) strokeLines(ctx, aisles, COLORS.aisle, (f) => f.w ?? 6, 'butt')
	if (scale >= 0.35) paintBays(ctx, aisles, scale, px)

	// Roads and railways on the ground (bridges come later, over everything below them).
	const roads = list('road').filter((f) => !f.bridge && !f.tunnel && f.svc !== 'parking_aisle' && (scale >= 0.1 || f.cls !== 'service'))
	// Roads are inked once they are wider on screen than their two lines would be.
	if (scale >= 0.25) strokeLines(ctx, roads, COLORS.ink, (f) => Math.max(f.w ?? 6, 1.1 * px * dpr) + ink * 2)
	strokeLines(ctx, roads, COLORS.road, (f) => Math.max(f.w ?? 6, 1.1 * px * dpr))
	if (scale >= 0.7) {
		ctx.setLineDash([3, 9])
		strokeLines(ctx, roads.filter((f) => (f.w ?? 0) >= 7), 'rgb(255 255 255 / 0.7)', () => 0.2, 'butt')
		ctx.setLineDash([])
	}
	const rails = list('rail')
	strokeLines(ctx, rails.filter((f) => f.cls !== 'monorail'), COLORS.rail, () => Math.max(4, px * 1.5))
	if (scale >= 0.8) {
		ctx.setLineDash([0.25, 0.6])
		strokeLines(ctx, rails.filter((f) => f.cls !== 'monorail'), '#6a625a', () => 2.6, 'butt')
		ctx.setLineDash([])
	}

	// The airfield. Taxiways first as shoulders and edge lines, so the aprons can sit over their ends.
	const taxiways = list('taxiway')
	const runways = list('runway')
	const aprons = list('apron', 'taxiway_area')
	// The pavement's outline in ink, all of it before any of it is filled: each piece's fill then covers the ink
	// inside it, and what is left is the line round their union.
	strokeLines(ctx, runways, COLORS.ink, (f) => (f.w ?? 45) + 15 + ink * 2, 'butt')
	if (scale >= 0.06) strokeLines(ctx, taxiways, COLORS.ink, (f) => (f.w ?? 23) + 9 + ink * 2)
	strokeLines(ctx, aprons, COLORS.ink, () => ink * 2)
	if (scale >= 0.06) strokeLines(ctx, taxiways, COLORS.shoulder, (f) => (f.w ?? 23) + 9)
	if (scale >= 0.2) strokeLines(ctx, taxiways, COLORS.yellow, (f) => (f.w ?? 23) + 1.2)
	fillAll(ctx, aprons, pattern(ctx, 'apron', scale))
	if (scale >= 1.6) {
		// Concrete slab joints.
		ctx.save()
		ctx.strokeStyle = 'rgb(120 100 70 / 0.12)'
		ctx.lineWidth = px
		for (const f of list('apron')) {
			ctx.save()
			ctx.clip(pathOf(f), 'evenodd')
			ctx.beginPath()
			const sx = Math.max(f.box[0], x0), ex = Math.min(f.box[2], x0 + size)
			const sy = Math.max(f.box[1], y0), ey = Math.min(f.box[3], y0 + size)
			for (let x = Math.floor(sx / 7.5) * 7.5; x < ex; x += 7.5) { ctx.moveTo(x, sy); ctx.lineTo(x, ey) }
			for (let y = Math.floor(sy / 7.5) * 7.5; y < ey; y += 7.5) { ctx.moveTo(sx, y); ctx.lineTo(ex, y) }
			ctx.stroke()
			ctx.restore()
		}
		ctx.restore()
	}
	fillAll(ctx, list('helipad'), COLORS.taxiway)
	strokeLines(ctx, taxiways, pattern(ctx, 'taxiway', scale), (f) => f.w ?? 23)
	strokeLines(ctx, list('stopway'), '#85857f', (f) => f.w ?? 60, 'butt')

	strokeLines(ctx, runways, COLORS.runwayShoulder, (f) => (f.w ?? 45) + 15, 'butt')
	strokeLines(ctx, runways, pattern(ctx, 'runway', scale), (f) => f.w ?? 45, 'butt')
	if (scale >= 0.12) for (const f of runways) paintRunwayMarkings(ctx, f, scale)

	// Painted lines: taxiway centrelines, apron taxilanes, stop bars and stand lead-ins.
	if (scale >= 0.3) {
		const w = Math.max(0.45, 0.9 * px * dpr * 0.6)
		strokeLines(ctx, [...taxiways, ...list('taxilane')], COLORS.yellow, () => w)
		strokeLines(ctx, list('holding'), COLORS.yellow, () => 1.4, 'butt')
	}
	if (scale >= 0.6) strokeLines(ctx, list('stand_line'), COLORS.yellow, () => Math.max(0.3, px * 1.2))

	fillAll(ctx, list('deck'), COLORS.deck)
	const bridges = list('road').filter((f) => f.bridge && !f.raised)
	strokeLines(ctx, bridges, '#5f5f5e', (f) => Math.max((f.w ?? 6) + 1.5, 1.6 * px * dpr))
	strokeLines(ctx, bridges, COLORS.road, (f) => Math.max(f.w ?? 6, 1.1 * px * dpr))
	strokeLines(ctx, rails.filter((f) => f.cls === 'monorail'), '#cfccc4', () => Math.max(3, px * 1.5))

	// The buildings', boarding bridges' and raised roads' shadows, as one soft layer.
	const buildings = list('building').filter((f) => (f.area ?? 0) >= minArea * 0.5)
	const bridgesUp = scale >= 0.25 ? list('jet_bridge') : []
	const raised = list('raised')
	if (buildings.length || bridgesUp.length || raised.length) {
		const s = job.scratch
		s.setTransform(1, 0, 0, 1, 0, 0)
		s.clearRect(0, 0, s.canvas.width, s.canvas.height)
		s.setTransform(k, 0, 0, k, -x0 * k, -y0 * k)
		s.fillStyle = 'rgb(46 66 82)'
		for (const f of buildings) s.fill(shadowPath(f))
		// A raised road's shadow comes in two rings, cast from its surface and its underside: filled one by one,
		// so where they overlap is no hole.
		for (const f of raised)
			for (const r of f.g as number[][]) {
				const p = new Path2D()
				p.moveTo(r[0], r[1])
				for (let i = 2; i < r.length; i += 2) p.lineTo(r[i], r[i + 1])
				p.closePath()
				s.fill(p)
			}
		s.strokeStyle = 'rgb(46 66 82)'
		s.lineWidth = 3.2
		s.lineCap = 'round'
		s.save()
		s.translate(5 * SHADOW[0], 5 * SHADOW[1])
		for (const f of bridgesUp) s.stroke(pathOf(f))
		s.restore()
		ctx.save()
		ctx.setTransform(1, 0, 0, 1, 0, 0)
		ctx.globalAlpha = 0.22
		ctx.drawImage(s.canvas, 0, 0)
		ctx.restore()
	}
}
