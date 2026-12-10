// The sun's height over the airport, for dusk and night (the NOAA almanac's low-precision formulas, good to a
// fraction of a degree), and how dark the map should be for it.

const RAD = Math.PI / 180

export function sunElevation(ms: number, lat: number, lon: number): number {
	const d = ms / 86400000 - 10957.5 // days since J2000.0
	const g = (357.529 + 0.98560028 * d) * RAD
	const q = 280.459 + 0.98564736 * d
	const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD
	const e = (23.439 - 0.00000036 * d) * RAD
	const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L))
	const dec = Math.asin(Math.sin(e) * Math.sin(L))
	const gmst = (18.697374558 + 24.06570982441908 * d) % 24
	const ha = (gmst * 15 + lon) * RAD - ra
	return Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(ha)) / RAD
}

/** 0 in daylight, 1 once the sun is 6° under the horizon (civil twilight's end); ?sky=day|dusk|night overrides. */
export function darkness(ms: number, lat: number, lon: number): number {
	const sky = new URLSearchParams(location.search).get('sky')
	if (sky === 'night') return 1
	if (sky === 'dusk') return 0.5
	if (sky === 'day') return 0
	return Math.max(0, Math.min(1, -sunElevation(ms, lat, lon) / 6 + 0.15))
}
