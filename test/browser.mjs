import { launch } from '../scripts/chrome.mjs'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
mkdirSync('artifacts', { recursive: true })
const browser = await launch()
try {
  const context = await browser.newContext({ viewport: { width: 1360, height: 930 } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const url = new URL('../dist/PaperMesh.html', import.meta.url).href
  await page.goto(url)
  page.setDefaultTimeout(4000)
  await page.screenshot({ path: 'artifacts/demo.png' })

  const saved = async (p) =>
    p.waitForFunction(() => document.querySelector('#status').textContent.includes('已保存'))
  await saved(page)
  const peer = await page.context().newPage()
  peer.setDefaultTimeout(4000)
  await peer.goto(url)
  await saved(peer)
  await peer.click('#sync')
  await peer.click('[data-key=a]')
  await peer.fill('#text', '带着耳机出发')
  await peer.click('#save')
  const first = page.locator('[data-key=a]')
  const box = await first.boundingBox()
  await page.mouse.move(box.x + 45, box.y + 46)
  await page.mouse.down()
  await page.mouse.move(box.x + 87, box.y + 72, { steps: 6 })
  await page.mouse.up()
  await saved(page)
  const pos = await first.evaluate((n) => n.style.left)
  assert.notEqual(pos, '18px')
  assert.doesNotMatch(await first.innerText(), /耳机出发/)
  await peer.click('#sync')
  await saved(peer)
  await page.waitForFunction(() =>
    document.querySelector('[data-key=a]').textContent.includes('带着耳机出发'),
  )
  assert.equal(await peer.locator('[data-key=a]').evaluate((n) => n.style.left), pos)
  await page.click('#add')
  await page.fill('#text', 'Remote sample')
  await page.selectOption('#parent', 'a')
  await page.click('#save')
  await saved(page)
  await peer.getByText('Remote sample').click()
  await peer.click('#remove')
  await saved(peer)
  await page.waitForFunction(() => document.querySelectorAll('.note').length === 6)
  await page.click('#trash')
  await page.click('#dead button')
  await page.locator('#bin .close').click()
  await saved(page)
  await page.reload()
  await saved(page)
  assert.equal(await page.locator('.note').count(), 7)
  await page.fill('#query', 'Remote')
  assert.equal(await page.locator('.note').count(), 1)
  await page.click('#backup')
  const down = page.waitForEvent('download')
  await page.click('#out')
  const path = await (await down).path()
  await page.setInputFiles('#file', path)
  await page.waitForSelector('#files', { state: 'hidden' })
  await saved(page)
  await peer.close()

  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await page.screenshot({ path: 'artifacts/mobile.png' })
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
    'mobile overflow',
  )
  assert.deepEqual(errors, [])
  console.log('Browser checks passed')
} finally {
  await browser.close()
}
