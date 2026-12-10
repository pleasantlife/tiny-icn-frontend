// Every aircraft on the map, from two sources:
//   live    ADS-B positions, played back TRAFFIC.delaySec behind the feeds: each aircraft is drawn between two
//           reports it has already had, never guessed ahead of the last, so it cannot overshoot and be pulled back;
//           and its touchdown or lift-off is known before it is drawn, so it comes down onto the runway, not short;
//   parked  aircraft the flight board puts on a stand (an arrival that has come in, a departure yet to leave)
//           that ADS-B is not hearing: receivers rarely reach the ground at Incheon. These are shown at the
//           stand the board names, marked as placed from the schedule rather than tracked.
// Each is matched to its flight on the board by registration, or by callsign against the flight number.
import { airlineOf, flightKey, PLAIN, regKey, type Livery } from './airlines.ts'
import { TRAFFIC } from './config.ts'
import { KT, toWorld, trackToAngle } from './geo.ts'
import type { Feature, MapData } from './map-data.ts'
import { modelFor, type Model } from './plane-art.ts'
import type { AircraftResponse, Flight, FlightsResponse, LiveAircraft } from './types.ts'

export interface Plane {
	id: string
	live: LiveAircraft | null
	flight: Flight | null
	/** For an aircraft that has arrived: its next departure, when the board knows it. */
	next: Flight | null
	/** The stand it stands at, when parked by the schedule or stopped on one. */
	stand: string | null
	x: number
	y: number
	angle: number
	/** Feet above the airfield, as drawn. */
	alt: number
	ground: boolean
	/** When the feeds last heard it (server clock, ms); null when placed from the schedule. */
	heard: number | null
	/** Drawn past its last report: the feeds have lost it for longer than the delay. */
	stale: boolean
	model: Model
	livery: Livery
	label: string
	/** Placed from the flight board, not tracked. */
	scheduled: boolean
	alpha: number
}

/** One report of a live aircraft, as the map needs it. */
interface Sample {
	a: LiveAircraft
	/** When it was made, on the server's clock (as `Fleet.now()`), ms. */
	t: number
	x: number
	y: number
	/** Velocity over the ground in the map frame, m/s; 0 when standing still. */
	vx: number
	vy: number
	/** Which way it points in the map frame: along its track when it is moving, else as it last did. */
	angle: number
	/** On the ground, and its height in feet: the feed's, with the flicker around a touchdown settled (see settle). */
	ground: boolean
	h: number
	/** Not a report: where it was drawn when a report came after the playback had run past the last one. The way on
	 * starts from here, so the aircraft goes on from where it is rather than jumping to where the new report puts it. */
	held?: boolean
}

interface Track {
	plane: Plane
	/** Its reports, oldest first: half a minute before the playback time, up to the newest. */
	samples: Sample[]
	/** Taken up when nothing was playing (the page had just opened, or come back): drawn at once, worked back from its
	 * first report, rather than waiting for the playback to reach it. */
	backfill: boolean
	/** Where it is drawn, smoothed: metres, and feet above the field; NaN until its first frame. */
	sx: number
	sy: number
	sh: number
	/** The report whose facts the plane shows (speed, rate, ground), and the newest one when that was chosen. */
	shown: Sample | null
	shownWith: Sample | null
}

/** Where a track is at the playback time, before smoothing. */
interface State {
	x: number
	y: number
	h: number
	ground: boolean
	angle: number
	/** The report it is drawn from (the one before the playback time). */
	sample: Sample
}

const MIN = 60_000
const GONE_FLIGHTS = new Set(['결항', '회항'])

const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))

/** How fast an aircraft first reported in the air climbed from the runway, ft/s: as it says, but at least a gentle
 * airliner's climb, so that a late first report (or one without a rate) does not stretch its lift-off down the runway. */
const liftoffClimb = (s: Sample) => Math.max(s.a.rate ?? 0, 1500) / 60

export class Fleet {
	private tracks = new Map<string, Track>()
	private parked = new Map<string, Plane>()
	private flights: FlightsResponse | null = null
	private byReg = new Map<string, Flight[]>()
	private byKey = new Map<string, Flight[]>()
	private offset = 0
	private synced = false
	private latest = 0
	private parkedAt = 0
	private ingestedAt = 0

	private map: MapData

	constructor(map: MapData) {
		this.map = map
	}

	/** Now on the server's clock (the feeds' timestamps are on it). */
	now() {
		// Never backwards: everything on the map is carried forward from its report by this clock.
		this.latest = Math.max(this.latest, Date.now() + this.offset)
		return this.latest
	}

	get flightData() {
		return this.flights
	}

	// ─── Live aircraft ──────────────────────────────────────────────────────────────────────────────────────

	ingest(res: AircraftResponse) {
		// The server's clock against ours. An answer is stamped before it sets off, so it reads at most as late as the
		// server's clock when it arrives, less by however long it took to come: the largest is the truest. It is let
		// down only slowly (a millisecond an answer), so the clock never steps with one answer's slow journey.
		const offset = res.now - Date.now()
		this.offset = this.synced ? Math.max(offset, this.offset - 1) : offset
		this.synced = true
		const now = this.now()
		// Nothing has been playing for longer than the delay (the page has just opened, or was hidden): start again,
		// with every aircraft drawn at once from what it reports now.
		const fresh = now - this.ingestedAt > TRAFFIC.delaySec * 1000
		const before = fresh ? new Map(this.tracks) : null
		if (fresh) this.tracks.clear()
		this.ingestedAt = now
		for (const a of res.aircraft) {
			let t = this.tracks.get(a.hex)
			const last = t?.samples[t.samples.length - 1]
			if (t && last && a.posAt <= last.t) {
				// Nothing newer: only what it adds about which aircraft it is.
				last.a = { ...last.a, callsign: last.a.callsign ?? a.callsign, reg: last.a.reg ?? a.reg }
				t.shownWith = null
				continue
			}
			const [x, y] = toWorld(a.lat, a.lon)
			const speed = (a.gs ?? 0) * KT
			const moving = speed > 1.5
			const track = a.track != null && (moving || !a.ground) ? trackToAngle(a.track) : null
			const angle = track ?? last?.angle ?? this.standNear(x, y)?.a ?? 0
			const s: Sample = { a, t: a.posAt, x, y, vx: moving ? Math.cos(angle) * speed : 0, vy: moving ? Math.sin(angle) * speed : 0, angle, ground: a.ground, h: a.ground ? 0 : a.height }
			// Reports too far apart are not joined (how it went between them is anyone's guess): taken up afresh.
			const gap = last ? (s.t - last.t) / 1000 : 0
			const joins = last && gap <= (last.ground && s.ground ? TRAFFIC.lostGroundSec : TRAFFIC.longestGapSec)
			if (!t || !joins) {
				const plane = t?.plane ?? before?.get(a.hex)?.plane ?? this.newPlane(a.hex, a, x, y, angle)
				t = { plane, samples: [], backfill: fresh || !!t, sx: NaN, sy: NaN, sh: NaN, shown: null, shownWith: null }
				this.tracks.set(a.hex, t)
			} else {
				const T = now - TRAFFIC.delaySec * 1000
				if (last && T > last.t && T < s.t) {
					// The playback has run past its last report (the feeds were silent for longer than the delay) and
					// is holding it, or carrying it on: from here it goes on towards the new report.
					const st = this.state(t, T)
					const going = (T - last.t) / 1000 < (last.ground ? TRAFFIC.carryGroundSec : TRAFFIC.carryAirborneSec)
					t.samples.push({ a: last.a, t: T, x: st.x, y: st.y, vx: going ? last.vx : 0, vy: going ? last.vy : 0, angle: st.angle, ground: st.ground, h: st.h, held: true })
				}
			}
			t.samples.push(s)
			this.settle(t)
			t.plane.heard = s.t
			// The flight it is on is judged from its newest report.
			this.describe(t.plane, a)
		}
	}

	/**
	 * Settles the feeds' on-ground flag around touchdowns and lift-offs, where it cannot be taken as it comes. The feeds
	 * put together fields of different ages (a position seconds old beside a fresh altitude), and the flag flickers:
	 *   - a report of a few feet up just after one on the ground is still on the ground (rolling out, or bouncing on
	 *     its gear) unless the aircraft goes on to climb away within the next few seconds;
	 *   - the first report in the air says how high it already is and how fast it climbs, so when it must have lifted
	 *     off: reports on the ground after that are already climbing;
	 *   - likewise the last report in the air says how soon, at the most, it can be down: reports on the ground
	 *     before that are still coming down.
	 * Played back half a minute late, the reports these depend on are known before any of them is drawn.
	 */
	private settle(t: Track) {
		const S = t.samples
		const from = S[S.length - 1].t - 25_000
		let first = S.length
		for (let i = S.length - 1; i >= 0 && S[i].t >= from; i--) first = i
		for (let i = first; i < S.length; i++) {
			if (S[i].held) continue
			S[i].ground = S[i].a.ground
			S[i].h = S[i].a.ground ? 0 : S[i].a.height
		}
		for (let i = first; i < S.length; i++) {
			const s = S[i]
			if (s.held || s.ground || s.h >= 100) continue
			let groundBefore = false
			for (let j = i - 1; j >= 0 && s.t - S[j].t <= 20_000; j--) if (S[j].a.ground) groundBefore = true
			if (!groundBefore) continue
			let climbs = false
			for (let k = i + 1; k < S.length && S[k].t - s.t <= 20_000; k++) if (!S[k].a.ground && S[k].a.height > 200) climbs = true
			if (!climbs) {
				s.ground = true
				s.h = 0
			}
		}
		for (let i = Math.max(1, first); i < S.length; i++) {
			const s1 = S[i]
			if (s1.ground || !S[i - 1].ground) continue
			// Lift-off: at its climb rate (at least a gentle one), it left the ground this long before this report.
			const climb = liftoffClimb(s1)
			const lifted = s1.t - (s1.h / climb) * 1000
			for (let j = i - 1; j >= 0 && S[j].ground && !S[j].held && S[j].t > lifted; j--) {
				S[j].ground = false
				S[j].h = ((S[j].t - lifted) / 1000) * climb
			}
		}
		for (let i = Math.max(0, first - 1); i < S.length - 1; i++) {
			const s0 = S[i]
			if (s0.ground || !S[i + 1].ground) continue
			// Touchdown: coming down at its reported rate (at least a steep approach's), it cannot be down before this.
			const sink = Math.max(-(s0.a.rate ?? 0), 1000) / 60
			const down = s0.t + (s0.h / sink) * 1000
			for (let k = i + 1; k < S.length && S[k].ground && !S[k].held && S[k].t < down; k++) {
				S[k].ground = false
				S[k].h = s0.h - ((S[k].t - s0.t) / 1000) * sink
			}
		}
	}

	private newPlane(id: string, a: LiveAircraft | null, x: number, y: number, angle: number): Plane {
		return { id, live: a, flight: null, next: null, stand: null, x, y, angle, alt: a?.height ?? 0, ground: a?.ground ?? true, heard: a?.posAt ?? null, stale: false, model: modelFor(null), livery: PLAIN, label: '', scheduled: !a, alpha: 0 }
	}

	/** Where a track is at playback time `T`. */
	private state(t: Track, T: number): State {
		const S = t.samples
		const first = S[0]
		if (T < first.t) {
			// Before its first report (just taken up, with nothing played yet): worked back from it along its track.
			// On the ground slowly, it is left where it is: taxiing aircraft turn too often to be worked back.
			const back = first.ground && (first.a.gs ?? 0) < 40 ? 0 : (first.t - T) / 1000
			const h = Math.max(0, first.h - ((first.a.rate ?? 0) / 60) * back)
			return { x: first.x - first.vx * back, y: first.y - first.vy * back, h, ground: first.ground || h === 0, angle: first.angle, sample: first }
		}
		let i = S.length - 1
		while (i > 0 && S[i].t > T) i--
		const s0 = S[i]
		const s1 = S[i + 1]
		if (!s1) {
			// Past its newest report (lost for longer than the delay): carried on along its track for a while, in the
			// air until it is dropped (an aircraft does not hover), on the ground only briefly.
			const dt = Math.min((T - s0.t) / 1000, s0.ground ? TRAFFIC.carryGroundSec : TRAFFIC.carryAirborneSec)
			return { x: s0.x + s0.vx * dt, y: s0.y + s0.vy * dt, h: s0.h, ground: s0.ground, angle: s0.angle, sample: s0 }
		}
		const g = (s1.t - s0.t) / 1000
		const since = (T - s0.t) / 1000
		const u = since / g
		// Between two reports, along the curve their velocities describe when those agree with the way it went; when
		// they do not (a position is off, as multilateration's often are), straight.
		const dx = s1.x - s0.x
		const dy = s1.y - s0.y
		const agree = Math.hypot(dx - ((s0.vx + s1.vx) / 2) * g, dy - ((s0.vy + s1.vy) / 2) * g) <= Math.max(25, 0.25 * Math.hypot(dx, dy))
		let x: number, y: number
		if (agree) {
			const u2 = u * u
			const u3 = u2 * u
			const h00 = 2 * u3 - 3 * u2 + 1
			const h10 = u3 - 2 * u2 + u
			const h01 = -2 * u3 + 3 * u2
			const h11 = u3 - u2
			x = h00 * s0.x + h10 * g * s0.vx + h01 * s1.x + h11 * g * s1.vx
			y = h00 * s0.y + h10 * g * s0.vy + h01 * s1.y + h11 * g * s1.vy
		} else {
			x = s0.x + dx * u
			y = s0.y + dy * u
		}
		let h: number
		if (s0.ground && s1.ground) h = 0
		else if (s1.ground) {
			// Coming down to touch at the later report: at its rate of descent, or faster if it must, to be on the
			// ground by then; then rolling. (A straight line would have it float down the whole runway when the feeds
			// next hear it far along.)
			const rate = s0.a.rate != null && s0.a.rate < -200 ? s0.a.rate / 60 : -700 / 60
			h = Math.max(0, s0.h + Math.min(rate, -s0.h / g) * since)
		} else if (s0.ground) {
			// Lifting off before the later report: rolling until it must climb to be up there by then.
			const rate = Math.max(liftoffClimb(s1), s1.h / g)
			h = Math.max(0, s1.h - rate * (g - since))
		} else h = s0.h + (s1.h - s0.h) * u
		const ground = (s0.ground || s1.ground) && h === 0
		return { x, y, h, ground, angle: s0.angle + angleDiff(s0.angle, s1.angle) * u, sample: s0 }
	}

	/** The nearest stand with a known heading, within `within` metres. */
	private standNear(x: number, y: number, within = 30): Feature | null {
		let best: Feature | null = null
		let bestD = within * within
		for (const s of this.map.stands.values()) {
			const d = (s.g[0] - x) ** 2 + (s.g[1] - y) ** 2
			if (d < bestD && s.a != null) {
				best = s
				bestD = d
			}
		}
		return best
	}

	// ─── The flight board ───────────────────────────────────────────────────────────────────────────────────

	setFlights(res: FlightsResponse) {
		if (!res.departures.length && !res.arrivals.length && this.flights?.departures.length) {
			// A failed refresh: keep what we had, with the error for the status line.
			this.flights = { ...this.flights, error: res.error }
			return
		}
		this.flights = res
		this.byReg.clear()
		this.byKey.clear()
		const add = (m: Map<string, Flight[]>, k: string | null, f: Flight) => {
			if (!k) return
			const list = m.get(k)
			if (list) list.push(f)
			else m.set(k, [f])
		}
		for (const f of [...res.departures, ...res.arrivals]) {
			add(this.byReg, regKey(f.reg), f)
			add(this.byKey, flightKey(f.flight), f)
			for (const c of f.codeshares) add(this.byKey, flightKey(c), f)
		}
		for (const t of this.tracks.values()) this.describe(t.plane)
		this.parkedAt = 0
	}

	private time(f: Flight) {
		return f.estimated ?? f.scheduled ?? 0
	}

	/** The flight a live aircraft is flying now, if the board has it. */
	private matchFlight(a: LiveAircraft): Flight | null {
		const now = this.now()
		const cands = new Set([...(this.byReg.get(regKey(a.reg) ?? '') ?? []), ...(this.byKey.get(flightKey(a.callsign) ?? '') ?? [])])
		let best: Flight | null = null
		let bestScore = Infinity
		for (const f of cands) {
			const dt = (this.time(f) - now) / MIN // minutes until the board's time
			let score: number
			if (f.direction === 'dep') {
				if (a.ground) score = dt >= -45 && dt <= 240 ? Math.abs(dt) : Infinity
				else score = dt >= -120 && dt <= 20 ? Math.abs(dt) * (a.rate != null && a.rate > 300 ? 0.5 : 1) : Infinity
			} else {
				if (a.ground) score = dt >= -90 && dt <= 15 ? Math.abs(dt) * 1.5 : Infinity
				else score = dt >= -45 && dt <= 180 ? Math.abs(dt) * (a.rate != null && a.rate < -300 ? 0.5 : 1) : Infinity
			}
			if (score < bestScore) {
				bestScore = score
				best = f
			}
		}
		return best
	}

	private nextDeparture(f: Flight): Flight | null {
		const reg = regKey(f.reg)
		if (!reg || !this.flights) return null
		let best: Flight | null = null
		for (const d of this.byReg.get(reg) ?? []) {
			if (d.direction !== 'dep' || this.time(d) <= this.time(f) || GONE_FLIGHTS.has(d.remark ?? '')) continue
			if (!best || this.time(d) < this.time(best)) best = d
		}
		return best
	}

	/** Fills in a plane's flight, type, colours and label from what is known of it. */
	private describe(p: Plane, a = p.live) {
		if (a) {
			p.flight = this.matchFlight(a)
			p.next = p.flight?.direction === 'arr' ? this.nextDeparture(p.flight) : null
		}
		const f = p.flight
		p.model = modelFor(a?.type, f?.aircraftType, a?.category)
		p.livery = airlineOf(f?.flight ?? a?.callsign)?.livery ?? PLAIN
		p.label = f?.flight ?? a?.callsign ?? a?.reg ?? p.id.toUpperCase()
	}

	// ─── Parked by the schedule ─────────────────────────────────────────────────────────────────────────────

	private standFor(f: Flight): Feature | null {
		const stands = this.map.stands
		if (f.stand) {
			const ref = f.stand.trim().toUpperCase().replace(/^0+(?=\d)/, '')
			const s = stands.get(ref) ?? stands.get(ref.replace(/[LRC]$/, '')) ?? stands.get(ref.replace(/^[A-Z]+/, ''))
			if (s) return s
		}
		// No stand, or one the map lacks: the stand nearest its gate.
		const gate = f.gate ? this.map.gates.get(f.gate.replace(/^0+(?=\d)/, '')) : null
		if (!gate) return null
		let best: Feature | null = null
		let bestD = 90 * 90
		for (const s of stands.values()) {
			const d = (s.g[0] - gate.g[0]) ** 2 + (s.g[1] - gate.g[1]) ** 2
			if (d < bestD) {
				best = s
				bestD = d
			}
		}
		return best
	}

	private placeParked(now: number) {
		const fl = this.flights
		const placed = new Map<string, { flight: Flight; next: Flight | null; stand: Feature }>()
		const regs = new Set<string>()
		if (fl) {
			// Departures first: an aircraft is on its stand from a couple of hours before it leaves.
			for (const f of fl.departures) {
				const t = this.time(f)
				if (f.remark === '출발' || GONE_FLIGHTS.has(f.remark ?? '')) continue
				if (now < t - TRAFFIC.departureBeforeMin * MIN || now > t + TRAFFIC.departureAfterMin * MIN) continue
				const stand = this.standFor(f)
				if (!stand || placed.has(stand.ref!)) continue
				placed.set(stand.ref!, { flight: f, next: null, stand })
				const r = regKey(f.reg)
				if (r) regs.add(r)
			}
			// Then arrivals that are in and have not left again under another flight number.
			for (const f of fl.arrivals) {
				const t = this.time(f)
				if (GONE_FLIGHTS.has(f.remark ?? '')) continue
				const arrived = f.remark === '도착' || (f.remark !== '지연' && t + TRAFFIC.arrivalSettledMin * MIN < now)
				if (!arrived || now > t + TRAFFIC.arrivalUntilMin * MIN) continue
				const r = regKey(f.reg)
				if (r && regs.has(r)) continue
				const stand = this.standFor(f)
				if (!stand || placed.has(stand.ref!)) continue
				placed.set(stand.ref!, { flight: f, next: this.nextDeparture(f), stand })
			}
		}
		const next = new Map<string, Plane>()
		for (const [ref, { flight, next: nf, stand }] of placed) {
			const id = `stand:${ref}`
			const p = this.parked.get(id) ?? this.newPlane(id, null, 0, 0, 0)
			p.flight = flight
			p.next = nf
			p.stand = ref
			p.live = null
			p.ground = true
			p.alt = 0
			p.heard = null
			p.stale = false
			this.describe(p)
			// The stand point is where the nose wheel stops; the airframe's middle is behind it.
			const a = stand.a ?? 0
			const back = p.model.len * 0.38
			p.x = stand.g[0] - Math.cos(a) * back
			p.y = stand.g[1] - Math.sin(a) * back
			p.angle = a
			next.set(id, p)
		}
		this.parked = next
	}

	// ─── Each frame ─────────────────────────────────────────────────────────────────────────────────────────

	/** Moves everything to `now` and returns what to draw. */
	update(dtMs: number): Plane[] {
		const now = this.now()
		if (now - this.parkedAt > 30_000) {
			this.placeParked(now)
			this.parkedAt = now
		}
		const out: Plane[] = []
		const live: Plane[] = []
		// The feeds are played back this far behind.
		const T = now - TRAFFIC.delaySec * 1000
		const smooth = 1 - Math.exp(-dtMs / TRAFFIC.smoothingMs)
		const turn = 1 - Math.exp(-dtMs / 350)
		const turnAir = 1 - Math.exp(-dtMs / 800)
		const maxTurn = ((TRAFFIC.maxTurnDegPerSec * Math.PI) / 180) * (dtMs / 1000)
		const appear = 1 - Math.exp(-dtMs / 400)
		for (const [hex, t] of this.tracks) {
			const p = t.plane
			const S = t.samples
			while (S.length > 2 && S[1].t < T - 30_000) S.shift()
			const newest = S[S.length - 1]
			const age = T - newest.t
			// The feeds lose aircraft on the ground often and briefly: keep those longer.
			const limit = (newest.ground ? TRAFFIC.lostGroundSec : TRAFFIC.lostAirborneSec) * 1000
			if (age > limit) {
				this.tracks.delete(hex)
				continue
			}
			// First heard while the map was playing: it appears when the playback reaches its first report.
			if (!t.backfill && T < S[0].t) continue
			const st = this.state(t, T)
			// Followed closely rather than exactly: rounds off the corners where one report meets the next, and the
			// steps of altitudes reported to the nearest 25 ft.
			const [px, py] = [t.sx, t.sy]
			if (Number.isNaN(t.sx) || Math.hypot(st.x - t.sx, st.y - t.sy) > 2000) {
				t.sx = st.x
				t.sy = st.y
				t.sh = st.h
			} else {
				t.sx += (st.x - t.sx) * smooth
				t.sy += (st.y - t.sy) * smooth
				t.sh += (st.h - t.sh) * smooth
			}
			p.x = t.sx
			p.y = t.sy
			p.alt = t.sh
			p.ground = st.ground
			p.stale = T > newest.t
			if (t.shown !== st.sample || t.shownWith !== newest) {
				// The facts of the report it is drawn from, with the newest word on which aircraft it is.
				const a = st.sample.a
				const n = newest.a
				p.live = { ...a, callsign: a.callsign ?? n.callsign, reg: a.reg ?? n.reg, type: a.type ?? n.type, desc: a.desc ?? n.desc, operator: a.operator ?? n.operator, year: a.year ?? n.year }
				t.shown = st.sample
				t.shownWith = newest
			}
			p.stand = null
			let aim = st.angle
			if (st.ground && (st.sample.a.gs ?? 0) < 2) {
				// Stopped on a stand: face the way the stand faces.
				const s = this.standNear(p.x, p.y, 22)
				if (s) {
					aim = s.a!
					p.stand = s.ref ?? null
				}
			}
			if (st.ground) p.angle += angleDiff(p.angle, aim) * turn
			else {
				// In the air the nose points the way it is drawn moving.
				const v = dtMs > 0 && !Number.isNaN(px) ? Math.hypot(p.x - px, p.y - py) / (dtMs / 1000) : 0
				if (v > 20) aim = Math.atan2(p.y - py, p.x - px)
				p.angle += Math.max(-maxTurn, Math.min(maxTurn, angleDiff(p.angle, aim) * turnAir))
			}
			const fadeOut = Math.max(0, Math.min(1, (limit - age) / 8000))
			p.alpha = Math.min(fadeOut, p.alpha + (1 - p.alpha) * appear)
			live.push(p)
			out.push(p)
		}
		// A scheduled aircraft gives way to one the feeds can see: the same airframe or flight, or anything on
		// the ground at its stand.
		for (const p of this.parked.values()) {
			const f = p.flight!
			const fr = regKey(f.reg)
			const hidden = live.some((l) => (l.flight && (l.flight.fid === f.fid || l.next?.fid === f.fid)) || (fr && regKey(l.live?.reg) === fr) || (l.ground && (l.x - p.x) ** 2 + (l.y - p.y) ** 2 < 55 * 55))
			const target = hidden ? 0 : 1
			p.alpha += (target - p.alpha) * appear
			if (p.alpha > 0.02) out.push(p)
		}
		return out
	}

	/** The plane carrying a flight (as its current or next flight), if it is on the map. */
	planeForFlight(f: Flight, planes: Plane[]): Plane | null {
		return planes.find((p) => p.alpha > 0.5 && (p.flight?.fid === f.fid || p.next?.fid === f.fid)) ?? null
	}

	/** Finds a plane by flight number (any codeshare), callsign or registration. */
	search(q: string, planes: Plane[]): Plane | null {
		const key = flightKey(q)
		const reg = regKey(q)
		return (
			planes.find(
				(p) =>
					p.alpha > 0.5 &&
					((key && [p.flight?.flight, ...(p.flight?.codeshares ?? []), p.next?.flight, p.live?.callsign].some((c) => flightKey(c) === key)) ||
						(reg && (regKey(p.live?.reg) === reg || regKey(p.flight?.reg) === reg)) ||
						p.id === q.toLowerCase()),
			) ?? null
		)
	}

	/** Flights on the board matching a search, for when no aircraft on the map does. */
	searchBoard(q: string): Flight | null {
		const key = flightKey(q)
		if (!key) return null
		const list = this.byKey.get(key) ?? []
		const now = this.now()
		return list.sort((a, b) => Math.abs(this.time(a) - now) - Math.abs(this.time(b) - now))[0] ?? null
	}
}

