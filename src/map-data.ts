// The airport map (public/map/icn.json, built by scripts/build-map.mjs) and a grid index over it, so a tile only
// looks at the features that reach into it.
import { orientBridges } from './bridge-plan.ts'
import { concourseParts } from './concourse-plan.ts'
import { mainTowerParts } from './control-tower-plan.ts'
import { departureRoadParts } from './departure-road-plan.ts'
import { setFrame } from './geo.ts'
import { isTerminal1Part, terminal1Parts } from './terminal1-gates.ts'
import { terminal2Parts } from './terminal2-gates.ts'

/** Where a metre of height casts its shadow on the map: the sun stands high in the upper left. */
export const SHADOW: [number, number] = [0.42, 0.22]

export interface Feature {
	k: string
	/** Polygons: rings of flat [x, y, x, y, …]. Lines: one flat array. Points: [x, y]. */
	g: any
	w?: number
	ref?: string
	h?: number
	/** How high above the ground it stands from, if not on the ground: a mast on a roof. */
	base?: number
	kind?: string
	name?: string
	cls?: string
	a?: number | null
	id?: number
	len?: number
	bridge?: number
	tunnel?: number
	/** A bridge's layer (1 for one over the ground, 2 for one over that…). */
	layer?: number
	/** Drawn in 3D up off the ground (departure-road.ts), so not painted on it. */
	raised?: boolean
	/** A service road's kind, e.g. parking_aisle. */
	svc?: string
	/** A passenger car park's group (parking.ts), e.g. T1-long. */
	group?: string
	/** The car park a parking aisle runs through. */
	lot?: Feature
	/** A car park's rows laid out here where the map has too few aisles of its own (parking.ts). */
	aisles?: Feature[]
	/** The order it was written in, which the renderer keeps within a kind. */
	i: number
	/** Everything it paints on the ground, a building's shadow included: [x0, y0, x1, y1]. */
	box: [number, number, number, number]
	path?: Path2D
	area?: number
}

export interface MapData {
	origin: { lat: number; lon: number }
	heading: number
	bounds: [number, number, number, number]
	features: Feature[]
	stands: Map<string, Feature>
	gates: Map<string, Feature>
	query(x0: number, y0: number, x1: number, y1: number): Feature[]
}

export const POLYGON_KINDS = new Set(['land', 'water', 'tidal', 'wetland', 'grass', 'wood', 'farmland', 'scrub', 'sand', 'rock', 'construction', 'residential', 'industrial', 'cemetery', 'park', 'golf', 'pitch', 'apron', 'taxiway_area', 'helipad', 'building', 'parking', 'deck', 'raised'])
const POINT_KINDS = new Set(['stand', 'gate'])

/** The half-width a line paints beyond its centre, shoulders included. */
function lineReach(f: Feature) {
	switch (f.k) {
		case 'runway': return (f.w ?? 45) / 2 + 12
		case 'taxiway': return (f.w ?? 23) / 2 + 8
		case 'stopway': return (f.w ?? 60) / 2 + 4
		case 'road': return (f.w ?? 6) / 2 + (f.svc === 'parking_aisle' ? 6 : 2)
		case 'jet_bridge': return 8
		default: return 4
	}
}

function bboxOf(f: Feature): [number, number, number, number] {
	let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
	const rings: number[][] = POLYGON_KINDS.has(f.k) ? f.g : POINT_KINDS.has(f.k) ? [f.g] : [f.g]
	for (const r of rings)
		for (let i = 0; i < r.length; i += 2) {
			if (r[i] < x0) x0 = r[i]
			if (r[i] > x1) x1 = r[i]
			if (r[i + 1] < y0) y0 = r[i + 1]
			if (r[i + 1] > y1) y1 = r[i + 1]
		}
	if (f.k === 'building') {
		const h = f.h ?? 9
		x1 += h * SHADOW[0]
		y1 += h * SHADOW[1]
	} else if (!POLYGON_KINDS.has(f.k)) {
		const r = POINT_KINDS.has(f.k) ? 40 : lineReach(f)
		x0 -= r
		y0 -= r
		x1 += r
		y1 += r
	}
	return [x0, y0, x1, y1]
}

export function ringArea(r: number[]) {
	let a = 0
	for (let i = 0; i < r.length - 2; i += 2) a += r[i] * r[i + 3] - r[i + 2] * r[i + 1]
	return a / 2
}

const CELL = 400

export async function loadMap(url: string): Promise<MapData> {
	const res = await fetch(url)
	if (!res.ok) throw new Error(`map: HTTP ${res.status}`)
	const raw = await res.json()
	setFrame(raw.origin, raw.heading)

	const features: Feature[] = raw.features.map((f: Feature, i: number) => {
		f.i = i
		f.box = bboxOf(f)
		if (POLYGON_KINDS.has(f.k)) f.area = Math.abs(ringArea(f.g[0]))
		return f
	})
	// What the map lacks: around the concourse its gates' fixed links and boarding bridges and the apron control
	// tower, made from its outline and gates; Terminal 1's fixed links, out to its boarding bridges; the stands, lead-in lines, fixed links and boarding bridges at Terminal
	// 2's gates round the landside; and the main control tower with its annexes. They are drawn and shadowed like the
	// rest. And the departure road at Terminal 1, raised off the ground: its shadows.
	for (const part of [...concourseParts(features), ...terminal1Parts(features), ...terminal2Parts(features), ...mainTowerParts(), ...departureRoadParts(features, SHADOW)]) {
		const f = part as Feature
		f.i = features.length
		f.box = bboxOf(f)
		if (POLYGON_KINDS.has(f.k)) f.area = Math.abs(ringArea(f.g[0]))
		features.push(f)
	}
	// Terminal 1's own links and bridges, reshaped where its links were made: their extents again.
	for (const f of features) {
		if (f.k !== 'jet_bridge' && !isTerminal1Part(f)) continue
		f.box = bboxOf(f)
		if (POLYGON_KINDS.has(f.k)) f.area = Math.abs(ringArea(f.g[0]))
	}
	// The map's boarding bridges run either way; made to run from their roots, as those made here do.
	orientBridges(features)

	const [bx0, by0] = raw.bounds
	const cols = Math.ceil((raw.bounds[2] - bx0) / CELL) + 2
	const rows = Math.ceil((raw.bounds[3] - by0) / CELL) + 2
	const cells: number[][] = Array.from({ length: cols * rows }, () => [])
	const cellOf = (x: number, y: number) => [Math.max(0, Math.min(cols - 1, Math.floor((x - bx0) / CELL) + 1)), Math.max(0, Math.min(rows - 1, Math.floor((y - by0) / CELL) + 1))]
	for (const f of features) {
		const [c0, r0] = cellOf(f.box[0], f.box[1])
		const [c1, r1] = cellOf(f.box[2], f.box[3])
		for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) cells[r * cols + c].push(f.i)
	}

	// A number used twice is the later stand's: Terminal 2's landside stands come after the map's own (terminal2-gates.ts).
	const stands = new Map<string, Feature>()
	const gates = new Map<string, Feature>()
	for (const f of features) {
		if (f.k === 'stand' && f.ref) stands.set(f.ref, f)
		if (f.k === 'gate' && f.ref) gates.set(f.ref, f)
	}

	let stamp = 0
	const seen = new Uint32Array(features.length)
	function query(x0: number, y0: number, x1: number, y1: number) {
		stamp++
		const out: Feature[] = []
		const [c0, r0] = cellOf(x0, y0)
		const [c1, r1] = cellOf(x1, y1)
		for (let r = r0; r <= r1; r++)
			for (let c = c0; c <= c1; c++)
				for (const i of cells[r * cols + c]) {
					if (seen[i] === stamp) continue
					seen[i] = stamp
					const b = features[i].box
					if (b[0] <= x1 && b[2] >= x0 && b[1] <= y1 && b[3] >= y0) out.push(features[i])
				}
		return out.sort((a, b) => a.i - b.i)
	}

	return { origin: raw.origin, heading: raw.heading, bounds: raw.bounds, features, stands, gates, query }
}

/** The Path2D of a polygon or line feature, built once. */
export function pathOf(f: Feature): Path2D {
	if (f.path) return f.path
	const p = new Path2D()
	const rings: number[][] = POLYGON_KINDS.has(f.k) ? f.g : [f.g]
	for (const r of rings) {
		p.moveTo(r[0], r[1])
		for (let i = 2; i < r.length; i += 2) p.lineTo(r[i], r[i + 1])
		if (POLYGON_KINDS.has(f.k)) p.closePath()
	}
	f.path = p
	return p
}
