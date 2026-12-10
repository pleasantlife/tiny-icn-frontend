// What the API sends the page: the contract between tiny-icn-backend and tiny-icn-frontend.
// The same file is in both repositories, as tiny-icn-backend/src/contract.ts and tiny-icn-frontend/src/types.ts:
// change both together, so that each side's type check sees what the other sends or expects.

export interface LiveAircraft {
	hex: string
	callsign: string | null
	reg: string | null
	/** ICAO type designator, e.g. B77W. */
	type: string | null
	/** Long type name when the feed knows it, e.g. "BOEING 777-300ER". */
	desc: string | null
	/** Year built, when the feed knows it. */
	year: number | null
	operator: string | null
	category: string | null
	lat: number
	lon: number
	ground: boolean
	/** Barometric (pressure) altitude in feet, as the aircraft reports it; 0 on the ground. */
	alt: number
	/** Feet above the airfield: the barometric altitude put right for the day's pressure (`qnh`); 0 on the ground. */
	height: number
	/** Ground speed in knots. */
	gs: number | null
	/** True track over the ground, degrees. */
	track: number | null
	/** Vertical rate, feet per minute. */
	rate: number | null
	squawk: string | null
	/** When the position was received, epoch milliseconds. */
	posAt: number
	source: 'adsb.fi' | 'adsb.lol'
}

export interface FeedStatus {
	ok: boolean
	at: number | null
	count?: number
	error?: string
	/** Not being asked: kept in reserve for when the main feed fails (adsb.lol, while adsb.fi answers). */
	standby?: boolean
}

export interface AircraftResponse {
	now: number
	feeds: Record<string, FeedStatus>
	/** The day's sea-level pressure (hPa) the heights were put right by, from the altimeter settings of aircraft low
	 * over the area; null until one has reported it. */
	qnh: number | null
	aircraft: LiveAircraft[]
}

export type Terminal = 'T1' | 'CA' | 'T2' | 'CARGO' | null

export interface Flight {
	fid: string
	direction: 'dep' | 'arr'
	/** IATA flight number, e.g. KE017. */
	flight: string
	airline: string
	/** For a codeshare (slave) entry, the operating flight; else null. */
	master: string | null
	/** Codeshare flight numbers sold on this flight (filled in on masters). */
	codeshares: string[]
	/** The other airport: destination for departures, origin for arrivals. */
	airportCode: string
	airport: string
	/** Epoch milliseconds. */
	scheduled: number | null
	estimated: number | null
	gate: string | null
	stand: string | null
	terminal: Terminal
	remark: string | null
	cargo: boolean
	international: boolean
	/** IATA aircraft type code, e.g. 77W. */
	aircraftType: string | null
	reg: string | null
	checkin: string | null
	carousel: string | null
	exit: string | null
}

export interface FlightsResponse {
	configured: boolean
	updatedAt: number | null
	error?: string
	departures: Flight[]
	arrivals: Flight[]
}

export interface ParkingLot {
	name: string
	parked: number
	total: number
	updatedAt: number | null
}

export interface ParkingResponse {
	configured: boolean
	updatedAt: number | null
	error?: string
	lots: ParkingLot[]
}
