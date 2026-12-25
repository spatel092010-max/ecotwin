// Pure SVG 20-year trajectory chart (savings vs. investment break-even + CO2 curve)

const esc = s => String(s ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')

const fmtDollar = n => {
  const abs = Math.abs(n)
  const sign = n < 0 ? '−' : ''
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`
  if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(abs >= 10_000 ? 0 : 1)}k`
  return `${sign}$${Math.round(abs).toLocaleString('en-US')}`
}

const fmtCarbon = kg => {
  const abs = Math.abs(kg)
  if (abs >= 1000) return `${(kg / 1000).toFixed(abs >= 10_000 ? 0 : 1)} t`
  return `${Math.round(kg).toLocaleString('en-US')} kg`
}

function niceCeil(val) {
  if (!Number.isFinite(val) || val <= 0) return 1000
  const exp = Math.pow(10, Math.floor(Math.log10(val)))
  const f = val / exp
  if (f <= 1) return 1 * exp
  if (f <= 1.5) return 1.5 * exp
  if (f <= 2) return 2 * exp
  if (f <= 2.5) return 2.5 * exp
  if (f <= 5) return 5 * exp
  if (f <= 7.5) return 7.5 * exp
  return 10 * exp
}

function normalizePoints(points) {
  if (!Array.isArray(points) || !points.length) return []
  return points.map((p, i) => ({
    year: Number.isFinite(p?.year) ? p.year : i,
    cumulativeSavings: Number(
      p?.cumulativeSavings ??
      p?.savingsCumulative ??
      p?.cumSavings ??
      p?.totalSavings ??
      p?.savings ??
      0
    ),
    investment: Number(
      p?.investment ??
      p?.cost ??
      p?.spent ??
      p?.capex ??
      0
    ),
    cumulativeCarbon: Number(
      p?.cumulativeCarbon ??
      p?.cumulativeCO2 ??
      p?.carbonCumulative ??
      p?.cumCarbon ??
      p?.co2Cumulative ??
      p?.co2 ??
      p?.carbon ??
      0
    ),
  }))
}

function findBreakEven(rows) {
  if (!rows.length) return null
  const capex = rows[0].investment
  if (capex <= 0) return null
  for (let i = 0; i < rows.length; i++) {
    const cur = rows[i]
    const diff = cur.cumulativeSavings - cur.investment
    if (diff >= 0) {
      if (i === 0) return { year: cur.year, value: cur.investment }
      const prev = rows[i - 1]
      const prevDiff = prev.cumulativeSavings - prev.investment
      const span = diff - prevDiff
      const t = span > 0 ? Math.max(0, Math.min(1, -prevDiff / span)) : 1
      return {
        year: prev.year + (cur.year - prev.year) * t,
        value: prev.investment + (cur.investment - prev.investment) * t,
      }
    }
  }
  return null
}

/**
 * Renders a crisp accessible SVG comparing 20-year cumulative power savings
 * against upfront investment (with break-even crossover) and cumulative CO2 avoided.
 */
export function renderTrajectoryChart(points, opts = {}) {
  const rows = normalizePoints(points)
  const uid = esc(opts.id || 'ecotwin-traj')
  const W = 640
  const H = 266
  const pad = { top: 38, right: 62, bottom: 48, left: 62 }
  const plotW = W - pad.left - pad.right
  const plotH = H - pad.top - pad.bottom

  const last = rows[rows.length - 1] ?? { year: 20, cumulativeSavings: 0, investment: 0, cumulativeCarbon: 0 }
  const maxYear = Math.max(1, rows.reduce((m, r) => Math.max(m, r.year), 20))
  const minYear = rows.length ? Math.min(0, rows[0].year) : 0
  const yearSpan = Math.max(1, maxYear - minYear)

  const maxMoneyRaw = rows.reduce((m, r) => Math.max(m, r.cumulativeSavings, r.investment), 0)
  const maxCarbonRaw = rows.reduce((m, r) => Math.max(m, r.cumulativeCarbon), 0)
  const hasData = rows.length > 0 && (maxMoneyRaw > 0 || maxCarbonRaw > 0)

  const maxMoney = hasData ? niceCeil(Math.max(maxMoneyRaw * 1.12, 100)) : 100000
  const maxCarbon = hasData ? niceCeil(Math.max(maxCarbonRaw * 1.15, 100)) : 50000

  const xOf = yr => pad.left + ((yr - minYear) / yearSpan) * plotW
  const yMoney = v => pad.top + plotH - (Math.max(0, v) / maxMoney) * plotH
  const yCarbon = v => pad.top + plotH - (Math.max(0, v) / maxCarbon) * plotH

  const breakEven = hasData ? findBreakEven(rows) : null

  const titleText = '20-year savings, investment break-even, and CO₂ avoided'
  const descText = hasData
    ? `At year ${last.year}, cumulative savings reach ${fmtDollar(last.cumulativeSavings)} against ${fmtDollar(last.investment)} upfront investment, avoiding ${fmtCarbon(last.cumulativeCarbon)} of CO₂. ${breakEven ? `Break-even occurs around year ${breakEven.year.toFixed(1)}.` : 'Payback extends beyond year 20 on illustrative assumptions.'}`
    : 'No interventions placed yet. Add solar, trees, canopies, rain gardens, permeable paving, or green roofs to model 20-year returns.'

  const yTicks = [0, 0.25, 0.5, 0.75, 1]
  const xTicks = [0, 5, 10, 15, 20].filter(t => t >= minYear && t <= maxYear)

  const gridLines = yTicks.map(t => {
    const y = pad.top + plotH - t * plotH
    const mv = maxMoney * t
    const cv = maxCarbon * t
    return `
      <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" stroke="${t === 0 ? '#b7c7be' : '#e2eae5'}" stroke-width="${t === 0 ? 1.2 : 1}" />
      <text x="${pad.left - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#4c6258" font-size="11" font-weight="550">${esc(fmtDollar(mv))}</text>
      <text x="${W - pad.right + 10}" y="${(y + 4).toFixed(1)}" text-anchor="start" fill="#2e8b67" font-size="11" font-weight="550">${esc(fmtCarbon(cv))}</text>
    `
  }).join('')

  const xAxisLabels = xTicks.map(yr => {
    const x = xOf(yr)
    return `
      <line x1="${x.toFixed(1)}" y1="${pad.top + plotH}" x2="${x.toFixed(1)}" y2="${pad.top + plotH + 5}" stroke="#b7c7be" stroke-width="1" />
      <text x="${x.toFixed(1)}" y="${pad.top + plotH + 20}" text-anchor="middle" fill="#4c6258" font-size="11" font-weight="550">Yr ${yr}</text>
    `
  }).join('')

  let seriesMarkup = ''
  if (hasData) {
    const savPts = rows.map(r => `${xOf(r.year).toFixed(1)},${yMoney(r.cumulativeSavings).toFixed(1)}`)
    const invPts = rows.map(r => `${xOf(r.year).toFixed(1)},${yMoney(r.investment).toFixed(1)}`)
    const co2Pts = rows.map(r => `${xOf(r.year).toFixed(1)},${yCarbon(r.cumulativeCarbon).toFixed(1)}`)

    const firstX = xOf(rows[0].year).toFixed(1)
    const lastX = xOf(last.year).toFixed(1)
    const baseY = (pad.top + plotH).toFixed(1)
    const areaD = `M ${firstX},${baseY} L ${savPts.join(' L ')} L ${lastX},${baseY} Z`

    seriesMarkup += `<path d="${areaD}" fill="#133d31" fill-opacity="0.08" />`
    seriesMarkup += `<polyline points="${invPts.join(' ')}" fill="none" stroke="#c87a19" stroke-width="2" stroke-dasharray="6 4" stroke-linecap="round" stroke-linejoin="round" />`
    seriesMarkup += `<polyline points="${co2Pts.join(' ')}" fill="none" stroke="#2e8b67" stroke-width="2.1" stroke-dasharray="3 3" stroke-linecap="round" stroke-linejoin="round" />`
    seriesMarkup += `<polyline points="${savPts.join(' ')}" fill="none" stroke="#133d31" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />`

    // End dots
    seriesMarkup += `<circle cx="${lastX}" cy="${yMoney(last.cumulativeSavings).toFixed(1)}" r="3.6" fill="#133d31" />`
    seriesMarkup += `<circle cx="${lastX}" cy="${yCarbon(last.cumulativeCarbon).toFixed(1)}" r="3.2" fill="#2e8b67" />`

    if (breakEven) {
      const bx = xOf(breakEven.year)
      const by = yMoney(breakEven.value)
      const labelText = `Break-even · Yr ${breakEven.year.toFixed(1)}`
      const boxW = 114
      const boxH = 22
      const boxX = Math.max(pad.left + 4, Math.min(W - pad.right - boxW - 4, bx - boxW / 2))
      const boxY = by - 34 < pad.top ? by + 12 : by - 32
      seriesMarkup += `
        <line x1="${bx.toFixed(1)}" y1="${by.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${baseY}" stroke="#c87a19" stroke-width="1.1" stroke-dasharray="3 3" stroke-opacity="0.7" />
        <circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="6" fill="#fff" stroke="#c87a19" stroke-width="2.4" />
        <circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="2.2" fill="#c87a19" />
        <rect x="${boxX.toFixed(1)}" y="${boxY.toFixed(1)}" width="${boxW}" height="${boxH}" rx="11" fill="#fff8ec" stroke="#c87a19" stroke-width="1" />
        <text x="${(boxX + boxW / 2).toFixed(1)}" y="${(boxY + 14.5).toFixed(1)}" text-anchor="middle" fill="#8a5108" font-size="10.5" font-weight="700">${esc(labelText)}</text>
      `
    } else if (last.investment > 0) {
      const pillW = 118
      const pillX = W - pad.right - pillW - 4
      const pillY = pad.top + 4
      seriesMarkup += `
        <rect x="${pillX}" y="${pillY}" width="${pillW}" height="21" rx="10.5" fill="#f4f7f4" stroke="#cfe0d6" stroke-width="1" />
        <text x="${pillX + pillW / 2}" y="${pillY + 14}" text-anchor="middle" fill="#4c6258" font-size="10.2" font-weight="650">Payback &gt; 20 yrs</text>
      `
    }
  } else {
    seriesMarkup += `
      <rect x="${pad.left + 84}" y="${pad.top + plotH / 2 - 18}" width="${plotW - 168}" height="36" rx="10" fill="#f4f7f4" stroke="#dce5df" />
      <text x="${pad.left + plotW / 2}" y="${pad.top + plotH / 2 + 4}" text-anchor="middle" fill="#4c6258" font-size="12" font-weight="600">Place interventions to project 20-year returns</text>
    `
  }

  return `<svg class="traj-svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-labelledby="${uid}-title ${uid}-desc" xmlns="http://www.w3.org/2000/svg" style="font-family:'Manrope Variable',system-ui,sans-serif;font-variant-numeric:tabular-nums;display:block">
  <title id="${uid}-title">${esc(titleText)}</title>
  <desc id="${uid}-desc">${esc(descText)}</desc>
  <g>
    <text x="${pad.left}" y="18" fill="#133d31" font-size="11.5" font-weight="700">USD (cumulative)</text>
    <text x="${W - pad.right}" y="18" text-anchor="end" fill="#2e8b67" font-size="11.5" font-weight="700">CO₂ avoided</text>
  </g>
  <g>${gridLines}${xAxisLabels}</g>
  <g>${seriesMarkup}</g>
  <g transform="translate(${pad.left}, ${H - 12})" font-size="11" font-weight="600" fill="#354d43">
    <line x1="0" y1="-3.5" x2="18" y2="-3.5" stroke="#133d31" stroke-width="2.6" stroke-linecap="round" />
    <text x="24" y="0">Cumulative savings</text>
    <line x1="150" y1="-3.5" x2="168" y2="-3.5" stroke="#c87a19" stroke-width="2" stroke-dasharray="5 3" stroke-linecap="round" />
    <text x="174" y="0">Investment</text>
    <line x1="258" y1="-3.5" x2="276" y2="-3.5" stroke="#2e8b67" stroke-width="2.1" stroke-dasharray="3 3" stroke-linecap="round" />
    <text x="282" y="0">CO₂ avoided</text>
    ${breakEven ? `<text x="${plotW}" y="0" text-anchor="end" fill="#8a5108" font-weight="650">Payback ~${breakEven.year.toFixed(1)} yrs</text>` : ''}
  </g>
</svg>`
}
