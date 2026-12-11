// One aircraft as drawn, in the buildings' manner (lined-mesh.ts): its airframe (plane-mesh.ts) lit like every other
// solid, in its airline's colours; its outline, creases and the lines where its colours meet traced in ink, each a
// little darker than the faces beside it, darker and wider the larger it is on screen; close in, its doors and
// control surfaces as fine lines and its cabin windows, which at night are lit from within, added after the night's
// blue like the terminals' windows. world.ts places it and casts its shadow.
import * as THREE from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import type { Livery } from './airlines.ts'
import { ART_ENGINES, type ArtUniforms, applyArt, artInk, artUniforms, BELLY_N } from './livery-art.ts'
import type { Model } from './plane-art.ts'
import { type Airframe, airframe, built, inkFor, paletteOf, SLOTS } from './plane-mesh.ts'
import { NIGHT_ORDER } from './window-lights.ts'

/** The fine lines' ink, and the cabin windows' glass by day and their light at night. */
const INK = '#2c3e48'
const PANE = '#3b4a57'
const CABIN = '#ffcf8f'

/** How big on screen (its length, CSS px) an aircraft must be for its creases, its fine lines and (in px per metre)
 * its window panes to be drawn; smaller, a row of windows is a strip. */
const INK_PX = 40
const DETAIL_PX = [140, 240]
const PANE_PPM = 3.4
const STRIP_PPM = 1.1
/** Below the first length (CSS px) it is drawn from its light airframe, above the second from its full one. */
const LITE_PX = [110, 130]

/** A full airframe takes some milliseconds to build: no more than one is built each frame or so. */
let lastBuild = 0
const mayBuild = () => {
	const now = performance.now()
	if (now - lastBuild < 12) return false
	lastBuild = now
	return true
}

/** Pushes each vertex out, in screen space, `outlineWidth` px along its outline normal. */
const PUSH = /* glsl */ `
	{
		vec3 outlineN = normalize(normalMatrix * outline);
		vec4 outlineQ = projectionMatrix * vec4(mvPosition.xyz + outlineN * max(0.01, -mvPosition.z * 0.001), 1.0);
		vec2 outlineD = (outlineQ.xy / outlineQ.w - gl_Position.xy / gl_Position.w) * outlineResolution;
		float outlineL = length(outlineD);
		if (outlineL > 1e-6) gl_Position.xy += outlineD / outlineL * outlineWidth * 2.0 / outlineResolution * gl_Position.w;
	}
`

/**
 * A livery's art (livery-art.ts), laid on in side view as each fragment of the fuselage, fin or engines is painted:
 * the fuselage its body colour over the belly line and its belly colour under it, with the wordmark and any emblem
 * on the nose on it; the fin and the engines their colours with the emblem or art over all the fin. The wordmark and
 * the emblems on the fin and engines read the right way round from outside; the emblem on the nose and art over the
 * fin are mirrored on the right side, as paint is. The textures are sampled everywhere and kept only in their boxes, for their mipmaps to hold where a face changes slot.
 */
const ART_HEAD = /* glsl */ `
#ifdef LIVERY_ART
	uniform vec3 palette[${SLOTS}];
	uniform float artBelly[${BELLY_N + 1}];
	uniform vec2 artSpan;
	uniform vec4 artWord;
	uniform vec3 artMark;
	uniform vec3 artFin;
	uniform vec3 artNose;
	uniform vec4 artFinWord;
	uniform vec4 artEngines[${ART_ENGINES}];
	uniform vec3 artInks[4];
	uniform sampler2D artWordMap;
	uniform sampler2D artEmblemMap;
	uniform sampler2D artFinMap;
	varying vec3 vArtP;
	varying float vArtSlot;
	float artIn(vec2 q) { return step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0); }
	// Each ink's share of a texel: the canvases' red, green and blue, less the white of all three, the fourth's.
	vec3 artAt(sampler2D map, vec2 q) { return texture2D(map, clamp(q, 0.0, 1.0)).rgb * artIn(q); }
	vec3 artOn(vec3 base, vec3 m) {
		float w = min(m.r, min(m.g, m.b));
		vec3 c = m - w;
		return base * (1.0 - min(c.r + c.g + c.b + w, 1.0)) + artInks[0] * c.r + artInks[1] * c.g + artInks[2] * c.b + artInks[3] * w;
	}
	vec3 artPaint(vec3 base) {
		vec3 p = vArtP;
		float right = step(0.0, p.z);
		float u = clamp((artSpan.x - p.x) / artSpan.y, 0.0, 1.0) * ${BELLY_N}.0;
		int i = int(min(floor(u), ${BELLY_N - 1}.0));
		float d = p.y - mix(artBelly[i], artBelly[i + 1], u - float(i));
		float over = clamp(0.5 + d / max(fwidth(d), 1e-4), 0.0, 1.0);
		// The wordmark reads from the nose back on the left side, from the tail forward on the right.
		vec2 qw = vec2((artWord.x - p.x) / artWord.z, (p.y - artWord.y) / artWord.w + 0.5);
		qw.x = mix(qw.x, 1.0 - qw.x, right);
		vec3 word = artAt(artWordMap, qw);
		// An emblem on the fin reads the right way round on either side; art over all the fin, and the emblem on the
		// nose, are mirrored on the right, as paint is.
		vec2 qm = (p.xy - artMark.xy) / (2.0 * artMark.z) + 0.5;
		qm.x = mix(1.0 - qm.x, qm.x, right);
		vec2 qa = (p.xy - artFin.xy) / (2.0 * artFin.z) + 0.5;
		qa.x = 1.0 - qa.x;
		vec3 mark = artAt(artEmblemMap, qm) + artAt(artFinMap, qa);
		vec2 qn = (p.xy - artNose.xy) / (2.0 * artNose.z) + 0.5;
		qn.x = 1.0 - qn.x;
		vec3 nose = artAt(artEmblemMap, qn);
		vec2 qf = vec2((artFinWord.x - p.x) / artFinWord.z, (p.y - artFinWord.y) / artFinWord.w + 0.5);
		qf.x = mix(qf.x, 1.0 - qf.x, right);
		vec3 fw = artAt(artWordMap, qf);
		float finWord = min(fw.r + fw.g + fw.b, 1.0);
		vec3 engine = vec3(0.0);
		for (int k = 0; k < ${ART_ENGINES}; k++) {
			vec4 e = artEngines[k];
			vec2 q = (p.xy - e.xy) / (2.0 * max(e.w, 1e-3)) + 0.5;
			q.x = mix(1.0 - q.x, q.x, step(e.z, p.z));
			engine = max(engine, artAt(artEmblemMap, q) * step(abs(p.z - e.z), e.w * 4.4) * step(1e-3, e.w));
		}
		float s = floor(vArtSlot + 0.5);
		if (s == 1.0 || s == 2.0) return artOn(mix(palette[1], palette[0], over), word + nose);
		if (s == 3.0 || s == 4.0) return mix(artOn(palette[2], mark), artInks[3], finWord);
		if (s == 5.0) return artOn(palette[4], engine);
		return base;
	}
#endif
`

interface OutlineUniforms {
	outlineWidth: { value: number }
	outlineResolution: { value: THREE.Vector2 }
}

/**
 * Has `material` paint each vertex its livery colour (`palette`, by its `slot`), fixed colours staying as they are;
 * with `outline`, also push it out into an outline.
 */
function painted<T extends THREE.Material>(material: T, palette: THREE.Color[], art: ArtUniforms, outline?: OutlineUniforms): T {
	material.onBeforeCompile = (shader) => {
		shader.uniforms.palette = { value: palette }
		Object.assign(shader.uniforms, art)
		let head = `#include <common>\nattribute float slot;\nuniform vec3 palette[${SLOTS}];\n#ifdef LIVERY_ART\nvarying vec3 vArtP;\nvarying float vArtSlot;\n#endif\n`
		if (outline) {
			Object.assign(shader.uniforms, outline)
			head += 'attribute vec3 outline;\nuniform float outlineWidth;\nuniform vec2 outlineResolution;\n'
		}
		let vs = shader.vertexShader.replace('#include <common>', head)
		vs = vs.replace('#include <color_vertex>', '#include <color_vertex>\n\tif (slot > 0.5) vColor.rgb = palette[int(slot + 0.5) - 1];')
		vs = vs.replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef LIVERY_ART\n\tvArtP = position;\n\tvArtSlot = slot;\n#endif')
		if (outline) vs = vs.replace('#include <project_vertex>', `#include <project_vertex>\n${PUSH}`)
		shader.vertexShader = vs
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', `#include <common>\n${ART_HEAD}`)
			.replace('#include <color_fragment>', '#include <color_fragment>\n#ifdef LIVERY_ART\n\tdiffuseColor.rgb = diffuse * artPaint(vColor.rgb);\n#endif')
	}
	material.customProgramCacheKey = () => (outline ? 'plane-outline' : 'plane-painted') + (material.defines?.LIVERY_ART !== undefined ? '-art' : '')
	return material
}

/** Lays a livery's art on `material`, or takes it off. */
function withArt(material: THREE.Material, on: boolean) {
	if (on === (material.defines?.LIVERY_ART !== undefined)) return
	material.defines = on ? { LIVERY_ART: '' } : {}
	material.needsUpdate = true
}

// Shared by every aircraft: the windows by day, and lit at night.
const paneMaterial = new THREE.MeshBasicMaterial({ color: PANE, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 })
const cabinMaterial = new THREE.MeshBasicMaterial({
	color: CABIN,
	transparent: true,
	opacity: 0,
	blending: THREE.AdditiveBlending,
	depthWrite: false,
	fog: false,
	polygonOffset: true,
	polygonOffsetFactor: -1,
	polygonOffsetUnits: -4,
})

/** How brightly the cabins are lit: 0 by day, 1 at night. */
export function setCabinLight(strength: number) {
	cabinMaterial.opacity = strength
}

const EMPTY = new LineSegmentsGeometry().setPositions([0, 0, 0, 0, 0, 0])

export class Craft {
	/** Placed by world.ts; its shadow (outside it) is flattened from the same geometry. */
	readonly group = new THREE.Group()
	readonly shadow: THREE.Mesh
	private af: Airframe | null = null
	private model: Model | null = null
	private gear = false
	private livery: Livery | null = null
	/** Drawn from its light airframe: it starts so, until it is seen big enough. */
	private lite = true
	private readonly palette = Array.from({ length: SLOTS }, () => new THREE.Color())
	private readonly art = artUniforms()
	private readonly outline: OutlineUniforms = { outlineWidth: { value: 1 }, outlineResolution: { value: new THREE.Vector2(1, 1) } }
	private readonly solidMaterial: THREE.MeshLambertMaterial
	private readonly hullMaterial: THREE.MeshBasicMaterial
	private readonly inkMaterial: LineMaterial
	private readonly detailMaterial: LineMaterial
	readonly shadowMaterial: THREE.MeshBasicMaterial
	private readonly solid: THREE.Mesh
	private readonly hull: THREE.Mesh
	private readonly ink: LineSegments2
	private readonly detail: LineSegments2
	private readonly panes: THREE.Mesh
	private readonly strip: THREE.Mesh

	constructor(m: Model, lv: Livery, gear: boolean) {
		// Set a hair behind its lines, as the buildings are, so they are not lost in its faces.
		this.solidMaterial = painted(new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }), this.palette, this.art)
		// The outline: its back faces pushed out round it, in its own colours darkened.
		this.hullMaterial = painted(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }), this.palette, this.art, this.outline)
		this.inkMaterial = new LineMaterial({ linewidth: 1, vertexColors: true })
		this.detailMaterial = new LineMaterial({ color: INK, linewidth: 0.8, transparent: true, opacity: 0 })
		this.inkMaterial.fog = this.detailMaterial.fog = true
		this.shadowMaterial = new THREE.MeshBasicMaterial({
			color: 0x2e4252,
			transparent: true,
			depthWrite: false,
			// Each spot of ground is darkened once, however many parts overlap over it.
			stencilWrite: true,
			stencilRef: 1,
			stencilFunc: THREE.NotEqualStencilFunc,
			stencilZPass: THREE.ReplaceStencilOp,
		})
		const blank = new THREE.BufferGeometry()
		this.solid = new THREE.Mesh(blank, this.solidMaterial)
		this.hull = new THREE.Mesh(blank, this.hullMaterial)
		this.ink = new LineSegments2(EMPTY, this.inkMaterial)
		this.detail = new LineSegments2(EMPTY, this.detailMaterial)
		this.panes = new THREE.Mesh(blank, paneMaterial)
		this.strip = new THREE.Mesh(blank, paneMaterial)
		for (const o of [this.solid, this.hull, this.ink, this.detail, this.panes, this.strip]) {
			o.matrixAutoUpdate = false
			this.group.add(o)
		}
		this.group.rotation.order = 'YZX'
		this.shadow = new THREE.Mesh(blank, this.shadowMaterial)
		this.shadow.matrixAutoUpdate = false
		this.shadow.frustumCulled = false
		this.set(m, lv, gear)
	}

	/** Its type, colours and gear: swaps in the geometry for them when they change. */
	set(m: Model, lv: Livery, gear: boolean) {
		this.model = m
		this.gear = gear
		this.show(lv)
	}

	private show(lv: Livery) {
		const m = this.model!
		// A full airframe not built yet waits for its turn, drawn light till then.
		if (!this.lite && !built(m, this.gear, false) && !mayBuild()) this.lite = true
		const af = airframe(m, this.gear, this.lite)
		if (af === this.af && lv === this.livery) return
		if (af !== this.af) {
			this.solid.geometry = this.hull.geometry = af.solid
			// Flattened, the light one casts much the same shadow, bar its wheels'.
			this.shadow.geometry = airframe(m, this.gear, true).solid
			this.panes.geometry = af.panes
			this.strip.geometry = af.strip
			this.detail.geometry = af.detail ?? EMPTY
		}
		this.af = af
		this.livery = lv
		paletteOf(lv).forEach((c, i) => this.palette[i].copy(c))
		const art = applyArt(this.art, af, lv)
		withArt(this.solidMaterial, art)
		withArt(this.hullMaterial, art)
		this.ink.geometry = inkFor(af, lv, art ? artInk(af, lv) : undefined)
	}

	/**
	 * How it is drawn this frame: `px` its length on screen and `ppm` screen px per metre of it (CSS px), `alpha` how
	 * far it has faded in, `night` how dark it is (0..1), on a screen `w` × `h`.
	 */
	style(px: number, ppm: number, alpha: number, night: number, w: number, h: number) {
		const lite = px < LITE_PX[this.lite ? 1 : 0]
		if (lite !== this.lite) {
			this.lite = lite
			this.show(this.livery!)
		}
		const near = Math.max(0, Math.min(1, (px - 25) / 175))
		// Darker and a little wider the larger it is, as the buildings' ink is the nearer they are.
		const k = 0.62 - 0.2 * near
		this.hullMaterial.color.setScalar(k)
		this.outline.outlineWidth.value = 0.6 + 0.55 * near
		this.outline.outlineResolution.value.set(w, h)
		this.ink.visible = px > INK_PX
		this.inkMaterial.color.setScalar(k + 0.06)
		this.inkMaterial.linewidth = 0.55 + 0.45 * near
		this.inkMaterial.resolution.set(w, h)
		const fine = Math.max(0, Math.min(1, (px - DETAIL_PX[0]) / (DETAIL_PX[1] - DETAIL_PX[0])))
		this.detail.visible = !!this.af?.detail && fine > 0 && alpha > 0.9
		this.detailMaterial.opacity = 0.45 * fine
		this.detailMaterial.resolution.set(w, h)

		const fading = alpha < 0.99
		for (const m of [this.solidMaterial, this.hullMaterial, this.inkMaterial]) {
			m.transparent = fading
			m.opacity = alpha
		}
		const lit = night > 0.01
		const windows = lit ? cabinMaterial : paneMaterial
		this.panes.visible = ppm >= PANE_PPM && alpha > 0.9
		this.strip.visible = !this.panes.visible && ppm >= STRIP_PPM && alpha > 0.9
		for (const m of [this.panes, this.strip]) {
			m.material = windows
			// Lit, after the night's blue and the floodlit ground (window-lights.ts).
			m.renderOrder = lit ? NIGHT_ORDER + 3 : 0
		}
	}

	dispose() {
		for (const m of [this.solidMaterial, this.hullMaterial, this.inkMaterial, this.detailMaterial, this.shadowMaterial]) m.dispose()
	}
}
