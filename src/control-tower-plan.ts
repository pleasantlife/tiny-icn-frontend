// The main control tower (주관제탑), which the map does not have. Where it stands was read from an aerial photograph
// (references/icn_birdview.avif): a camera fitted to five landmarks there (the T2 apron tower, the ends of the
// concourse, the tips of T2's piers) put its foot about 100 m north of the map's origin, on the bare
// ground between T2's and the concourse's aprons, by the "카고 센터"; it is moved 10 m further onto that ground, well
// within the fit's spread, so its annexes stand clear of the apron. Its shape and its annexes are from a photograph
// of it (references/icn_control_tower.jpg), its height the 100.4 m it is known for: a concrete shaft tapering a
// little, a glazed tier widening upwards, a band of pale concrete, the cab leaning out, a flared roof with its corners turned
// up, and a radar dome; at its foot a low annex with a glass roof on one side and a concrete block on the other.
// Pure geometry, no three.js: the footprints become map features (their shadows are painted like any other), and the
// mesh (control-tower.ts) and the night lights are drawn from the same sections.
import { toWorld, trackToAngle } from './geo.ts'
import type { Feature } from './map-data.ts'

export type Pt = [number, number]
type Part = Omit<Feature, 'i' | 'box'>

export const MAIN_TOWER = 'main-tower'
export const MAIN_TOWER_ANNEX = 'main-tower-annex'
export const isMainTowerPart = (f: Feature) => f.k === 'building' && (f.kind === MAIN_TOWER || f.kind === MAIN_TOWER_ANNEX)

const FOOT = { lat: 37.46106, lon: 126.44044 }
/** Its annexes stand in a row along the bare ground, which runs the way the runways do. */
const ROW_TRACK = 145

/** An eight-sided section: radius (to its corners) `r0` at height `y0` to `r1` at `y1`. */
export interface Section {
	y0: number
	r0: number
	y1: number
	r1: number
	part: 'shaft' | 'glass' | 'band' | 'cab' | 'drum'
}

// Measured on the photograph (5.9 px to the metre there): the glazed tier from the shaft's top to a ledge, a band of
// pale concrete, then the cab, under the roof's eave.
export const SECTIONS: Section[] = [
	{ y0: 0, r0: 6.4, y1: 65.7, r1: 5.3, part: 'shaft' },
	{ y0: 65.7, r0: 8.1, y1: 81.3, r1: 9.6, part: 'glass' },
	{ y0: 81.3, r0: 8.4, y1: 84.7, r1: 8.9, part: 'band' },
	{ y0: 84.7, r0: 8.7, y1: 89.7, r1: 9.9, part: 'cab' },
	// Up into the dome, whose lowest band starts a little above its waist.
	{ y0: 93.6, r0: 3.6, y1: 97.4, r1: 3.6, part: 'drum' },
]
/** The flared roof: its eave out to `r` at `y` (the corners `lift` higher), rising to `top` at `rTop`. */
export const ROOF = { r: 12.6, y: 90.3, lift: 1.3, rTop: 4.4, top: 93.6 }
/** The radar dome on the drum, its top at the tower's full height. */
export const DOME = { y: 97.7, r: 2.7 }
export const HEIGHT = DOME.y + DOME.r

/** How a glazed section is divided: panes across each face and up it, the frames between them, and its sill. */
export interface Glazing {
	cols: number
	rows: number
	frame: number
	sill: number
}
export const GLAZING: Partial<Record<Section['part'], Glazing>> = {
	glass: { cols: 5, rows: 9, frame: 0.3, sill: 1 },
	cab: { cols: 4, rows: 2, frame: 0.3, sill: 0.4 },
}

/**
 * A glazed face's grid: where its frames and panes begin and end, across it (0..1, corner to corner) and up it (0..1),
 * the panes being every other strip from the second. The faces of one section share their rows, so the grids meet
 * edge to edge at the corners.
 */
export function grid(s: Section, g: Glazing): { us: number[]; vs: number[] } {
	const width = 2 * ((s.r0 + s.r1) / 2) * Math.sin(Math.PI / 8), height = s.y1 - s.y0
	const fu = g.frame / width, fv = g.frame / height, sill = g.sill / height
	const us = [0, fu / 2]
	for (let i = 1; i < g.cols; i++) us.push(i / g.cols - fu / 2, i / g.cols + fu / 2)
	us.push(1 - fu / 2, 1)
	const pane = (1 - sill - fv * g.rows) / g.rows
	const vs = [0, sill]
	for (let i = 1; i <= g.rows; i++) vs.push(sill + i * pane + (i - 1) * fv, sill + i * (pane + fv))
	vs[vs.length - 1] = 1
	return { us, vs }
}

/** Boxes at its foot, in the row's frame: `a` along the row, `b` across it (+b behind the shaft). */
export interface Annex {
	a0: number
	a1: number
	b0: number
	b1: number
	h: number
	kind: 'concrete' | 'glass' | 'block'
}
export const ANNEXES: Annex[] = [
	// The low annex: concrete, its glass roof on top (SAWTOOTH), running back behind the shaft; a glazed bay by it.
	{ a0: -21, a1: 6, b0: -3, b1: 13, h: 10, kind: 'concrete' },
	{ a0: 6, a1: 15, b0: -3, b1: 13, h: 11, kind: 'glass' },
	// The block on the other side, a little in front.
	{ a0: 10, a1: 36, b0: -8, b1: 18, h: 22, kind: 'block' },
]
/** The low annex's glass roof: ridges running across the row, this wide, this high, from a0 to a1. */
export const SAWTOOTH = { a0: -20, a1: -6.2, teeth: 3, rise: 3.6 }

export interface TowerPlan {
	/** The shaft's centre on the map. */
	c: Pt
	/** Unit vectors along the row and across it, on the map. */
	a: Pt
	b: Pt
}

export function planTower(): TowerPlan {
	const c = toWorld(FOOT.lat, FOOT.lon)
	const ang = trackToAngle(ROW_TRACK)
	const a: Pt = [Math.cos(ang), Math.sin(ang)]
	return { c, a, b: [-a[1], a[0]] }
}

export const onMap = (p: TowerPlan, a: number, b: number): Pt => [p.c[0] + p.a[0] * a + p.b[0] * b, p.c[1] + p.a[1] * a + p.b[1] * b]

/** The tower's and its annexes' footprints, as buildings, for their shadows. */
export function mainTowerParts(): Part[] {
	const p = planTower()
	const ring = (pts: Pt[]) => [...pts, pts[0]].flatMap((q) => q)
	const parts: Part[] = []
	// The shaft, a little fatter for the cab's breadth up at the top of its shadow.
	const r = 7.5
	parts.push({ k: 'building', kind: MAIN_TOWER, h: HEIGHT, g: [ring(Array.from({ length: 8 }, (_, k) => onMap(p, Math.cos(((k + 0.5) * Math.PI) / 4) * r, Math.sin(((k + 0.5) * Math.PI) / 4) * r)))] })
	for (const x of ANNEXES) parts.push({ k: 'building', kind: MAIN_TOWER_ANNEX, h: x.kind === 'concrete' ? x.h + SAWTOOTH.rise : x.h, g: [ring([onMap(p, x.a0, x.b0), onMap(p, x.a1, x.b0), onMap(p, x.a1, x.b1), onMap(p, x.a0, x.b1)])] })
	return parts
}
