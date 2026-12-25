// Records the captioned walkthrough. Run with the dev server up: node demo.mjs
import { chromium } from 'playwright'

const size = { width: 1360, height: 940 }
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--use-angle=d3d11'] })
try {
  const p = await browser.newPage({ viewport: size, recordVideo: { dir: 'qa-output', size } })
  p.setDefaultTimeout(30000)
  p.on('pageerror', e => console.log('Error', e.message.slice(0, 160)))
  await p.goto(process.env.APP_URL || 'http://localhost:5176')
  await p.waitForFunction(() => document.querySelector('#loading').hidden, null, { timeout: 60000 })
  await p.evaluate(() => {
    const c = document.createElement('div')
    c.id = 'demoCaption'
    c.style.cssText = 'position:fixed;bottom:0;left:0;width:100%;height:92px;box-sizing:border-box;padding:16px 34px;background:#0d2c23;color:#fff;z-index:99999;pointer-events:none;font:600 22px/30px "Manrope Variable",sans-serif'
    document.body.append(c)
    const css = document.createElement('style')
    css.textContent = 'main{height:calc(100dvh - var(--header-h) - 92px)!important} dialog[open]:not(#palette){max-height:80vh!important;margin-top:3vh!important}'
    document.head.append(css)
  })
  const say = async (text, ms = 6500) => {
    console.log(text)
    await p.evaluate(t => {
      const c = document.querySelector('#demoCaption')
      ;(document.querySelector('dialog[open]') || document.body).append(c)
      c.textContent = t
    }, text)
    await p.waitForTimeout(ms)
  }
  const close = async () => {
    await p.evaluate(() => document.body.append(document.querySelector('#demoCaption')))
    await p.keyboard.press('Escape')
    await p.waitForTimeout(500)
  }

  await say('Campuses plant trees where there is room. Students need them where they walk.', 8000)
  await p.click('#helloWorst')
  await say('EcoTwin found the sunniest dorm-to-class walk at Indiana University. Orange means full sun.', 8500)
  await say('Shade comes from real building footprints, trees and the sun’s position at 2 PM in late August.', 6500)
  await p.waitForSelector('#captionGo:not([hidden])')
  await say('Nearly the whole walk is in direct sun. On an 88° day that can feel like 108°F.', 7500)
  await p.click('#captionGo')
  await say('One click tests spots along the whole route and buys the most shade a grant can afford.', 9000)
  await say('Trees start small. Step through the years to see how much shade they add.', 3500)
  for (const y of [0, 10, 20]) { await p.click(`#years [data-year="${y}"]`); await p.waitForTimeout(2300) }
  await p.click('#years [data-year="5"]')
  await p.click('#compare')
  await say('Compare puts today beside the plan, on the same route at the same hour.', 7500)
  await p.click('#splitClose')
  await p.waitForTimeout(700)
  await p.click('#moneyBtn')
  await say('$50,000 is what a real IU fund gives. Every price is editable.', 8500)
  await close()
  await p.click('#exploreTab')
  await p.waitForTimeout(600)
  await p.locator('#tabImpact').click()
  await say('Pick any start and class, or try the next sunniest walk. Each walk keeps its own plan.', 3200)
  await p.locator('.hot').nth(2).click()
  await p.waitForTimeout(4200)
  await p.locator('.hot').first().click()
  await p.waitForTimeout(2600)
  await p.click('#export')
  await say('Then EcoTwin drafts the grant request: the problem, the map, the change and the budget.', 7500)
  await p.locator('#doc').evaluate(el => el.scrollTo({ top: 620, behavior: 'smooth' }))
  await say('Highlighted gaps are things only a student can add, such as a 15-minute people count.', 5500)
  await p.locator('[data-answer="count"]').pressSequentially('84', { delay: 220 })
  await p.locator('[data-answer="sunF"]').pressSequentially('96', { delay: 220 })
  await p.locator('[data-answer="shadeF"]').pressSequentially('84', { delay: 220 })
  await say('These readings are sample entries for the video. Yours come from standing on the route.', 6500)
  await p.locator('#doc').evaluate(el => el.scrollTo({ top: 1500, behavior: 'smooth' }))
  await say('It also says what is still unknown, because a reviewer will ask.', 6500)
  await close()
  await say('EcoTwin. Find the walk that cooks you, fix it, and take the plan to your school.', 7000)
  const video = p.video()
  await p.close()
  await video.saveAs('qa-output/walkthrough.webm')
} finally {
  await browser.close()
}
