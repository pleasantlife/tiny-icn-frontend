import { Fleet, type Plane } from './aircraft.ts'
import { Camera, DEFAULT_PITCH } from './camera.ts'
import { FOCUS, POLL, VIEW } from './config.ts'
import { toWorld } from './geo.ts'
import { Hud, type View } from './hud.ts'
import { loadMap } from './map-data.ts'
import { Overlay } from './overlay.ts'
import { classifyLots, setOccupancy } from './parking.ts'
import { drawnHeight } from './plane-art.ts'
import { darkness } from './sky.ts'
import type { AircraftResponse, FlightsResponse, ParkingResponse } from './types.ts'
import { World } from './world.ts'

const welcome = document.getElementById('welcome')!

async function start() {
	const map = await loadMap('/map/icn.json')
	classifyLots(map)
	const cam = new Camera()

	const world = new World(map, document.getElementById('world') as HTMLCanvasElement)
	const labels = document.getElementById('labels') as HTMLCanvasElement
	const overlay = new Overlay(map, document.getElementById('glow') as HTMLCanvasElement, labels)
	const fleet = new Fleet(map)

	let selected: Plane | null = null
	let following = false
	let aircraft: AircraftResponse | null = null
	let flights: FlightsResponse | null = null
	let parking: ParkingResponse | null = null
	let planes: Plane[] = []

	const hud = new Hud(map, {
		selectFlight(f) {
			const p = fleet.planeForFlight(f, planes)
			if (p) select(p, true)
		},
		back() {
			select(null)
		},
		follow(on) {
			setFollow(on)
			if (on && selected) frame(selected)
		},
		search(q) {
			const p = fleet.search(q, planes)
			if (p) select(p, true)
			else hud.searchMiss(q, fleet.searchBoard(q))
		},
		viewChanged(v: View) {
			if (v !== 'plane' && selected) {
				selected = null
				setFollow(false)
			}
			if (v === 'departures' || v === 'arrivals') hud.renderBoards(fleet.flightData, (f) => fleet.planeForFlight(f, planes), fleet.now(), true)
			if (v === 'parking') hud.renderParking(parking)
		},
	})

	function setFollow(on: boolean) {
		following = on
		hud.setFollow(on)
		if (!on) cam.ground()
	}

	/** Centres the view on an aircraft, close enough in to see it. */
	function frame(p: Plane) {
		const s = Math.max(cam.s, p.ground ? FOCUS.ground : FOCUS.air)
		cam.flyTo(p.x, p.y, s, FOCUS.flightMs, cam.pitch, cam.bearing, drawnHeight(p.alt))
	}

	// The page to go back to from an aircraft: the board it was picked from, or the airport.
	let returnTo: View = 'airport'

	function select(p: Plane | null, fly = false) {
		selected = p
		if (!p) {
			setFollow(false)
			if (hud.view === 'plane') hud.show(returnTo)
			return
		}
		hud.renderPlane(p, fleet.now())
		if (hud.view !== 'plane') {
			returnTo = hud.view === 'departures' || hud.view === 'arrivals' ? hud.view : 'airport'
			hud.show('plane')
		}
		if (fly) frame(p)
	}

	// ─── Size ───────────────────────────────────────────────────────────────────────────────────────────────

	function resize() {
		const dpr = Math.min(2, window.devicePixelRatio || 1)
		cam.resize(window.innerWidth, window.innerHeight)
		world.resize(window.innerWidth, window.innerHeight, dpr)
		overlay.resize(window.innerWidth, window.innerHeight, dpr)
	}
	resize()
	window.addEventListener('resize', resize)

	// The opening view: the whole airfield, its four long runways, seen from the south and above.
	const runways = map.features.filter((f) => f.k === 'runway' && (f.len ?? 0) > 1000)
	const xs = runways.flatMap((f) => [f.g[0], f.g[f.g.length - 2]])
	const ys = runways.flatMap((f) => [f.g[1], f.g[f.g.length - 1]])
	// The view's middle stays over the island, never out over the open sea.
	const roam = VIEW.roam
	cam.bounds = [Math.min(...xs) - roam, Math.min(...ys) - roam, Math.max(...xs) + roam, Math.max(...ys) + roam]
	cam.fit(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), window.innerWidth < 600 ? 10 : 60)
	if (window.innerWidth >= 800) cam.set(cam.x - 140 / cam.s, cam.y, cam.s) // leave the panel its corner

	// ─── Pointer ────────────────────────────────────────────────────────────────────────────────────────────

	const gesture = cam.attach(labels)
	cam.onUserMove = () => {
		if (following) setFollow(false)
	}
	labels.addEventListener('click', (e) => {
		if (!gesture.wasClick()) return
		const p = overlay.hit(e.offsetX, e.offsetY)
		if (p) select(p)
		else if (selected) select(null)
	})
	labels.addEventListener('pointermove', (e) => {
		if (e.buttons) return
		labels.classList.toggle('clickable', overlay.hit(e.offsetX, e.offsetY) !== null)
	})

	// The compass points north on the screen; pressed, it turns the view back to north up and the opening tilt.
	const compass = document.getElementById('compass')!
	const [nx0, ny0] = toWorld(map.origin.lat, map.origin.lon)
	const [nx1, ny1] = toWorld(map.origin.lat + 0.01, map.origin.lon)
	const north = [(nx1 - nx0) / Math.hypot(nx1 - nx0, ny1 - ny0), (ny1 - ny0) / Math.hypot(nx1 - nx0, ny1 - ny0)]
	function pointCompass() {
		const [ax, ay] = cam.toScreen(cam.x, cam.y)
		const [bx, by] = cam.toScreen(cam.x + north[0] * 100, cam.y + north[1] * 100)
		compass.style.setProperty('--north', `${(Math.atan2(bx - ax, ay - by) * 180) / Math.PI}deg`)
	}
	compass.addEventListener('click', () => {
		if (following) setFollow(false)
		// The map's own up is the runways' slant, the map's heading east of north: turn the view back by as much.
		cam.flyTo(cam.x, cam.y, cam.s, 700, DEFAULT_PITCH, (map.heading * Math.PI) / 180)
	})

	// ─── Feeds ──────────────────────────────────────────────────────────────────────────────────────────────

	// The API runs on its own server: VITE_API_URL, set when the page is built, says where. Left unset, the page asks
	// its own origin, which in development is Vite passing /api on to the server.
	const api = (name: string) => `${(import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')}/api/${name}`

	async function poll<T>(url: string, every: number, use: (v: T) => void) {
		for (;;) {
			if (!document.hidden) {
				try {
					const res = await fetch(url)
					if (res.ok) use(await res.json())
				} catch {}
			}
			await new Promise((ok) => setTimeout(ok, every))
		}
	}
	poll<AircraftResponse>(api('aircraft'), POLL.aircraftMs, (r) => {
		aircraft = r
		fleet.ingest(r)
	})
	poll<FlightsResponse>(api('flights'), POLL.flightsMs, (r) => {
		fleet.setFlights(r)
		flights = fleet.flightData
		hud.renderBoards(flights, (f) => fleet.planeForFlight(f, planes), fleet.now(), true)
		const q = decodeURIComponent(location.hash.slice(1))
		if (q && !selected) {
			const p = fleet.search(q, planes)
			if (p) select(p, true)
		}
	})
	poll<ParkingResponse>(api('parking'), POLL.parkingMs, (r) => {
		parking = r
		hud.renderParking(r)
		// The car parks fill with cars as full as the feed says: repaint them when that changes.
		if (setOccupancy(r.lots)) {
			world.ground.clear()
			world.cars.rebuild()
		}
	})
	document.addEventListener('visibilitychange', () => {
		if (!document.hidden) fetch(api('aircraft')).then((r) => r.json()).then((r: AircraftResponse) => fleet.ingest(r), () => {})
	})

	// ─── Frames ─────────────────────────────────────────────────────────────────────────────────────────────

	let last = performance.now()
	let slowAt = 0
	let night = darkness(Date.now(), map.origin.lat, map.origin.lon)
	function loop(t: number) {
		const dt = Math.min(100, t - last)
		last = t
		planes = fleet.update(dt)
		if (selected && !planes.includes(selected)) {
			// It left the map (or the feeds lost it).
			select(null)
		}
		if (following && selected) cam.follow(selected.x, selected.y, drawnHeight(selected.alt), dt)
		if (cam.update(t, dt)) pointCompass()
		world.prepare(cam)
		overlay.draw(cam, world.render(cam, planes, dt, night), selected, night, Date.now())

		if (t - slowAt > 1000) {
			slowAt = t
			const now = fleet.now()
			night = darkness(Date.now(), map.origin.lat, map.origin.lon)
			if (selected) hud.renderPlane(selected, now)
			hud.renderStatus(aircraft, flights, parking, planes, now)
			hud.renderBoards(flights, (f) => fleet.planeForFlight(f, planes), now)
		}
		requestAnimationFrame(loop)
	}

	// For poking at the map from the console while developing.
	if (import.meta.env.DEV) Object.assign(window, { tiny: { cam, fleet, map, world, hud, select, frame, setOccupancy, planes: () => planes } })

	// Paint the opening view in full under the fog, then let the fog lift.
	world.prepare(cam, true)
	pointCompass()
	requestAnimationFrame((t) => {
		last = t
		loop(t)
		setTimeout(() => {
			welcome.classList.add('open')
			setTimeout(() => welcome.remove(), 2000)
		}, 400)
	})
}

start().catch((e) => {
	console.error(e)
	welcome.classList.add('failed')
})
