# EcoTwin model notes

EcoTwin finds sunny walks to class, tests where new shade would help, and drafts a grant request. The map is geographic. Results are planning estimates. Campus meter readings, field surveys and project bids are absent.

## Sun on a walk

**Route.** Mapped paths and streets form a network. Dijkstra's algorithm finds the shortest walk between the walkable points nearest each building. Ways that cross, or end within 2 m of another way, are joined, because simplified map data drops some junctions. This treats bridges and underpasses as crossings. Streets count as 1.3 times their length because sidewalks are often unmapped. Walking speed is 80 m/min. Door locations are unknown.

**Sun position.** Solar altitude and direction use campus latitude, a declination of 0.16 rad (about August 30) and clock time converted to solar time from longitude and the daylight-saving offset. The equation of time (under 1 minute on that date) is ignored. In Bloomington the sun peaks near 1:46 pm.

**Shade.** The route is sampled every 3 m. From each sample a line runs toward the sun. A building shades the sample when the line passes through its footprint below its height. A tree shades it when the line passes through the crown between its lowest and highest leaves. Buildings and solar carports block all direct sun, trees 85% and shade sails 90%. Those last two are planning assumptions. Overlapping cover does not add up: the strongest single blocker counts. Sun minutes are the average uncovered share times the walking time.

**Existing trees.** Positions come from OpenStreetMap where mapped. Woodland interiors and sparsely mapped areas are filled with estimated trees, and the same trees are drawn and used in the calculation. This can overstate or understate shade on a given path. Check it on foot.

**Feels like.** Heat index uses the [National Weather Service](https://www.wpc.ncep.noaa.gov/html/heatindex_equation.shtml) Rothfusz regression. A hot day is 88°F at 55% humidity and a heat wave is 97°F at 45%. NWS states that [full sunshine can increase heat index values by up to 15°F](https://www.weather.gov/safety/heat-tools). The app adds 15°F times the share of sun, so it reports an upper estimate. Field work in Tempe, Arizona found shade lowered thermal sensation votes by about one point on a nine-point scale, with [no significant difference between trees and solar canopies](https://pmc.ncbi.nlm.nih.gov/articles/PMC5127889/).

**Choosing spots.** Candidates sit 3.5, 5 and 7 m either side of the route every 6 m, plus sails over the path. Each must pass the same placement rules as a manual one. A greedy search repeatedly adds the candidate with the most sun removed per dollar, averaged over 10 am, noon, 2 pm and 4 pm in the chosen year. It stops when money runs out or the next spot would save under one second per walk. Greedy selection is fast and explainable. It does not guarantee the best possible plan.

**Money.** The IU amount and dates come from the [Campus Sustainability Innovation Fund page](https://sustainability.iu.edu/bloomington/engagement/innovation-fund.html), checked December 24, 2026. Other campuses start from an example amount. Item prices are rough planning figures that a user can replace.

## Local inputs

| Preset | Precipitation (in/yr) | Price (¢/kWh) | Grid intensity (lb CO₂/MWh) |
| --- | ---: | ---: | ---: |
| IU Bloomington | 46.92 | 11.38 | 1,393 |
| Purdue | 37.00 | 11.38 | 1,393 |
| Stanford | 18 | 27.04 | 407 |

* [National Weather Service Bloomington](https://www.weather.gov/media/ind/climate/BMGnormalschange.pdf) and [Lafayette](https://www.weather.gov/media/ind/climate/LAFnormalschange.pdf) report 1991–2020 annual precipitation normals on page 2. [Stanford's 2019 wildfire management plan](https://dish.stanford.edu/sites/g/files/sbiybj16266/files/media/file/2.1.WildfireManagementPlan2019.pdf) gives a local range of 16–20 inches. We use its midpoint. These sources cover different periods.
* The US Energy Information Administration reports 2024 average retail prices and generation emissions for [Indiana](https://www.eia.gov/electricity/state/indiana/) and [California](https://www.eia.gov/electricity/State/california/). Multiply lb/MWh by 0.45359237 and divide by 1,000 for kg/kWh. Campus contracts, imports and marginal grid emissions can differ substantially.
* Imported campuses use scenario defaults of 1,100 mm/yr, $0.12/kWh and 0.4 kg CO₂/kWh. Only the named presets use regional data.

## Calculations

**Water.** One millimeter over one square meter equals one liter. Multiply annual precipitation in millimeters by treated area and retention fraction, then divide by 3.785411784 for US gallons. [EPA green roof research](https://www.epa.gov/sites/default/files/2015-10/documents/green_roofs_runoff_control.pdf) supports 50% annual retention as a benchmark. Other retention fractions are scenario inputs in the assumptions panel. Water represents gross interception with no routing across surfaces. Overlapping crowns may count rain twice. Storm performance requires local drainage, soil infiltration and storm duration data.

**Power.** For each year starting at age zero, installed kW × 1,250 × 0.995 raised to the age in years gives annual kWh before the weather multiplier. Solar yield and degradation are fixed planning assumptions. Output excludes site-specific roof orientation, shading and inverter constraints. Weather switches model a whole hypothetical year under changed rain and yield, even when labeled with a short event.

**Cooling electricity.** The [EPA Kansas City green roof case study](https://www.epa.gov/sites/default/files/2018-09/documents/greenroofs_casestudy_kansascity.pdf) modeled 601,502 kWh annual electricity savings over 734,826 ft² (Table 5 and projected 2020 area). Scaling linearly to 80 m² gives about 705 kWh per year. Building envelope, climate and roof coverage introduce uncertainty. This proxy only contributes to savings and avoided CO₂. It does not count as solar generation.

**Savings and CO₂.** Multiply annual generated plus conserved kWh by the local price or grid factor. CO₂ also includes illustrative tree and bioswale uptake. The chart starts with zero operating benefits and counts 20 years, ages 0–19. The JSON net carbon field subtracts estimated construction emissions. The chart displays gross operating benefits. Simple payback divides upfront cost by the current annual saving. Chart break-even incorporates declining PV output. Neither includes financing, maintenance or future tariff changes.

**Shade and heat.** Summer solstice shade projects gross crown area using solar time and a minimum 10° sun angle during daylight. Parking canopies add 216 m² of overhead cover each. Shade can overlap. Peak cooling samples the same Gaussian distance decay as the heat layer at the centers of installed assets. Values saturate towards 11°F. The coefficients are illustrative and cannot predict pedestrian heat exposure.

**Scores.** Habitat and resilience scores appear only in the detailed numbers screen. They compare plans inside the app and certify nothing.

Map features © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. Verify heights, clearances and site constraints before acting on a plan.
