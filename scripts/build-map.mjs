// Turns data/osm-raw.json (from fetch-osm.mjs) into public/map/icn.json: the features the page draws, projected to
// metres in the map's own frame (rotated so the runways lie across a landscape screen), simplified, and sorted
// into the kinds the renderer knows.
//
// Coordinates: x to the right of the screen, y down, in metres from ORIGIN. The page turns lat/lon from the live
// feeds into the same frame with the ORIGIN and VIEW_HEADING written into the output.
import { readFile, writeFile, mkdir } from 'node:fs/promises'

const ORIGIN = { lat: 37.4602, lon: 126.4407 }
// The true heading that points up the screen. 34° lays the 15/33 runways about 30° below the horizontal, the way
// an airport sits in an aerial illustration, and fits the island's long axis across a landscape screen.
const VIEW_HEADING = 34

const M_PER_DEG_LAT = 110540
const M_PER_DEG_LON = 111320 * Math.cos((ORIGIN.lat * Math.PI) / 180)
const H = (VIEW_HEADING * Math.PI) / 180
const COS = Math.cos(H)
const SIN = Math.sin(H)

function project(lat, lon) {
	const e = (lon - ORIGIN.lon) * M_PER_DEG_LON
	const n = (lat - ORIGIN.lat) * M_PER_DEG_LAT
	return [e * COS - n * SIN, -(n * COS + e * SIN)]
}

const round = (v) => Math.round(v * 10) / 10

// Douglas-Peucker on [x, y] pairs.
function simplify(points, tolerance) {
	if (points.length <= 2) return points
	const keep = new Uint8Array(points.length)
	keep[0] = keep[points.length - 1] = 1
	const stack = [[0, points.length - 1]]
	const t2 = tolerance * tolerance
	while (stack.length) {
		const [a, b] = stack.pop()
		const [ax, ay] = points[a]
		const [bx, by] = points[b]
		const dx = bx - ax
		const dy = by - ay
		const len2 = dx * dx + dy * dy
		let worst = -1
		let worstD = t2
		for (let i = a + 1; i < b; i++) {
			const [px, py] = points[i]
			let d
			if (len2 === 0) d = (px - ax) ** 2 + (py - ay) ** 2
			else {
				const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2))
				d = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2
			}
			if (d > worstD) {
				worstD = d
				worst = i
			}
		}
		if (worst > 0) {
			keep[worst] = 1
			stack.push([a, worst], [worst, b])
		}
	}
	return points.filter((_, i) => keep[i])
}

const flat = (points) => points.flatMap(([x, y]) => [round(x), round(y)])
const projectGeom = (geometry) => geometry.map((p) => project(p.lat, p.lon))

function ringArea(points) {
	let a = 0
	for (let i = 0; i < points.length - 1; i++) a += points[i][0] * points[i + 1][1] - points[i + 1][0] * points[i][1]
	return a / 2
}

// Joins open ways end to end into closed rings (multipolygon members, the coastline). Chains that never close are
// dropped: those are shores whose other side lies outside the downloaded area.
function joinRings(ways) {
	const key = (p) => `${p.lat.toFixed(7)},${p.lon.toFixed(7)}`
	const rings = []
	const open = []
	for (const w of ways) {
		if (!w || w.length < 2) continue
		if (key(w[0]) === key(w[w.length - 1])) rings.push(w)
		else open.push([...w])
	}
	while (open.length) {
		let chain = open.pop()
		let grew = true
		while (grew && key(chain[0]) !== key(chain[chain.length - 1])) {
			grew = false
			for (let i = 0; i < open.length; i++) {
				const w = open[i]
				const end = key(chain[chain.length - 1])
				const start = key(chain[0])
				if (key(w[0]) === end) chain = chain.concat(w.slice(1))
				else if (key(w[w.length - 1]) === end) chain = chain.concat([...w].reverse().slice(1))
				else if (key(w[w.length - 1]) === start) chain = w.concat(chain.slice(1))
				else if (key(w[0]) === start) chain = [...w].reverse().concat(chain.slice(1))
				else continue
				open.splice(i, 1)
				grew = true
				break
			}
		}
		if (key(chain[0]) === key(chain[chain.length - 1])) rings.push(chain)
	}
	return rings
}

// One polygon feature's rings, outer first, from a closed way or a multipolygon relation.
function polygonsOf(el, tolerance) {
	if (el.type === 'way') {
		const g = el.geometry
		if (!g || g.length < 4 || g[0].lat !== g[g.length - 1].lat || g[0].lon !== g[g.length - 1].lon) return []
		return [[flat(simplify(projectGeom(g), tolerance))]]
	}
	if (el.type === 'relation') {
		const outers = joinRings(el.members.filter((m) => m.type === 'way' && m.role !== 'inner').map((m) => m.geometry))
		const inners = joinRings(el.members.filter((m) => m.type === 'way' && m.role === 'inner').map((m) => m.geometry))
		// Inner rings go with every outer: the renderer fills with evenodd, so an inner outside its outer does nothing.
		const innerRings = inners.map((r) => flat(simplify(projectGeom(r), tolerance)))
		return outers.map((r) => [flat(simplify(projectGeom(r), tolerance)), ...innerRings])
	}
	return []
}

function lineOf(el, tolerance) {
	if (el.type !== 'way' || !el.geometry || el.geometry.length < 2) return null
	return flat(simplify(projectGeom(el.geometry), tolerance))
}

const num = (v) => {
	const n = parseFloat(String(v ?? '').replace(',', '.'))
	return Number.isFinite(n) ? n : undefined
}

const isClosed = (el) => el.type === 'way' && el.geometry && el.geometry.length > 3 && el.geometry[0].lat === el.geometry[el.geometry.length - 1].lat && el.geometry[0].lon === el.geometry[el.geometry.length - 1].lon

const LANDUSE = {
	grass: 'grass', meadow: 'grass', village_green: 'grass', recreation_ground: 'grass', flowerbed: 'grass',
	farmland: 'farmland', orchard: 'farmland', vineyard: 'farmland', greenhouse_horticulture: 'farmland',
	forest: 'wood', construction: 'construction', brownfield: 'construction', landfill: 'construction',
	residential: 'residential', commercial: 'residential', retail: 'residential', industrial: 'industrial', railway: 'industrial', military: 'industrial',
	cemetery: 'cemetery', basin: 'water', reservoir: 'water',
}
const NATURAL = { wood: 'wood', scrub: 'scrub', heath: 'scrub', grassland: 'grass', sand: 'sand', beach: 'sand', shingle: 'sand', bare_rock: 'rock', water: 'water' }
const LEISURE = { park: 'park', garden: 'park', golf_course: 'golf', pitch: 'pitch', playground: 'park', track: 'pitch' }
const ROAD_WIDTH = { motorway: 11, trunk: 10, primary: 9, secondary: 8, tertiary: 7, motorway_link: 6, trunk_link: 6, primary_link: 6, secondary_link: 6, tertiary_link: 5, unclassified: 6, residential: 6, service: 4.5, living_street: 5, construction: 6 }

function buildingHeight(tags) {
	const h = num(tags.height)
	if (h) return h
	const levels = num(tags['building:levels'])
	// A terminal's floors are a good deal taller than an office's (its halls are two or three storeys high).
	if (levels) return levels * (tags.aeroway === 'terminal' ? 5 : 3.6)
	if (tags.aeroway === 'terminal') return 26
	switch (tags.building) {
		case 'hangar': return 24
		case 'warehouse': case 'industrial': return 12
		case 'apartments': return 45
		case 'house': case 'detached': return 7
		case 'roof': return 6
		default: return 9
	}
}

const raw = JSON.parse(await readFile(new URL('../data/osm-raw.json', import.meta.url), 'utf8'))
const features = []
const add = (f) => features.push(f)

// The land: the coastline rings (land lies to their left, so every closed ring here is an island).
const coast = raw.elements.filter((e) => e.tags?.natural === 'coastline').map((e) => e.geometry)
for (const ring of joinRings(coast)) {
	const pts = simplify(projectGeom(ring), 1.5)
	if (Math.abs(ringArea(pts)) < 200) continue
	add({ k: 'land', g: [flat(pts)] })
}

const stands = new Map()
const standWays = []
const taxiWays = [] // taxiways and taxilanes drawn as lines, with their OSM nodes: some end in a stand (below)
for (const el of raw.elements) {
	const t = el.tags
	if (!t) continue

	if (t.aeroway) {
		switch (t.aeroway) {
			case 'runway': {
				if (isClosed(el) && t.area === 'yes') break
				const g = lineOf(el, 0.2)
				if (g) add({ k: 'runway', g, w: num(t.width) ?? 45, ref: t.ref ?? '', len: num(t.length) })
				break
			}
			case 'stopway': { const g = lineOf(el, 0.3); if (g) add({ k: 'stopway', g, w: num(t.width) ?? 60 }); break }
			case 'taxiway': {
				if (isClosed(el) && t.area === 'yes') { for (const g of polygonsOf(el, 0.3)) add({ k: 'taxiway_area', g }); break }
				const g = lineOf(el, 0.3)
				if (g) {
					add({ k: 'taxiway', g, w: num(t.width) ?? 23, ref: t.ref })
					taxiWays.push({ nodes: el.nodes, g })
				}
				break
			}
			case 'taxilane': {
				const g = lineOf(el, 0.3)
				if (g) {
					add({ k: 'taxilane', g })
					taxiWays.push({ nodes: el.nodes, g })
				}
				break
			}
			case 'apron': for (const g of polygonsOf(el, 0.3)) add({ k: 'apron', g }); break
			case 'helipad': for (const g of polygonsOf(el, 0.3)) add({ k: 'helipad', g }); break
			case 'holding_position': { const g = lineOf(el, 0.2); if (g) add({ k: 'holding', g }); break }
			case 'jet_bridge': { const g = lineOf(el, 0.2); if (g) add({ k: 'jet_bridge', g }); break }
			case 'parking_position': {
				if (el.type === 'node') {
					if (t.ref) stands.set(t.ref, { ref: t.ref, p: project(el.lat, el.lon) })
				} else {
					const g = lineOf(el, 0.2)
					if (g) {
						add({ k: 'stand_line', g })
						standWays.push({ ref: t.ref, g, nodes: el.nodes })
					}
				}
				break
			}
			case 'gate': if (el.type === 'node' && t.ref) add({ k: 'gate', g: project(el.lat, el.lon).map(round), ref: t.ref }); break
			case 'terminal':
				for (const g of polygonsOf(el, 0.3)) add({ k: 'building', g, h: buildingHeight(t), kind: 'terminal', name: t['name:ko'] ?? t.name })
				break
			case 'hangar':
				if (!t.building) for (const g of polygonsOf(el, 0.3)) add({ k: 'building', g, h: 24, kind: 'hangar' })
				break
		}
		if (t.aeroway !== 'terminal' && t.building) {
			for (const g of polygonsOf(el, 0.3)) add({ k: 'building', g, h: buildingHeight(t), kind: t.building === 'hangar' || t.aeroway === 'hangar' ? 'hangar' : 'other', name: t.name })
		}
		continue
	}

	if (t.building && !t['building:part']) {
		if (t.building === 'construction') continue
		const name = t['name:ko'] ?? t.name
		let h = buildingHeight(t)
		if (/관제탑/.test(name ?? '') || t['tower:type'] === 'observation') h = Math.max(h, 60)
		for (const g of polygonsOf(el, 0.3)) add({ k: 'building', g, h, kind: t.building === 'hangar' ? 'hangar' : 'other', name })
		continue
	}

	if (t.amenity === 'parking' && el.type !== 'node') {
		if (t.parking === 'multi-storey' || t.parking === 'underground') continue
		for (const g of polygonsOf(el, 0.5)) add({ k: 'parking', g, name: t.name, id: el.id })
		continue
	}

	if (t.highway && el.type === 'way') {
		const w = ROAD_WIDTH[t.highway]
		if (!w || t.area === 'yes') continue
		const g = lineOf(el, 0.5)
		const lanes = num(t.lanes)
		const bridge = t.bridge === 'yes' || t.layer > 0 ? 1 : 0
		// A bridge keeps its layer and name, so the page can find the roads it raises (departure-road-plan.ts).
		if (g) add({ k: 'road', g, w: t.service === 'parking_aisle' ? 6 : lanes ? Math.max(w * 0.6, lanes * 3.4) : w, cls: t.highway, svc: t.service, bridge, tunnel: t.tunnel === 'yes' ? 1 : 0, ...(bridge ? { layer: num(t.layer) ?? 1, name: t.name } : {}) })
		continue
	}

	if (t.railway && el.type === 'way') {
		if (!['rail', 'light_rail', 'monorail', 'subway', 'narrow_gauge'].includes(t.railway) || t.tunnel === 'yes') continue
		const g = lineOf(el, 0.5)
		if (g) add({ k: 'rail', g, cls: t.railway })
		continue
	}

	if (t.natural === 'wetland') {
		const kind = t.wetland === 'tidalflat' ? 'tidal' : 'wetland'
		for (const g of polygonsOf(el, 1)) add({ k: kind, g })
		continue
	}
	if (t.man_made === 'bridge' || t.man_made === 'pier') {
		for (const g of polygonsOf(el, 0.5)) add({ k: 'deck', g })
		continue
	}

	const kind = (t.landuse && LANDUSE[t.landuse]) || (t.natural && NATURAL[t.natural]) || (t.leisure && LEISURE[t.leisure]) || (t.waterway === 'riverbank' && 'water')
	if (kind) for (const g of polygonsOf(el, 0.8)) add({ k: kind, g })
}

// Each stand's nose direction, the way an aircraft faces once parked, from the first of these that there is:
//   its lead-in line (a parking_position way), towards the line's end nearest the stand point (the stop bar);
//   a taxilane that stops dead at the stand point: at Incheon most lead-ins are mapped so, not as stand lines;
//   the nearest building, if it is close enough to be the pier or the cargo shed the stand is nosed in to;
//   the nearest stand with a heading, as stands in a row all face the same way.
// A stand with no heading of its own was once drawn facing east, crossways into the pier beside it.
const deadEnds = [] // where a taxiway or taxilane stops without meeting another: [x, y, direction of travel there]
{
	const seen = new Map()
	for (const w of taxiWays) for (const id of w.nodes ?? []) seen.set(id, (seen.get(id) ?? 0) + 1)
	for (const w of taxiWays) {
		const g = w.g, n = g.length
		if (!w.nodes || w.nodes[0] === w.nodes[w.nodes.length - 1]) continue
		for (const [id, i, step] of [[w.nodes[w.nodes.length - 1], n - 2, -2], [w.nodes[0], 0, 2]]) {
			if (seen.get(id) !== 1) continue
			// Its direction over the last few metres, not the last vertex or two, which can be a kink.
			let j = i + step
			while (j + step >= 0 && j + step < n && Math.hypot(g[j] - g[i], g[j + 1] - g[i + 1]) < 8) j += step
			deadEnds.push([g[i], g[i + 1], Math.atan2(g[i + 1] - g[j + 1], g[i] - g[j])])
		}
	}
}
function nearestOnSegment(px, py, ax, ay, bx, by) {
	const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy
	const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0
	return [ax + dx * t, ay + dy * t]
}
const buildings = features.filter((f) => f.k === 'building')
const headings = new Map()
for (const s of stands.values()) {
	let best = null
	let bestD = 45 * 45
	for (const w of standWays) {
		const g = w.g
		for (const [i, j] of [[g.length - 2, g.length - 4], [0, 2]]) {
			const d = (g[i] - s.p[0]) ** 2 + (g[i + 1] - s.p[1]) ** 2
			if (d < bestD && (w.ref == null || w.ref === s.ref || d < 15 * 15)) {
				bestD = d
				best = Math.atan2(g[i + 1] - g[j + 1], g[i] - g[j])
			}
		}
	}
	if (best == null) {
		bestD = 20 * 20
		for (const [x, y, a] of deadEnds) {
			const d = (x - s.p[0]) ** 2 + (y - s.p[1]) ** 2
			if (d < bestD) {
				bestD = d
				best = a
			}
		}
	}
	if (best == null) {
		bestD = 80 * 80
		for (const b of buildings) for (const r of b.g) for (let i = 0; i < r.length; i += 2) {
			const j = (i + 2) % r.length
			const [x, y] = nearestOnSegment(s.p[0], s.p[1], r[i], r[i + 1], r[j], r[j + 1])
			const d = (x - s.p[0]) ** 2 + (y - s.p[1]) ** 2
			if (d < bestD) {
				bestD = d
				best = Math.atan2(y - s.p[1], x - s.p[0])
			}
		}
	}
	if (best != null) headings.set(s.ref, best)
}
for (const s of stands.values()) {
	if (headings.has(s.ref)) continue
	let best = null
	let bestD = Infinity
	for (const o of stands.values()) {
		const a = headings.get(o.ref)
		const d = (o.p[0] - s.p[0]) ** 2 + (o.p[1] - s.p[1]) ** 2
		if (a != null && d < bestD) {
			bestD = d
			best = a
		}
	}
	if (best != null) headings.set(s.ref, best)
}
for (const s of stands.values()) {
	const a = headings.get(s.ref)
	add({ k: 'stand', g: s.p.map(round), ref: s.ref, a: a == null ? null : Math.round(a * 1000) / 1000 })
}
// Stands mapped only as lines: their stop end stands in for the point, facing the way the line runs into it. A
// lead-in line starts on a taxilane and stops at the stand, but it may be drawn either way round (245 and 262 are
// drawn out from the stand, 231L and 232L in to it), so the stop end is the one the taxiways do not join: the end
// that shares no node with them, or else the one farther from them. Of a stand's lines, the longest: one is for big
// aircraft, which pull further in to keep their tails off the taxilane behind.
{
	const taxiNodes = new Set(taxiWays.flatMap((w) => w.nodes ?? []))
	const toTaxi = (x, y) => {
		let d = Infinity
		for (const { g } of taxiWays)
			for (let i = 2; i < g.length; i += 2) {
				const [px, py] = nearestOnSegment(x, y, g[i - 2], g[i - 1], g[i], g[i + 1])
				d = Math.min(d, Math.hypot(px - x, py - y))
			}
		return d
	}
	const lineLength = (g) => {
		let l = 0
		for (let i = 2; i < g.length; i += 2) l += Math.hypot(g[i] - g[i - 2], g[i + 1] - g[i - 1])
		return l
	}
	const longest = new Map()
	for (const w of standWays) {
		if (!w.ref || stands.has(w.ref) || w.g.length < 4) continue
		const l = lineLength(w.g)
		if (!longest.has(w.ref) || l > longest.get(w.ref).l) longest.set(w.ref, { w, l })
	}
	for (const [ref, { w }] of longest) {
		const g = w.g, n = g.length
		const joined = (id) => id != null && taxiNodes.has(id)
		const first = w.nodes?.[0], last = w.nodes?.[w.nodes.length - 1]
		const stopsFirst = joined(first) !== joined(last) ? joined(last) : toTaxi(g[0], g[1]) > toTaxi(g[n - 2], g[n - 1])
		const [i, step] = stopsFirst ? [0, 2] : [n - 2, -2]
		// Its direction over the last few metres in, not the last vertex or two, which can be a kink.
		let j = i + step
		while (j + step >= 0 && j + step < n && Math.hypot(g[j] - g[i], g[j + 1] - g[i + 1]) < 8) j += step
		add({ k: 'stand', g: [g[i], g[i + 1]], ref, a: Math.round(Math.atan2(g[i + 1] - g[j + 1], g[i] - g[j]) * 1000) / 1000 })
		stands.set(ref, true)
	}
}

let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
for (const f of features) {
	const rings = Array.isArray(f.g[0]) ? f.g : [f.g]
	for (const r of rings) for (let i = 0; i < r.length; i += 2) {
		minX = Math.min(minX, r[i]); maxX = Math.max(maxX, r[i])
		minY = Math.min(minY, r[i + 1]); maxY = Math.max(maxY, r[i + 1])
	}
}

const out = {
	origin: ORIGIN,
	heading: VIEW_HEADING,
	bounds: [minX, minY, maxX, maxY].map(Math.round),
	features,
}
await mkdir(new URL('../public/map/', import.meta.url), { recursive: true })
const json = JSON.stringify(out)
await writeFile(new URL('../public/map/icn.json', import.meta.url), json)
const counts = {}
for (const f of features) counts[f.k] = (counts[f.k] ?? 0) + 1
console.log(`${features.length} features, ${(json.length / 1e6).toFixed(2)} MB`, counts)
