// The map's frame: metres from the airport's reference point, x to the right of the screen and y down, turned so
// that true heading `heading` points up the screen (the same frame scripts/build-map.mjs writes the map in).

const DEG = Math.PI / 180

let origin = { lat: 37.4602, lon: 126.4407 }
let heading = 34 * DEG
let mPerLat = 110540
let mPerLon = 111320 * Math.cos(origin.lat * DEG)

export function setFrame(o: { lat: number; lon: number }, headingDeg: number) {
	origin = o
	heading = headingDeg * DEG
	mPerLon = 111320 * Math.cos(origin.lat * DEG)
	mPerLat = 110540
}

export function toWorld(lat: number, lon: number): [number, number] {
	const e = (lon - origin.lon) * mPerLon
	const n = (lat - origin.lat) * mPerLat
	const c = Math.cos(heading)
	const s = Math.sin(heading)
	return [e * c - n * s, -(n * c + e * s)]
}

/** A true track or heading (degrees) as an angle in the map frame (radians, from +x towards +y). */
export function trackToAngle(trackDeg: number): number {
	return trackDeg * DEG - heading - Math.PI / 2
}

/** A direction in the map frame as a true heading in degrees, 0–360. */
export function angleToTrack(angle: number): number {
	return (((angle + heading + Math.PI / 2) / DEG) % 360 + 360) % 360
}

export const KT = 0.514444 // metres per second in a knot
export const FT = 0.3048
