// The values to turn to change how Tiny ICN looks and behaves, in one place. Distances are in metres, angles in
// degrees, scales in CSS pixels per metre, and each time is in the unit its name says.
//
// Not here: facts (an aircraft type's span, a parking bay's width), which stay with the code that uses them; the
// palette (paint.ts); and the API server's settings (the API key, how often it asks each feed), in tiny-icn-backend.

/** The camera: how far out, how close in, where it may go, how it tilts. */
export const VIEW = {
	/** The farthest out: the screen's diagonal spans this much ground (17 km: Yeongjong Island and its shore). */
	widest: 17_000,
	/** The closest in, at the point looked at (8: a car is about 36 px long). */
	closest: 8,
	/** How far past the runways' ends the middle of the view may go. */
	roam: 5_000,
	/** Tilt from looking straight down: at the start and when the compass is pressed. */
	pitch: 50,
	/** The steepest tilt. Kept below 90° minus half the field of view, so the horizon never shows. */
	maxPitch: 68,
	/** The vertical field of view: narrow, so the airport reads as a model seen from a little way off. */
	fov: 30,
}

/** Picking an aircraft: the camera flies to it, at least this close. */
export const FOCUS = {
	/** Scale for an aircraft on the ground, and for one in the air (seen from further, with room to move). */
	ground: 1.1,
	air: 0.35,
	flightMs: 900,
}

/** What is drawn, and from how near. */
export const SHOW = {
	/** An aircraft is never drawn shorter than this, however far out, in CSS px. */
	planeMinPx: 15,
	/** Cars stand up in 3D once one would be this long on screen, in CSS px; further out they are painted flat. */
	carMinPx: 4.5,
	/** Labels for aircraft taxiing and parked appear once the aircraft reaches this far on screen at its true size,
	 * in CSS px (flying aircraft and the selected one are always labelled). */
	taxiingLabelPx: 2.5,
	parkedLabelPx: 8,
	/** Stand numbers appear from this scale. */
	standNumbers: 1.4,
}

/** Aircraft from the feeds: how they are played back, how long a lost signal is kept, and when the board puts an
 * aircraft on its stand. */
export const TRAFFIC = {
	/** Aircraft are drawn this far behind the feeds. Each is then drawn between two reports it has already had,
	 * never guessed ahead of the last one (a guess that, near the ground, came down too soon and was pulled back up),
	 * and a touchdown is known before it is drawn. Long enough to see across the feeds' usual gaps. */
	delaySec: 30,
	/** The drawn aircraft follows its path this closely: a short lag that rounds off the corners where one report
	 * meets the next, and the steps of altitudes reported to the nearest 25 ft. */
	smoothingMs: 600,
	/** Reports in the air further apart than this are not joined: the aircraft is taken up afresh from the later one.
	 * (On the ground they are joined as long as the aircraft is kept, `lostGroundSec`.) */
	longestGapSec: 90,
	/** A track with no new report is dropped after this long past its last report, as played back: soon in the
	 * air, later on the ground, where receivers hear aircraft less well. */
	lostAirborneSec: 60,
	lostGroundSec: 240,
	/** A departure stands on its stand from this long before its time to this long after (unless it has left). */
	departureBeforeMin: 150,
	departureAfterMin: 45,
	/** An arrival is on its stand once the board says it has arrived, or this long after its time if the board has
	 * not said it is late; and it stays until this long after its time. */
	arrivalSettledMin: 10,
	arrivalUntilMin: 100,
	/** Played past its last report, an aircraft is carried on along its track at its speed for at most this long; then
	 * it waits where it is. In the air that is until it is dropped (an aircraft does not hover); on the ground it soon
	 * stops, as taxiing aircraft stop and turn at any moment. */
	carryAirborneSec: 60,
	carryGroundSec: 6,
	/** How fast an aircraft in the air may turn on screen, at most: it turns onto a new track over a moment, and
	 * banks as it does. */
	maxTurnDegPerSec: 15,
}

/** How often the page asks the server for news. The server asks the feeds themselves only as often as .env says. */
export const POLL = {
	aircraftMs: 2_000,
	flightsMs: 60_000,
	parkingMs: 120_000,
}

/** Ground tiles: sharpness against memory and smoothness. */
export const TILES = {
	/** Time each frame may spend painting tiles still missing; more fills the view sooner but can stutter. */
	budgetMs: 8,
	/** Tiles kept on the GPU. */
	max: 150,
	/** Texels per CSS pixel at most: past 1.5 the memory grows faster than anyone can see. */
	maxDensity: 1.5,
}
