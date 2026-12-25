# EcoTwin campus data

The geographic databases in [campus.json](../public/campus.json) and [campuses](../public/campuses/) derive from [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors. It is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Attribute the map in the application and preserve the database license when distributing adaptations. This license statement covers the geographic data.

## Snapshot

Retrieved December 24, 2026 via four small adjacent [OSM Map API](https://wiki.openstreetmap.org/wiki/API_v0.6#Retrieving_map_data_by_bounding_box%3A_GET_/api/0.6/map) extracts. Bundled scenes require no runtime OSM requests. Only the optional online campus search and import contact third parties. The origin is inside Indiana Memorial Union at 86.52355° W, 39.16749° N. Local coordinates are approximate meters east and south. Paths and land cover are clipped to 1,580 m on either side of the origin. Intersecting buildings remain whole. Tree points include the source margin.

| Layer | Records |
| --- | ---: |
| Building footprints | 5,072 |
| Road centerlines | 1,838 |
| Walkways and paths | 4,272 |
| Streams | 32 |
| Land cover and parking | 2,133 |
| Individual tree locations | 797 |

The extraction deduplicates by OSM ID, simplifies polygon and line geometry, and omits holes and incomplete multipart outlines. Buildings under 12 m² are omitted. Tree, path and vegetation coverage depends on volunteer mapping. Widths use OSM values or class estimates. The map cannot be treated as an engineering survey.

## Building heights

Each building has a heightSource. The app retains mapped height tags (tagged) or uses mapped floor counts at 3.5 m per floor (levels). Where neither exists, [build_heights.py](build_heights.py) samples public-domain [USGS 3DEP lidar on AWS](https://registry.opendata.aws/usgs-lidar/) from public EPT tiles. The remaining buildings use footprint size (estimated). Heights are bounded to 2�85 m.

| Campus | USGS dataset | Lidar | Tagged | Levels | Estimated |
| --- | --- | ---: | ---: | ---: | ---: |
| IU | IN_Statewide_Opt2_B4_2017 | 2,526 | 4 | 280 | 2,262 |
| Purdue | IN_Statewide_Opt2_B2_2017 | 767 | 10 | 53 | 537 |
| Stanford | CA_SantaClaraCounty_2020 | 261 | 4 | 90 | 188 |

The lidar estimate subtracts median ground elevation within 20 m outside a footprint from median unclassified or building elevation inside a 1.25 m inset. It rejects sparse samples, steep terrain, broad roof-height spreads and implausible heights. These sampled returns can include trees and older structures. Lidar predates some construction. The model represents one typical roof elevation per footprint and cannot resolve individual towers or certify shadow, structural or solar conditions.

## Optional live search

A user-initiated search sends the query to [Nominatim](https://operations.osmfoundation.org/policies/nominatim/). Selecting a result sends a bounding box to Overpass, which supplies OSM data for a square extending 650 m in each direction. Live imports use OSM heights, levels or footprint proxies only. Successful imports are cached in the browser's IndexedDB. Clear site data to refresh or remove the cached imports. Availability and coverage vary. No API key is needed.

The client limits new queries to one per 1.1 seconds per page and caches the latest 32 searches. For traffic that could exceed the public service's aggregate one-query-per-second limit, configure a globally throttled caching proxy or another compatible endpoint by setting the HTML meta tag named ecotwin-geocoder to the HTTPS search URL. Browser throttling cannot enforce an application-wide limit across devices.

## Reproduce

The snapshot is ready to use. To refresh from the project directory with Python 3.10 or later, use a virtual environment and run

```sh
python -m pip install shapely==2.2.0 requests numpy laspy lazrs
python data/build.py
python data/build_presets.py
python data/build_heights.py
```

The lidar builder caches public EPT files under ecotwin-3dep in the OS temporary folder. The IU builder caches four files, eco-0.json through eco-3.json, in the OS temporary folder. For a fresh extraction, configure a new temporary directory. Live OpenStreetMap edits may change output. For bulk coverage use regional extracts instead of repeatedly downloading through the Map API.
