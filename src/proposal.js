// Turns a chosen walk and plan into a grant request. Every number comes from the plan or from
// something the student measured. Gaps are left as visible blanks, never filled with guesses.

import { toLatLon } from './walk.js'

export const funds = {
  'iu-bloomington': {
    name: 'Campus Sustainability Innovation Fund',
    office: 'IU Office of Sustainability',
    amount: 50000,
    summary: 'IU gives up to $50,000 a year to student, faculty and staff sustainability projects.',
    due: 'January 22, 2027, 11:59 pm',
    dueAt: Date.parse('2027-01-23T04:59:00Z'),
    needs: 'Students need a faculty or staff member who supports the project and serves as its contact.',
    url: 'https://sustainability.iu.edu/bloomington/engagement/innovation-fund.html',
    checked: 'December 24, 2026',
  },
}
export const fundFor = id => funds[id] ?? {
  name: 'your campus green fund',
  office: 'your sustainability office',
  amount: 50000,
  summary: 'This is a starting amount. Set it to what your school’s green fund, student government or facilities office can give.',
}

const money = n => `$${Math.round(n).toLocaleString('en-US')}`
const one = n => (Math.round(n * 10) / 10).toFixed(1)
const list = parts => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] ?? '')

export function buildProposal({ campus, campusName, fund, from, to, minutes, meters, hourLabel, sun, feels, years, day, items, tools, answers = {} }) {
  const blank = text => `[${text}]`
  const cost = id => tools.find(t => t.id === id)?.cost ?? 0
  const groups = tools
    .map(t => ({ tool: t, n: items.filter(i => i.type === t.id).length }))
    .filter(g => g.n)
  const total = groups.reduce((s, g) => s + g.n * g.tool.cost, 0)
  const what = list(groups.map(g => `${g.n} ${g.tool.label.toLowerCase()}${g.n === 1 ? '' : 's'}`))
  const cut = sun.before > 0 ? Math.round((1 - sun.after / sun.before) * 100) : 0
  const count = Number(answers.count), hotF = Number(answers.sunF), coolF = Number(answers.shadeF)
  const counted = Number.isFinite(count) && count > 0
  const measured = Number.isFinite(hotF) && Number.isFinite(coolF) && hotF > 0 && coolF > 0

  const sections = [
    {
      title: 'The problem',
      text: [
        `The walk from ${from} to ${to} takes about ${Math.round(minutes)} minutes (${Math.round(meters).toLocaleString('en-US')} m). At ${hourLabel} in late August, about ${one(sun.before)} of those minutes are in full sun.`,
        `On ${String(feels.tempF)[0] === '8' ? 'an' : 'a'} ${feels.tempF}°F day at ${feels.humidity}% humidity the heat index is ${feels.shade}°F in the shade. The National Weather Service says full sun can add up to 15°F, which brings it to as much as ${feels.sun}°F${feels.label ? `, in the range it labels “${feels.label}”` : ''}.`,
        answers.why?.trim() || blank('Say in two or three sentences why this walk matters to you and who uses it.'),
      ],
    },
    {
      title: 'What we want to do',
      text: items.length
        ? [`Add ${what} along this route. Each location was checked for how much sun it blocks and for clearance from the streets, buildings, water and trees on the map.`]
        : [blank('Add trees or shade sails to the plan first.')],
    },
    {
      title: 'What it changes',
      rows: [['', 'Sun on this walk', 'Change'],
        [`Today, ${hourLabel}`, `${one(sun.before)} min`, ''],
        ...years.map(y => [y.year ? `Year ${y.year}, ${hourLabel}` : `When installed, ${hourLabel}`, `${one(y.sun)} min`, sun.before ? `${Math.round((y.sun / sun.before - 1) * 100)}%` : '']),
        ['Average of four class times, today', `${one(day.before)} min`, ''],
        ['Average of four class times, planned year', `${one(day.after)} min`, day.before ? `${Math.round((day.after / day.before - 1) * 100)}%` : '']],
    },
    {
      title: 'Evidence we collected',
      text: [
        counted ? `We counted ${count} people on this route in 15 minutes.` : blank('Stand on the route for 15 minutes at a class change. Write down how many people pass.'),
        measured ? `We measured ${hotF}°F in the sun and ${coolF}°F in the shade, a difference of ${Math.round((hotF - coolF) * 10) / 10}°F.` : blank('Measure the temperature in full sun and in shade a few steps away. Use the same thermometer.'),
      ],
    },
    {
      title: 'Budget',
      rows: [['Item', 'Number', 'Each', 'Total'],
        ...groups.map(g => [g.tool.label, String(g.n), money(cost(g.tool.id)), money(g.n * g.tool.cost)]),
        ['Total request', '', '', money(total)]],
      text: [`Prices are planning estimates${answers.quoted ? ' updated with campus quotes' : ''}. They leave out watering, maintenance, utility checks and permits. Ask campus grounds staff for a quote before submitting.`],
    },
    {
      title: 'Students, timeline and upkeep',
      text: [
        'Before: students count walkers and measure sun and shade temperatures on the route.',
        'After approval: grounds staff confirm each location, then planting happens in the dormant season and sails go up before the next hot season.',
        'After: students repeat the same count and measurements each fall and publish the result.',
        blank('Name who will water new trees for the first two summers.'),
      ],
    },
    {
      title: 'What we do not know yet',
      text: [
        'Some building heights and existing trees on the map are estimates. Walk the route and correct the plan where the map is wrong.',
        'Underground utilities, soil, accessibility and land ownership have not been checked.',
        'Sun minutes come from a geometric model of late-August sun. They are not measurements, and heat also depends on wind, clouds and pavement.',
      ],
    },
  ]
  return {
    title: `Shade for the walk from ${from} to ${to}`,
    to: `${fund.name}, ${campusName}`,
    by: answers.name?.trim() || blank('Your name'),
    supporter: answers.supporter?.trim() || blank('Faculty or staff supporter'),
    total,
    cut,
    sections,
  }
}

export function proposalText(p) {
  const row = r => `- ${r.filter(Boolean).join(' | ')}`
  return [
    p.title, `To: ${p.to}`, `From: ${p.by}`, `Supporter: ${p.supporter}`, `Request: ${money(p.total)}`, '',
    ...p.sections.flatMap(s => [s.title.toUpperCase(), ...(s.rows ?? []).map(row), ...(s.text ?? []), '']),
  ].join('\n')
}

// A map file grounds staff can open in Google Earth, QGIS or ArcGIS.
export function planGeoJSON(campus, walk, items, tools) {
  const at = (x, z) => toLatLon(campus, x, z).reverse().map(n => Math.round(n * 1e6) / 1e6)
  return {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { name: 'Walking route' }, geometry: { type: 'LineString', coordinates: walk.line.map(p => at(p[0], p[1])) } },
      ...items.map((i, n) => ({
        type: 'Feature',
        properties: { number: n + 1, name: tools.find(t => t.id === i.type)?.label ?? i.type, ...(i.variant ? { variety: i.variant } : {}) },
        geometry: { type: 'Point', coordinates: at(i.x, i.z) },
      })),
    ],
  }
}
