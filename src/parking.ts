// The passenger car parks: which terminal each mapped lot serves and whether it is long stay, reserved or short
// stay, and how full each such group is by the parking feed. The ground tiles fill a lot's bays with cars in that
// proportion, so a glance at the map shows which car parks are busy. No feed, no cars: the bays are only painted.
//
// The feed names its lots like "T1 장기 P1 주차장", "T1 P5 예약주차장", "T2 단기주차장지상1층" or "T2 P1 장기주차타워".
// The map does not tell P1 from P2, so a terminal's open-air long-stay lots are taken together; the towers are
// buildings, their cars out of sight, and are left out of what the map shows (the panel lists every lot).
import type { Feature, MapData } from './map-data.ts'
import type { ParkingLot } from './types.ts'

/** A number in [0, 1) that always comes out the same for the same seed. */
export function hash(n: number) {
	n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
	n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
	return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

// ─── Bays and the cars in them ──────────────────────────────────────────────────────────────────────────────────
// The ground tiles paint them flat (paint.ts) and the 3D view stands them up close in (cars.ts): both lay them out
// here, so each car is the same, in the same bay, in both.

export const BAY = 2.5 // width
export const BAY_DEPTH = 5
export const CAR_LENGTH = 4.5
export const CAR_WIDTH = 1.84

const CAR_COLORS: [string, number][] = [['#f4f4f1', 0.3], ['#b9bcbf', 0.18], ['#6f7377', 0.14], ['#24272b', 0.2], ['#3d5f8f', 0.07], ['#a5322c', 0.06], ['#d8cdb4', 0.05]]

function carColor(r: number) {
	for (const [c, w] of CAR_COLORS) {
		if (r < w) return c
		r -= w
	}
	return CAR_COLORS[0][0]
}

export interface Car {
	/** Its middle. */
	x: number
	y: number
	/** Which way its nose points (into the bay, away from the aisle). */
	nx: number
	ny: number
	color: string
	/** For a little variety in size, 0–1. */
	r: number
}

/**
 * Each bay along both sides of an aisle: where it meets the aisle's centreline (x, y), the aisle's direction u,
 * the direction n out to that side, its number along the aisle, and the side.
 */
export function eachBay(f: Feature, fn: (x: number, y: number, ux: number, uy: number, nx: number, ny: number, n: number, side: number) => void) {
	const g: number[] = f.g
	let n = 0
	for (let i = 0; i < g.length - 2; i += 2) {
		const dx = g[i + 2] - g[i], dy = g[i + 3] - g[i + 1]
		const len = Math.hypot(dx, dy)
		if (len < BAY) continue
		const ux = dx / len, uy = dy / len
		for (let d = BAY / 2; d < len - BAY / 2; d += BAY, n++) {
			const x = g[i] + ux * d, y = g[i + 1] + uy * d
			fn(x, y, ux, uy, -uy, ux, n, 1)
			fn(x, y, ux, uy, uy, -ux, n, -1)
		}
	}
}

/** The car in a bay, if its lot is full enough to have one there: nose in, a little off the bay's middle. */
export function carIn(f: Feature, full: number, x: number, y: number, ux: number, uy: number, nx: number, ny: number, n: number, side: number): Car | null {
	const r = hash(f.i * 7919 + n * 31 + (side > 0 ? 0 : 17))
	if (r >= full) return null
	const out = (f.w ?? 6) / 2 + BAY_DEPTH / 2
	return {
		x: x + nx * out + ux * (r - 0.5) * 0.3,
		y: y + ny * out + uy * (r - 0.5) * 0.3,
		nx,
		ny,
		color: carColor(hash(f.i * 131 + n * 7 + side)),
		r: hash(f.i * 17 + n * 13 + side * 5),
	}
}

/** The aisles of the passenger lots the feed fills: those mapped, and those laid out where the map had too few. */
export function lotAisles(map: MapData): Feature[] {
	const out: Feature[] = []
	for (const f of map.features) {
		if (f.k === 'road' && f.svc === 'parking_aisle' && f.lot?.group) out.push(f)
		else if (f.k === 'parking' && f.aisles) out.push(...f.aisles)
	}
	return out
}

/** Every car the feed puts in the mapped lots. */
export function parkedCars(map: MapData): Car[] {
	const cars: Car[] = []
	for (const f of lotAisles(map)) {
		const full = occupancyOf(f.lot?.group)
		if (full === undefined) continue
		eachBay(f, (x, y, ux, uy, nx, ny, n, side) => {
			const c = carIn(f, full, x, y, ux, uy, nx, ny, n, side)
			if (c) cars.push(c)
		})
	}
	return cars
}

export type LotGroup = `T${1 | 2}-${'long' | 'reserved' | 'short'}`

/** A lot's kind from its name, on the map or in the feed. */
const kindOf = (name: string) => (/단기/.test(name) ? 'short' : /예약/.test(name) ? 'reserved' : /장기/.test(name) ? 'long' : null)

const occupancy = new Map<LotGroup, number>()

/** How full a group of lots is, 0–1, or undefined while the feed has not said. */
export const occupancyOf = (g: string | undefined) => (g ? occupancy.get(g as LotGroup) : undefined)

function inside(x: number, y: number, ring: number[]) {
	let c = false
	for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
		const xi = ring[i], yi = ring[i + 1], xj = ring[j], yj = ring[j + 1]
		if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
	}
	return c
}

const centre = (f: Feature): [number, number] => [(f.box[0] + f.box[2]) / 2, (f.box[1] + f.box[3]) / 2]

/** Labels each passenger lot with its group, and each parking aisle with the lot it runs through. */
export function classifyLots(map: MapData) {
	const terminal = (re: RegExp) => map.features.find((f) => f.k === 'building' && re.test(f.name ?? ''))
	const terminals = ([['T1', terminal(/제1여객터미널/)], ['T2', terminal(/제2여객터미널/)]] as const).filter(([, f]) => f).map(([t, f]) => [t, centre(f!)] as const)
	const lots: Feature[] = []
	for (const f of map.features) {
		if (f.k !== 'parking') continue
		const name = f.name ?? ''
		// Lots for buses, taxis, valets, staff and the like are not in the passenger feed.
		if (/버스|택시|대행|직원|화물|렌터카|렌트|오토바이|이륜|하늘정원|공영/.test(name)) continue
		// Only lots the map names as such: unnamed ones near the terminals are as often for staff or cargo.
		const type = kindOf(name)
		if (!type) continue
		const [x, y] = centre(f)
		let best: string | null = null
		let bestD = 3000
		for (const [t, [tx, ty]] of terminals) {
			const d = Math.hypot(tx - x, ty - y)
			if (d < bestD) {
				bestD = d
				best = t
			}
		}
		if (!best) continue
		f.group = `${best}-${type}`
		lots.push(f)
	}
	for (const f of map.features) {
		if (f.k !== 'road' || f.svc !== 'parking_aisle') continue
		const g: number[] = f.g
		const m = Math.floor(g.length / 4) * 2
		const x = (g[m] + g[Math.min(m + 2, g.length - 2)]) / 2
		const y = (g[m + 1] + g[Math.min(m + 3, g.length - 1)]) / 2
		f.lot = lots.find((l) => x >= l.box[0] && x <= l.box[2] && y >= l.box[1] && y <= l.box[3] && inside(x, y, l.g[0]))
	}
	for (const l of lots) fillRows(map, l)
}

/** Distance from a point to the segment a–b. */
function toSegment(x: number, y: number, ax: number, ay: number, bx: number, by: number) {
	const dx = bx - ax, dy = by - ay
	const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
	return Math.hypot(x - ax - dx * t, y - ay - dy * t)
}

function nearLine(x: number, y: number, g: number[], reach: number) {
	for (let i = 0; i < g.length - 2; i += 2) if (toSegment(x, y, g[i], g[i + 1], g[i + 2], g[i + 3]) < reach) return true
	return false
}

/**
 * Some lots are mapped with only a few of their aisles (Terminal 2's long-stay lot has bays drawn over a tenth of
 * it). Rows are laid over the rest, parallel to the mapped aisles, back to back as real ones are (a 6 m aisle with
 * 5 m bays each side), clear of the lot's edge, its driveways and the mapped aisles, so its cars fill it all.
 */
function fillRows(map: MapData, lot: Feature) {
	const ROW = 16.5 // centreline to centreline
	const CLEAR = 8.5 // from a row's centreline to the back of its bays, and a little
	const STEP = 2.5
	const ring: number[] = lot.g[0]
	const [x0, y0, x1, y1] = lot.box
	const own = map.features.filter((f) => f.k === 'road' && f.svc === 'parking_aisle' && f.lot === lot)
	const length = (g: number[]) => g.reduce((a, _, i) => (i % 2 || i + 2 >= g.length ? a : a + Math.hypot(g[i + 2] - g[i], g[i + 3] - g[i + 1])), 0)
	if ((own.reduce((a, f) => a + length(f.g), 0) * ROW) / (lot.area ?? 1) > 0.3) return

	// Which way the rows run: as the mapped aisles do (their directions averaged, ends alike), else along the
	// lot's longest side.
	let sx = 0, sy = 0
	const add = (g: number[]) => {
		for (let i = 0; i < g.length - 2; i += 2) {
			const a = Math.atan2(g[i + 3] - g[i + 1], g[i + 2] - g[i]) * 2
			const l = Math.hypot(g[i + 2] - g[i], g[i + 3] - g[i + 1])
			sx += Math.cos(a) * l
			sy += Math.sin(a) * l
		}
	}
	for (const f of own) add(f.g)
	if (!own.length) {
		let best = 0
		for (let i = 0; i < ring.length - 2; i += 2) {
			const l = Math.hypot(ring[i + 2] - ring[i], ring[i + 3] - ring[i + 1])
			if (l > best) {
				best = l
				sx = Math.cos(Math.atan2(ring[i + 3] - ring[i + 1], ring[i + 2] - ring[i]) * 2)
				sy = Math.sin(Math.atan2(ring[i + 3] - ring[i + 1], ring[i + 2] - ring[i]) * 2)
			}
		}
	}
	const a = Math.atan2(sy, sx) / 2
	const ux = Math.cos(a), uy = Math.sin(a)

	// The lot's driveways: roads crossing it that are not its aisles.
	const roads = map.query(x0, y0, x1, y1).filter((f) => f.k === 'road' && f.svc !== 'parking_aisle')
	const ok = (x: number, y: number) =>
		inside(x, y, ring) &&
		!nearLine(x, y, ring, CLEAR) &&
		!own.some((f) => nearLine(x, y, f.g, ROW - 0.5)) &&
		!roads.some((f) => nearLine(x, y, f.g, (f.w ?? 6) / 2 + CLEAR - 3))

	const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
	const reach = Math.hypot(x1 - x0, y1 - y0) / 2
	const rows: Feature[] = []
	for (let o = -reach; o <= reach; o += ROW) {
		// One row: kept where its points are clear, in runs of at least a few bays.
		let run: number[] | null = null
		let points = 0
		const flush = () => {
			if (run && points * STEP >= 10) rows.push({ k: 'road', svc: 'parking_aisle', w: 6, g: run, lot, i: 2_000_000 + lot.i * 400 + rows.length, box: lot.box })
			run = null
			points = 0
		}
		for (let t = -reach; t <= reach; t += STEP) {
			const x = cx - uy * o + ux * t, y = cy + ux * o + uy * t
			if (!ok(x, y)) {
				flush()
				continue
			}
			if (!run) run = [x, y, x, y]
			run[2] = x
			run[3] = y
			points++
		}
		flush()
	}
	if (rows.length) lot.aisles = rows
}

/** Takes the feed's lots; true when any group changed enough to repaint the map. */
export function setOccupancy(lots: ParkingLot[]): boolean {
	const sums = new Map<LotGroup, [number, number]>()
	for (const l of lots) {
		const t = /^T([12])/.exec(l.name)?.[1]
		const type = kindOf(l.name)
		if (!t || !type || l.total <= 0 || /타워/.test(l.name)) continue
		const key = `T${t}-${type}` as LotGroup
		const [p, n] = sums.get(key) ?? [0, 0]
		sums.set(key, [p + Math.min(l.parked, l.total), n + l.total])
	}
	let changed = sums.size !== occupancy.size
	for (const [k, [p, n]] of sums) {
		const r = p / n
		if (Math.abs((occupancy.get(k) ?? -1) - r) > 0.02) {
			occupancy.set(k, r)
			changed = true
		}
	}
	return changed
}
