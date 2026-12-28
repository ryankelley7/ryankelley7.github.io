# Regional map data

These are approximate course locations for comparing trips from NYC. They are not navigation destinations. The point file is independent of the ranked list, saved records, prices and drive estimates. A course keeps its record ID even when it shares a site with another layout. Changing a point never silently revises a drive estimate.

## Course locations

Review date 2026-12-27. The [display points](src/locations.ts) are available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). Points marked OSM come from the regional worksheet dated 2026-12-26 and are credited to [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The comments retain the object type and ID. Verify a reference by appending the type and ID to `https://www.openstreetmap.org/`. The positions represent golf course areas, sometimes the same area for multiple layouts.

The app authors replaced the worksheet's inferred points and the third-party Pound Ridge point with public address matches, and checked the two Hamburg facilities and Mercer Oaks separately. The following locations are rounded to four decimal places for display. The Census matches use the [US Census Geocoder](https://geocoding.geo.census.gov/geocoder/). The NJ matches are derived from the [NJ Office of Information Technology, Office of GIS geocoder](https://www.nj.gov/njgin/edata/geocoding/). The rounding and association of layouts with sites are the work of NYC Public Golf.

| Facility | Address checked | Match |
| --- | --- | --- |
| [Ballyowen](https://www.crystalgolfresort.com/directions) | 137 Wheatsworth Road, Hamburg, NJ | NJ |
| [Crystal Springs and Wild Turkey](https://www.crystalgolfresort.com/directions) | 1 Wild Turkey Way, Hamburg, NJ | NJ |
| [Knob Hill](https://www.knobhillgolfclub.com/contact) | 1 Shinnecock Drive, Manalapan, NJ | NJ |
| [River Vale](https://www.rivervalecc.com/) | 660 Rivervale Road, River Vale, NJ | Census |
| [Mercer Oaks East and West](https://golfmercercounty.com/mercer-oaks/) | 725 Village Road West, West Windsor, NJ | Census |
| [Mansion Ridge](https://www.mansionridgegc.com/contact/) | 1292 Orange Turnpike, Monroe, NY | Census |
| [Pound Ridge](https://www.poundridgegolf.com/) | 18 High Ridge Road, Pound Ridge, NY | Census |

Each point was checked against the state outline and 2024 county subdivision boundaries. The town shown in the course list can be a mailing address in a different municipality. In particular, multiple resorts use Hamburg as a mailing address. Do not combine sites just because the towns match.

## Land and water

[The regional outline](src/region.json) uses US Census Bureau [2024 cartographic state boundaries](https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html) at 1:500,000 and [2024 TIGER/Line area water](https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html). Leaflet draws this file with app colours, without contacting a tile provider. Its BSD licence ships in [public/leaflet-LICENSE.txt](public/leaflet-LICENSE.txt).

To refresh the geography, use the following preparation steps outside the browser. Keep the result as a WGS84 GeoJSON FeatureCollection with one feature per state and its postal abbreviation in `properties.state`.

1. Clip `cb_2024_us_state_500k` to longitude -78 through -70 and latitude 37 through 44.5. This leaves margin at the pan limits.
2. Subtract the union of area water for counties 34003, 34017, 36005, 36027, 36047, 36061, 36071, 36079, 36081, 36085, 36087, 36111 and 36119. Keep MTFCC H3010, H2051 and H2053 features larger than 500,000 square metres and the Harlem River.
3. Keep land polygons over 0.0001 square degrees in the local area (-75.7, 39.9, -72.4, 41.8) and over 0.0018 elsewhere. Drop interior rings below 0.00015 square degrees. Snap to 0.0001 degree precision, simplify the coverage together to preserve state borders (Shapely coverage_simplify, tolerance 0.0028), and write exterior rings counterclockwise.
4. Check that all 50 points fall on the expected state's land, that Manhattan and the Hudson remain distinct and the first map load fits the compressed size budget.
