# EcoTwin

**Find the walk to class that cooks you. Fix it. Take the plan to your school.**

**[Try it live](https://ecotwin-campus.vercel.app)**

Campuses plant trees where there is room, which is not always where people walk. EcoTwin measures how much of a real walking route is in full sun, shows where trees or shade sails would help most for the money, and turns the result into a grant request.

## The two-minute version

1. The app opens on the sunniest dorm-to-class walk it can find. Choose **Walk it** to follow a student along the route while the temperature climbs.
2. Choose **Plant trees for me**. A search tests spots along the route and spends the grant where it blocks the most sun.
3. Step through **Day one** to **Year 20**. Trees start small. Sails cost far more but work immediately.
4. Open **Compare** to see today beside the plan.
5. Choose **Write the proposal**. Fill in the highlighted gaps, including a 15-minute people count and two temperature readings taken on the route. Print it, copy it, or download the planting map for grounds staff.

At Indiana University the default amount is a real one. The [Campus Sustainability Innovation Fund](https://sustainability.iu.edu/bloomington/engagement/innovation-fund.html) gives up to $50,000 a year and closes January 22, 2027. Students need a faculty or staff supporter. **Edit money** changes the amount and the price of every item.

## Run locally

Use Node 24 and run `npm ci`, then `npm run dev`. Open the URL printed by Vite. `npm test` checks the sun, heat, routing, planting and budget math. `npm run build` creates a static site in `dist`. With the dev server running, `node qa-motion.mjs` drives the whole flow in Chrome. No API keys or account required. WebGL 2 is needed.

## Get around

Walk, Fix and Compare are the three modes. Press Ctrl+K to find any building or action. WASD flies, Q and E turn, 0 resets the camera and ? lists the shortcuts. Motion follows the system's reduced-motion setting.

## What it does not know

Building heights and many existing trees are estimates. Doors, utilities, soil, accessibility and land ownership are unchecked. Sun minutes are geometry, not measurements. The [methods and sources](public/model.md) explain each step. The proposal lists these gaps too, because a reviewer will ask.

Useful next steps: compare predicted shade with photos taken at set times, weight walks by real foot traffic, and let students correct missing trees on the map.

## How it is built

Vite, Three.js and plain JavaScript. The route network, shade geometry and planting search are in [src/walk.js](src/walk.js). The proposal is in [src/proposal.js](src/proposal.js). Campus data starts with [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, and USGS 3DEP height estimates. See [geography](data/README.md).

Presets load from this site. Live school searches send the query to Nominatim and request map geometry from Overpass. Plans, prices and proposal answers stay in browser storage. The optional whole-campus advisor (Ctrl+K, "advisor") can match a goal with [MiniLM](https://huggingface.co/Xenova/all-MiniLM-L6-v2) and draft a discussion question with [SmolLM2-135M-Instruct](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct). Both run on the device after a download.

## Credits and development disclosure

Significant AI assistance was used. Coding agents generated and revised application code, visual design, data processing, tests, documentation and the walkthrough. Anyone entering a competition must describe their own actual contributions and check the event's permitted build period. Do not claim unaided authorship.

Built with Vite, Three.js, straight-skeleton, Lucide, Manrope via Fontsource, Transformers.js and ONNX Runtime Web. Playwright drives browser checks. The lockfile identifies exact package versions.
