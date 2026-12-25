// Drives the whole story in Chrome: walk, fix, compare, propose. Run with the dev server up:
//   node qa-motion.mjs [url]
import { chromium } from 'playwright'
import fs from 'node:fs'

const url = process.argv[2] || 'http://localhost:5176/'
const out = 'qa-output/story'
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--use-angle=d3d11'] })
let failed = 0
const check = (name, ok, extra = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, extra) }

async function open(options, returning = false) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options })
  if (returning) await context.addInitScript(() => localStorage.setItem('ecotwin-welcomed', '1'))
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on('pageerror', e => check('no page error', false, e.message))
  page.on('console', m => { if (m.type() === 'error') check('no console error', false, m.text().slice(0, 400)) })
  await page.goto(url)
  await page.waitForFunction(() => document.querySelector('#loading').hidden, null, { timeout: 60000 })
  return page
}
const snap = (p, n) => p.screenshot({ path: `${out}/${n}.png` })
const mode = p => p.locator('main').getAttribute('data-mode')
const sun = p => p.locator('#sunMin').getAttribute('data-value').then(Number)
const fps = p => p.evaluate(() => new Promise(done => {
  let n = 0; const s = performance.now()
  const f = t => { n++; t - s < 1500 ? requestAnimationFrame(f) : done(Math.round(n / 1.5)) }
  requestAnimationFrame(f)
}))

try {
  const p = await open()
  await p.waitForTimeout(5600); await snap(p, '1-hello')
  check('first visit explains the point', await p.locator('#hello').isVisible())
  await p.click('#helloWorst')
  await p.waitForTimeout(6000); await snap(p, '2-walking')
  check('walk shows a live temperature', /\d+°F/.test(await p.locator('#captionName').innerText()))
  console.log('INFO fps while walking', await fps(p))
  await p.waitForSelector('#captionGo:not([hidden])', { timeout: 40000 })
  await p.waitForTimeout(2400); await snap(p, '3-verdict')
  const before = await sun(p)
  await p.click('#captionGo')
  await p.waitForTimeout(3600); await snap(p, '4-fixed')
  const after = await sun(p)
  check('planting reduces sun', after < before, `${before} -> ${after}`)
  const spent = await p.evaluate(() => 50000 - Number(document.querySelector('#budgetNow').dataset.value.replace(/\D/g, '')))
  check('plan stays inside the grant', spent > 0 && spent <= 50000, `$${spent}`)
  console.log('INFO fps with full plan', await fps(p))

  await p.click('#exploreTab'); await p.waitForTimeout(700)
  await p.click('#years [data-year="20"]'); await p.waitForTimeout(400)
  check('year 20 has more shade', (await sun(p)) < after, String(await sun(p)))
  await p.click('#years [data-year="5"]')
  await p.click('#hours [data-hour="10"]'); await p.waitForTimeout(400)
  check('class time changes the answer', (await sun(p)) !== after, String(await sun(p)))
  await p.click('#hours [data-hour="14"]')

  await p.click('#compare'); await p.waitForTimeout(1600); await snap(p, '5-compare')
  check('compare names both numbers', (await p.locator('#splitDelta').innerText()).includes(`${before.toFixed(1)} → ${after.toFixed(1)}`))
  await p.click('#splitClose'); await p.waitForTimeout(800)

  await p.click('#moneyBtn'); await p.waitForTimeout(400); await snap(p, '6-money')
  await p.fill('#askAmount', '')
  await p.click('#moneySave')
  check('empty amount is explained', await p.locator('#moneyError').isVisible())
  await p.fill('#askAmount', '75000'); await p.fill('[data-price="tree"]', '800')
  await p.click('#moneySave'); await p.waitForTimeout(400)
  check('edited money is used', (await p.locator('#budgetCap').innerText()).includes('75,000') && (await p.locator('#tools [data-id="tree"] .tool-cost').textContent()) === '$800')
  await p.click('#fixSails'); await p.waitForTimeout(3000)
  check('sails can be added', (await p.locator('#placed').innerText()).includes('Shade sail'))

  await p.click('#export'); await p.waitForTimeout(3200); await snap(p, '7-proposal')
  const gaps = () => p.locator('#doc mark').count()
  const open1 = await gaps()
  await p.fill('[data-answer="name"]', 'Test Student'); await p.fill('[data-answer="count"]', '84')
  await p.fill('[data-answer="sunF"]', '96'); await p.fill('[data-answer="shadeF"]', '83.5')
  check('answers close gaps', (await gaps()) === open1 - 3, `${open1} -> ${await gaps()}`)
  check('field data is quoted', (await p.locator('#doc').innerText()).includes('a difference of 12.5°F'))
  check('proposal has the map', await p.locator('#docPhoto').isVisible())
  const [file] = await Promise.all([p.waitForEvent('download'), p.click('#docMap')])
  const geo = JSON.parse(fs.readFileSync(await file.path(), 'utf8'))
  check('planting map has the route and every item', geo.features.length > 10 && geo.features[0].geometry.type === 'LineString', String(geo.features.length))
  await p.evaluate(() => { window.print = () => {} })
  await p.click('#docPrint'); await p.emulateMedia({ media: 'print' }); await snap(p, '8-print'); await p.emulateMedia({ media: 'screen' })
  await p.keyboard.press('Escape'); await p.waitForTimeout(400)

  await p.click('#fromBtn'); await p.waitForTimeout(300); await p.keyboard.type('eigenmann'); await p.waitForTimeout(500); await p.keyboard.press('Enter'); await p.waitForTimeout(400)
  await p.click('#toBtn'); await p.waitForTimeout(300); await p.keyboard.type('ballantine'); await p.waitForTimeout(500); await p.keyboard.press('Enter'); await p.waitForTimeout(2200)
  check('own walk works', (await p.locator('.ends').innerText()).includes('Eigenmann') && (await p.locator('.ends').innerText()).includes('Ballantine'))
  await snap(p, '9-own-walk')
  check('a new walk starts with its own empty plan', (await p.locator('#count').textContent()) === '0')
  await p.click('#fixTrees'); await p.waitForTimeout(2500)
  await p.reload(); await p.waitForFunction(() => document.querySelector('#loading').hidden, null, { timeout: 60000 })
  check('walk and plan survive a reload', (await p.locator('.ends').innerText()).includes('Eigenmann') && Number(await p.locator('#count').textContent()) > 10)

  await p.keyboard.press('Control+k'); await p.keyboard.type('advisor'); await p.keyboard.press('Enter'); await p.waitForTimeout(700)
  check('advisor still plans', (await p.locator('#advisorResults [data-preview]').count()) === 3)
  await p.keyboard.press('Escape'); await p.waitForTimeout(300)
  for (const id of ['purdue', 'stanford']) {
    await p.click('#search'); await p.waitForTimeout(300)
    await p.click(`#presetGrid [data-preset="${id}"]`)
    await p.waitForFunction(n => document.querySelector('#campusLabel').textContent.toLowerCase().includes(n) && document.querySelector('#loading').hidden, id, { timeout: 60000 })
    await p.waitForTimeout(5600); await snap(p, `campus-${id}`)
    check(`${id} finds sunny walks`, (await p.locator('.hot').count()) >= 3 && (await sun(p)) > 1, String(await sun(p)))
  }
  await p.context().close()

  const q = await open({}, true)
  await q.waitForTimeout(5400); await snap(q, 'returning')
  await q.click('#help'); await q.waitForTimeout(300); await q.click('#helpCoach')
  for (let i = 0; i < 6; i++) { await q.waitForTimeout(1000); if (i === 1) await snap(q, 'coach'); await q.click('[data-next]') }
  await q.waitForTimeout(400)
  check('walkthrough finishes', !(await q.evaluate(() => document.querySelector('#coach').open)))
  await q.context().close()

  for (const [name, width, height] of [['tablet', 1100, 760], ['phone', 390, 844]]) {
    const m = await open({ viewport: { width, height }, hasTouch: name === 'phone' })
    await m.waitForTimeout(5600); await snap(m, `${name}-hello`)
    await m.click('#helloWorst'); await m.waitForTimeout(4500); await snap(m, `${name}-walking`)
    await m.click('#tourStop'); await m.waitForTimeout(400); await m.click('#captionGo'); await m.waitForTimeout(3500); await snap(m, `${name}-fixed`)
    await m.click('#exploreTab'); await m.waitForTimeout(800); await snap(m, `${name}-walk`)
    check(`${name} has no sideways scroll`, await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (name === 'phone') {
      await m.click('#mobile'); await m.waitForTimeout(600); await snap(m, 'phone-panel')
      await m.click('#export'); await m.waitForTimeout(3000); await snap(m, 'phone-proposal')
    }
    await m.context().close()
  }

  const r = await open({ reducedMotion: 'reduce' })
  await r.waitForTimeout(500); await r.click('#helloWorst'); await r.waitForTimeout(500)
  check('reduced motion goes straight to the verdict', await r.locator('#captionGo').isVisible())
  await r.click('#captionGo'); await r.waitForTimeout(600)
  check('reduced motion can fix the walk', Number(await r.locator('#count').textContent()) > 10)
  await r.context().close()
  console.log(failed ? `FAILED ${failed}` : 'ALL PASS')
  process.exitCode = failed ? 1 : 0
} finally {
  await browser.close()
}
