// Downloads the OpenStreetMap features around Incheon Airport from Overpass into data/osm-raw.json.
// Run `npm run osm` again only when the map should pick up OSM edits; build-map.mjs turns the raw file into the
// projected, simplified map the page draws.
import { writeFile } from 'node:fs/promises'

// south, west, north, east: all of the airport island west of the Yeongjong town centre, with a margin of sea.
export const BBOX = [37.395, 126.355, 37.53, 126.53]

const b = BBOX.join(',')
const query = `[out:json][timeout:180];
(
  way["aeroway"](${b}); relation["aeroway"](${b});
  node["aeroway"~"parking_position|gate|holding_position|windsock|navigationaid"](${b});
  way["building"](${b}); relation["building"](${b});
  way["landuse"](${b}); relation["landuse"](${b});
  way["natural"](${b}); relation["natural"](${b});
  way["leisure"](${b}); relation["leisure"](${b});
  way["amenity"="parking"](${b}); relation["amenity"="parking"](${b});
  way["highway"](${b});
  way["railway"](${b});
  way["waterway"](${b});
  way["man_made"](${b});
);
out geom;`

// Public Overpass servers turn queries away when busy: try each mirror in turn, backing off between rounds.
const MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
let res
for (let round = 0; round < 4 && !res; round++) {
	for (const url of MIRRORS) {
		try {
			const r = await fetch(url, {
				method: 'POST',
				headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'tiny-icn/0.1 (map build script)' },
				body: 'data=' + encodeURIComponent(query),
			})
			if (r.ok) { res = r; break }
			console.warn(`${url}: ${r.status}`)
		} catch (e) {
			console.warn(`${url}: ${e.message}`)
		}
	}
	if (!res) await new Promise((ok) => setTimeout(ok, 5000 * 2 ** round))
}
if (!res) throw new Error('every Overpass mirror refused the query; try again later')
const json = await res.json()
await writeFile(new URL('../data/osm-raw.json', import.meta.url), JSON.stringify(json))
console.log(`saved ${json.elements.length} elements`)
