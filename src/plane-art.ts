// Aircraft types: each one's real length, span, engine count and fuselage width, and the outline of its parts
// (plane-mesh.ts builds the 3D airframe from these).
import { FT } from './geo.ts'

export interface Model {
	key: string
	name: string
	len: number
	span: number
	engines: number
	/** Fuselage width, metres. */
	fus: number
	kind: 'jet' | 'prop' | 'biz' | 'heli'
	/** What it has at its wingtips. */
	tip: Tip
	/** Wheels on each main gear leg under the wings, and the legs under the body (747, A380) with their wheels. */
	bogie: number
	bodyGear: number
	bodyBogie: number
	/** Its upper deck: none, the 747's hump over the front `hump` of its length, or the A380's along all of it. */
	deck: 'single' | 'hump' | 'double'
	hump: number
}

/**
 * Wingtips: none; a winglet standing up from a sharp bend (A330, 747-400, E-Jets); one blended up in a curve (737,
 * 757, 767), the A320's sharklet, the A350's long curve; a tip raked back (777, 787, 747-8); the A380's fence.
 */
export type Tip = 'none' | 'winglet' | 'blended' | 'sharklet' | 'curved' | 'raked' | 'fence'

type Detail = Partial<Pick<Model, 'tip' | 'bogie' | 'bodyGear' | 'bodyBogie' | 'deck' | 'hump'>>
const DETAILS: Record<string, Detail> = {
	A388: { tip: 'fence', bogie: 4, bodyGear: 2, bodyBogie: 6, deck: 'double' },
	B744: { tip: 'winglet', bogie: 4, bodyGear: 2, bodyBogie: 4, deck: 'hump', hump: 0.31 },
	B748: { tip: 'raked', bogie: 4, bodyGear: 2, bodyBogie: 4, deck: 'hump', hump: 0.4 },
	B77W: { tip: 'raked', bogie: 6 }, B773: { bogie: 6 }, B772: { bogie: 6 }, B77L: { tip: 'raked', bogie: 6 }, B779: { tip: 'raked', bogie: 6 },
	A35K: { tip: 'curved', bogie: 6 }, A359: { tip: 'curved', bogie: 4 }, A339: { tip: 'curved', bogie: 4 },
	A333: { tip: 'winglet', bogie: 4 }, A332: { tip: 'winglet', bogie: 4 },
	B789: { tip: 'raked', bogie: 4 }, B788: { tip: 'raked', bogie: 4 }, B78X: { tip: 'raked', bogie: 4 },
	B763: { tip: 'blended', bogie: 4 }, B752: { tip: 'blended' },
	A321: { tip: 'sharklet' }, A21N: { tip: 'sharklet' }, A320: { tip: 'sharklet' }, A20N: { tip: 'sharklet' }, A319: { tip: 'sharklet' },
	B738: { tip: 'blended' }, B38M: { tip: 'blended' }, B739: { tip: 'blended' }, B39M: { tip: 'blended' }, B737: { tip: 'blended' },
	E190: { tip: 'winglet' }, E195: { tip: 'winglet' }, E75L: { tip: 'winglet' }, CRJ9: { tip: 'winglet' }, BIZ: { tip: 'winglet' },
}

const M = (key: string, name: string, len: number, span: number, engines: number, fus: number, kind: Model['kind'] = 'jet'): Model => ({
	key, name, len, span, engines, fus, kind, tip: 'none', bogie: 2, bodyGear: 0, bodyBogie: 0, deck: 'single', hump: 0, ...DETAILS[key],
})

export const MODELS: Record<string, Model> = Object.fromEntries(
	[
		M('A388', '에어버스 A380-800', 72.7, 79.8, 4, 7.1),
		M('B744', '보잉 747-400', 70.7, 64.4, 4, 6.5),
		M('B748', '보잉 747-8', 76.3, 68.4, 4, 6.5),
		M('B77W', '보잉 777-300ER', 73.9, 64.8, 2, 6.2),
		M('B773', '보잉 777-300', 73.9, 60.9, 2, 6.2),
		M('B772', '보잉 777-200', 63.7, 60.9, 2, 6.2),
		M('B77L', '보잉 777-200LR/F', 63.7, 64.8, 2, 6.2),
		M('B779', '보잉 777-9', 76.7, 71.8, 2, 6.2),
		M('A35K', '에어버스 A350-1000', 73.8, 64.8, 2, 6),
		M('A359', '에어버스 A350-900', 66.8, 64.8, 2, 6),
		M('A339', '에어버스 A330-900', 63.7, 64, 2, 5.6),
		M('A333', '에어버스 A330-300', 63.7, 60.3, 2, 5.6),
		M('A332', '에어버스 A330-200', 58.8, 60.3, 2, 5.6),
		M('B789', '보잉 787-9', 62.8, 60.1, 2, 5.8),
		M('B788', '보잉 787-8', 56.7, 60.1, 2, 5.8),
		M('B78X', '보잉 787-10', 68.3, 60.1, 2, 5.8),
		M('B763', '보잉 767-300', 54.9, 47.6, 2, 5),
		M('B752', '보잉 757-200', 47.3, 38.1, 2, 3.8),
		M('A321', '에어버스 A321', 44.5, 35.8, 2, 3.95),
		M('A21N', '에어버스 A321neo', 44.5, 35.8, 2, 3.95),
		M('A320', '에어버스 A320', 37.6, 35.8, 2, 3.95),
		M('A20N', '에어버스 A320neo', 37.6, 35.8, 2, 3.95),
		M('A319', '에어버스 A319', 33.8, 35.8, 2, 3.95),
		M('B738', '보잉 737-800', 39.5, 35.8, 2, 3.8),
		M('B38M', '보잉 737 MAX 8', 39.5, 35.9, 2, 3.8),
		M('B739', '보잉 737-900', 42.1, 35.8, 2, 3.8),
		M('B39M', '보잉 737 MAX 9', 42.2, 35.9, 2, 3.8),
		M('B737', '보잉 737-700', 33.6, 35.8, 2, 3.8),
		M('BCS3', '에어버스 A220-300', 38.7, 35.1, 2, 3.7),
		M('E190', '엠브라에르 E190', 36.2, 28.7, 2, 3),
		M('E195', '엠브라에르 E195', 38.7, 28.7, 2, 3),
		M('E75L', '엠브라에르 E175', 31.7, 26, 2, 3),
		M('CRJ9', '봄바디어 CRJ900', 36.2, 24.9, 2, 2.7, 'biz'),
		M('AT76', 'ATR 72-600', 27.2, 27.1, 2, 2.6, 'prop'),
		M('DH8D', '봄바디어 대시 8-400', 32.8, 28.4, 2, 2.7, 'prop'),
		M('BIZ', '비즈니스 제트기', 26, 26, 2, 2.4, 'biz'),
		M('LIGHT', '경비행기', 9, 11, 1, 1.3, 'prop'),
		M('HELI', '헬리콥터', 15, 14, 0, 2, 'heli'),
	].map((m) => [m.key, m]),
)

// The flight board names types by IATA code.
const IATA_TYPES: Record<string, string> = {
	'388': 'A388', '380': 'A388', '744': 'B744', '74Y': 'B744', '74E': 'B744', '748': 'B748', '74N': 'B748', '74H': 'B748',
	'77W': 'B77W', '773': 'B773', '772': 'B772', '77L': 'B77L', '77F': 'B77L', '77X': 'B77L', '779': 'B779',
	'351': 'A35K', '35K': 'A35K', '359': 'A359', '350': 'A359', '339': 'A339', '333': 'A333', '332': 'A332', '330': 'A333', '33X': 'A332',
	'789': 'B789', '788': 'B788', '781': 'B78X', '78J': 'B78X', '787': 'B789',
	'763': 'B763', '76W': 'B763', '76F': 'B763', '76Y': 'B763', '752': 'B752', '75F': 'B752',
	'321': 'A321', '32B': 'A321', '32Q': 'A21N', '21N': 'A21N', '320': 'A320', '32A': 'A320', '32N': 'A20N', '20N': 'A20N', '319': 'A319', '31N': 'A319',
	'738': 'B738', '73H': 'B738', '7M8': 'B38M', '739': 'B739', '73J': 'B739', '7M9': 'B39M', '737': 'B737', '73W': 'B737', '73G': 'B737',
	'223': 'BCS3', '221': 'BCS3', 'E90': 'E190', 'E95': 'E195', 'E75': 'E75L', 'CR9': 'CRJ9', 'AT7': 'AT76', 'DH4': 'DH8D',
}

/** The model for an ICAO type (from ADS-B), an IATA type (from the flight board), or an ADS-B emitter category. */
export function modelFor(icaoType: string | null | undefined, iataType?: string | null, category?: string | null): Model {
	if (icaoType && MODELS[icaoType]) return MODELS[icaoType]
	if (iataType && IATA_TYPES[iataType]) return MODELS[IATA_TYPES[iataType]]
	const t = icaoType ?? ''
	if (/^(GL|GLF|G[0-9]|CL[0-9]|C[5-7][0-9]|FA[0-9]|E[3-5]5|LJ|PRM|HDJT|E50|E55)/.test(t)) return MODELS.BIZ
	if (/^(EC|AS|H[0-9]|S76|S92|B06|B407|B412|R44|R66|AW|A1[0-9]9)/.test(t) || category === 'A7') return MODELS.HELI
	if (/^(C1[0-9]{2}|PA|SR2|DA4|P28|BE)/.test(t) || category === 'A1') return MODELS.LIGHT
	switch (category) {
		case 'A5': return MODELS.B77W
		case 'A4': return MODELS.B752
		case 'A2': return MODELS.E190
	}
	return MODELS.A320
}

// ─── Geometry ───────────────────────────────────────────────────────────────────────────────────────────────────
// In metres, nose towards +x, right wing towards +y; z is height above the ground.

export interface Shape {
	fuselage: number[]
	wings: number[][]
	stabs: number[][]
	engines: { x: number; y: number; len: number; w: number; z: number }[]
	fin: number[] // x, z pairs
	props: { x: number; y: number; r: number }[]
	rotor: number
}

const shapes = new Map<string, Shape>()

export function shapeOf(m: Model): Shape {
	const cached = shapes.get(m.key)
	if (cached) return cached
	const L = m.len, b = m.span / 2, fw = m.fus, hw = fw / 2
	const fuselage: number[] = []
	if (m.kind === 'heli') {
		for (let a = 0; a <= 24; a++) {
			const t = (a / 24) * Math.PI * 2
			fuselage.push(L * 0.12 + Math.cos(t) * L * 0.25, Math.sin(t) * hw * 1.1)
		}
		const s: Shape = { fuselage, wings: [], stabs: [[-L * 0.42, -1.2, -L * 0.36, -1.2, -L * 0.36, 1.2, -L * 0.42, 1.2]], engines: [], fin: [-L * 0.5, 0, -L * 0.44, 0, -L * 0.48, 2.2, -L * 0.52, 2.2], props: [], rotor: b }
		// The tail boom, as a thin wing along the axis.
		s.wings.push([-L * 0.12, -0.45, -L * 0.5, -0.3, -L * 0.5, 0.3, -L * 0.12, 0.45])
		shapes.set(m.key, s)
		return s
	}
	// Nose: half an ellipse; body; tail cone narrowing to a point a little above the axis.
	const nose = Math.min(fw * 1.5, L * 0.12)
	const xn = L / 2 - nose
	const xt = -L / 2 + L * 0.2
	for (let a = -8; a <= 8; a++) {
		const t = (a / 8) * (Math.PI / 2)
		fuselage.push(xn + Math.cos(t) * nose, Math.sin(t) * hw)
	}
	for (let k = 0; k <= 8; k++) {
		const t = k / 8
		fuselage.push(xt + (-L / 2 - xt) * t, hw * (1 - t * t * 0.82))
	}
	for (let k = 8; k >= 0; k--) {
		const t = k / 8
		fuselage.push(xt + (-L / 2 - xt) * t, -hw * (1 - t * t * 0.82))
	}

	const sweep = m.kind === 'prop' ? 0.05 : m.key === 'A388' ? 0.66 : 0.6
	const xr = m.kind === 'prop' ? L * 0.08 : m.kind === 'biz' ? L * 0.02 : L * 0.07
	const cr = m.kind === 'prop' ? L * 0.1 : L * 0.17
	const ct = m.kind === 'prop' ? cr * 0.6 : cr * 0.24
	const le = (y: number) => xr - (y - hw) * sweep
	const yk = hw + (b - hw) * 0.36
	const wing = (s: number) => [xr, s * hw, le(b), s * b, le(b) - ct, s * b, le(yk) - cr * 0.52, s * yk, xr - cr, s * hw]
	const wings = [wing(1), wing(-1)]

	const hs = m.span * (m.kind === 'prop' ? 0.14 : 0.175)
	const sx = -L / 2 + L * 0.15
	const sc = L * 0.08
	const stab = (s: number) => [sx, s * hw * 0.5, sx - hs * 0.7, s * hs, sx - hs * 0.7 - sc * 0.45, s * hs, sx - sc, s * hw * 0.5]
	const stabs = [stab(1), stab(-1)]

	const engines: Shape['engines'] = []
	const elen = Math.max(2.6, Math.min(7.5, L * 0.1))
	const ew = Math.max(1.4, Math.min(3.6, L * 0.047))
	if (m.kind === 'biz') {
		for (const s of [1, -1]) engines.push({ x: -L / 2 + L * 0.27, y: s * (hw + ew * 0.55), len: elen, w: ew, z: fw * 0.6 })
	} else if (m.kind === 'prop') {
		for (const s of [1, -1]) engines.push({ x: le(b * 0.33) + 0.6, y: s * b * 0.33, len: L * 0.14, w: 1.2, z: fw * 0.7 })
	} else {
		const spans = m.engines === 4 ? [0.36, 0.63] : [Math.max(0.3, (hw + ew) / b)]
		for (const f of spans) for (const s of [1, -1]) engines.push({ x: le(b * f) + elen * 0.62, y: s * b * f, len: elen, w: ew, z: 0 })
	}
	const props = m.kind === 'prop' ? engines.map((e) => ({ x: e.x + 0.4, y: e.y, r: Math.min(2, m.span * 0.07) })) : []

	const hf = L * (m.kind === 'prop' ? 0.2 : 0.155)
	const rootLE = -L / 2 + L * 0.2
	const rootTE = -L / 2 + L * 0.03
	const tipLE = rootLE - hf * 0.85
	const fin = [rootLE, 0, tipLE, hf, Math.max(-L / 2 - hf * 0.08, tipLE - L * 0.075), hf, rootTE, 0]

	const s: Shape = { fuselage, wings, stabs, engines, fin, props, rotor: 0 }
	shapes.set(m.key, s)
	return s
}

// ─── Heights ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Height as drawn, metres: true near the ground, flattened higher up so cruising traffic stays near its track. */
export function drawnHeight(altFt: number) {
	const h = altFt * FT
	return h < 600 ? h : Math.min(1800, 600 + (h - 600) * 0.15)
}

/**
 * Where the parts sit above the ground, metres: the fuselage's axis and half its height (the A380's double deck is
 * taller than it is wide), its top (over the 747's hump), and the wing (low on jets, high on props). The belly is
 * a third of the fuselage's width up, over the landing gear.
 */
export function heightsOf(m: Model) {
	const half = (m.fus / 2) * (m.deck === 'double' ? 1.18 : 1.06)
	const centre = m.fus * (m.kind === 'prop' ? 0.3 : m.kind === 'heli' ? 0.42 : 0.32) + half
	const wing = m.kind === 'prop' ? centre + half * 0.78 : centre - half * 0.56
	const top = centre + half + (m.deck === 'hump' ? half * 0.42 : 0)
	return { centre, half, wing, top }
}

/** Wings rise towards their tips. */
export function dihedral(m: Model) {
	return m.kind === 'prop' ? 0.02 : 0.08
}

/** Navigation lights in airframe coordinates (nose towards +x, right wing +y, z up): [x, y, z, colour]. */
export function navLights(m: Model): [number, number, number, string][] {
	const s = shapeOf(m)
	const h = heightsOf(m)
	if (m.kind === 'heli') return [[0, 0, h.top + 0.3, 'beacon'], [-m.len * 0.5, 0, h.centre, 'white']]
	const w = s.wings[0]
	const tip = h.wing + (m.span / 2 - m.fus / 2) * dihedral(m)
	return [
		[w[4], -m.span / 2, tip, 'red'],
		[w[4], m.span / 2, tip, 'green'],
		[-m.len / 2, 0, h.centre + m.fus * 0.2, 'white'],
		[0, 0, h.top, 'beacon'],
	]
}
