# EcoTwin

**Find the walk to class that cooks you. Fix it. Take the plan to your school.**

**[Try it live](https://ecotwin-campus.vercel.app)**

Campuses plant trees where there is room, which is not always where people walk. EcoTwin measures how much of a real walking route is in full sun, shows where trees or shade sails would help most for the money, and turns the result into a grant request.

## Cosmo Hacks 2026

- **Division:** Middle/High School.
- **Built during the event:** every commit in this repository is dated inside the official build window (December 19, 2026 at 10 AM CST to January 18, 2027 at 4 PM CST). The first commit is from December 25, 2026. See the [commit history](https://github.com/spatel092010-max/ecotwin/commits/main).
- **Prior work:** none. No code, data or design from before the build window is reused.
- **AI use:** see [AI & development disclosure](#ai--development-disclosure) below.
- **Field readings:** the proposal's people count and sun/shade temperatures are left blank until a student measures them on the route. The demo recording (`demo.mjs`) only fills them from readings passed in as `FIELD_COUNT`, `FIELD_SUN_F` and `FIELD_SHADE_F`.

## The two-minute version

1. The app opens on the sunniest dorm-to-class walk it can find. Choose **Walk it** to follow a student along the route while the temperature climbs.
2. Choose **Plant trees for me** or **Add sails for me**. A search tests spots along the route and spends the grant where it blocks the most sun. Or open **AI campus advisor (local)** to turn a plain-English brief into campus plan options, match goals with `MiniLM`, and draft a discussion question with `SmolLM2`.
3. Step through **Day one** to **Year 20**. Trees start small. Sails cost far more but work immediately.
4. Open **Compare** to see today beside the plan with a split-screen slider.
5. Choose **Write the proposal**. Fill in the highlighted gaps, including a 15-minute people count and two temperature readings taken on the route. Print it, copy it, or download the planting map as GeoJSON for grounds staff.

At Indiana University the default amount is a real one. The [Campus Sustainability Innovation Fund](https://sustainability.iu.edu/bloomington/engagement/innovation-fund.html) gives up to $50,000 a year and closes January 22, 2027 (checked December 24, 2026). Students need a faculty or staff supporter. **Edit money** changes the amount and the price of every item.

## Screenshots

| Sunniest walk to class | Before and after split comparison |
| --- | --- |
| ![Sunniest walk to class](docs/screenshots/walk.png) | ![Before and after split comparison](docs/screenshots/compare.png) |

| Local on-device AI Campus Advisor | Auto-drafted grant proposal |
| --- | --- |
| ![Local on-device AI Campus Advisor](docs/screenshots/ai-advisor.png) | ![Auto-drafted grant proposal](docs/screenshots/proposal.png) |

## Architecture & algorithms

EcoTwin runs as a static web app built with Vite, Three.js, and plain JavaScript. No backend server is required for routing, shade math, proposals, or optional AI features.

| Module | Responsibility |
| --- | --- |
| [`src/walk.js`](src/walk.js) | Pedestrian route graph, Dijkstra shortest-path routing, solar geometry, 3 m ray-sampled sun-exposure calculation, NWS heat-index math, and greedy shade-per-dollar optimizer |
| [`src/model.js`](src/model.js) | Scenario simulation, tree/sail/green-roof/paving variants (plus bioswales and solar canopies), placement validation, and 20-year lifecycle trajectories |
| [`src/proposal.js`](src/proposal.js) | Grant request builder, visible-gap evidence checklist, plain-text/print formatting, and GeoJSON `FeatureCollection` planting map exporter |
| [`src/advisor.worker.js`](src/advisor.worker.js) | Client-side WebAssembly/ONNX worker running `MiniLM` + `SmolLM2` with zero inference server calls (static model weights download once from Hugging Face) |
| [`src/campus.js`](src/campus.js) | Three.js daylight architectural maquette, dynamic 2048 × 2048 shadow mapping, split-screen scissor comparison, and animated walk camera |
| [`src/geocoder.js`](src/geocoder.js) | Bundled preset loader plus live Nominatim/Overpass campus importer with client-side rate limiting and IndexedDB caching |

## Data sources & attribution

| Source | License / role | What EcoTwin uses |
| --- | --- | --- |
| [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) | Building footprints, walkways, roads, parking lots, streams, land cover, and mapped trees. See [`data/README.md`](data/README.md) for snapshot counts and reproduction steps. |
| [USGS 3DEP lidar on AWS](https://registry.opendata.aws/usgs-lidar/) | Public domain | Terrain-minus-roof height estimation for bundled campus presets where OSM tags or floor counts are missing. Many buildings (and all live imports) remain footprint-area proxies; see [`data/README.md`](data/README.md). |
| [National Weather Service Heat Index](https://www.wpc.ncep.noaa.gov/html/heatindex_equation.shtml) | Public domain | Rothfusz heat-index calculation and the NWS guidance that [full sun can raise heat index values by up to 15°F](https://www.weather.gov/safety/heat-tools). |
| [Hugging Face Transformers.js](https://huggingface.co/docs/transformers.js) / ONNX Runtime Web | Client-side ML | [`Xenova/all-MiniLM-L6-v2`](https://huggingface.co/Xenova/all-MiniLM-L6-v2) (`q8` semantic goal matching) and [`HuggingFaceTB/SmolLM2-135M-Instruct`](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct) (`q4` discussion questions) executed locally in the browser worker. |

Regional electricity and precipitation assumptions for bundled presets (EIA 2024 state data, NWS 1991–2020 normals, and Stanford's 2019 wildfire management plan) are documented in [`public/model.md`](public/model.md).

Presets load directly from this site. Live school searches send the query to Nominatim and request map geometry from Overpass (±650 m square). Plans, prices, and proposal answers stay in browser storage.

## Run locally & verify

Requires Node 24 and WebGL 2. No API keys or account are needed.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite.

```sh
npm test        # Checks sun, heat, routing, planting, and budget math
npm run build   # Builds the static site into dist/
```

With the dev server running in another terminal, `node qa-motion.mjs` drives the end-to-end flow in Chrome using Playwright.

## Get around

Walk, Fix, and Compare are the three workspace modes. Press `Ctrl+K` to search any building or action (including the local advisor). `WASD` flies, `Q` and `E` turn, `0` resets the camera, and `?` lists all shortcuts. Motion respects the system's reduced-motion setting.

## What it does not know / limitations

- Building heights are a mix of OSM tags, floor-count estimates, USGS 3DEP lidar estimates, and footprint-area proxies. Lidar snapshots can predate newer construction and represent one roof height per footprint.
- Many existing trees in woodland interiors and sparsely mapped areas are procedurally estimated. The same trees are rendered and used in shade calculations, so ground-truth paths on foot.
- Doors, underground utilities, soil quality, accessibility grades, permits, maintenance, and land ownership are unchecked.
- Sun minutes are geometric estimates for late August (~August 30 solar declination), not field measurements. "Feels like" uses an upper-bound +15°F full-sun adjustment.
- The greedy shade-per-dollar search is fast and explainable, not guaranteed globally optimal.
- The [`public/model.md`](public/model.md) notes explain every formula and proxy. The generated proposal lists these gaps directly because a grant reviewer will ask.

Useful next steps: compare predicted shade with timestamped photos on campus, weight routes by measured foot traffic, and let students correct missing trees on the map.

## AI & development disclosure

1. **During development:** Coding agents generated and revised significant portions of the application code, UI styling, data processing scripts, tests, documentation, and walkthrough tooling. Anyone entering a competition or submitting this project must disclose their own actual contributions, follow event rules on build periods, and never claim unaided authorship.
2. **Inside the running app:** Optional AI features run locally in the browser via WebAssembly/ONNX (`Xenova/all-MiniLM-L6-v2` and `HuggingFaceTB/SmolLM2-135M-Instruct`). Route finding, solar geometry, heat-index math, budgets, placement validation, greedy shade selection, and shade minutes are purely deterministic calculations.

Built with Vite, Three.js, straight-skeleton, Lucide, Manrope and Inter via Fontsource, Transformers.js, and ONNX Runtime Web. Playwright drives browser verification. See `package-lock.json` for exact package versions.
