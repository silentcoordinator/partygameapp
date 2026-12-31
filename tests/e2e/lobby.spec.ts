import { expect, test, type Browser, type Page } from '@playwright/test'
import jsQR from 'jsqr'
import { PNG } from 'pngjs'

/** A separate phone: its own storage, so its own player. */
async function phone(browser: Browser) {
  return (await browser.newContext()).newPage()
}

async function host(browser: Browser, name = 'Hana') {
  const page = await phone(browser)
  await page.goto('/')
  await page.getByLabel('Your name').fill(name)
  await page.getByRole('button', { name: 'Host a game' }).click()
  await expect(page).toHaveURL(/\/j\/[A-Z]{4}$/)
  await expect(players(page)).toHaveCount(1)
  return { page, link: page.url(), code: page.url().slice(-4) }
}

async function join(page: Page, link: string, name: string) {
  await page.goto(link)
  await page.getByLabel('Your name').fill(name)
  await page.getByRole('button', { name: 'Join', exact: true }).click()
}

async function guest(browser: Browser, link: string, name: string) {
  const page = await phone(browser)
  await join(page, link, name)
  await expect(page.getByText(`${name} (you)`)).toBeVisible()
  return page
}

const players = (page: Page) => page.getByRole('listitem')

test('a second phone joins by QR code, and a refresh keeps both seats', async ({
  browser,
}) => {
  const { page: hostPage, code } = await host(browser)

  // Read the QR code from a picture of the screen, as a camera would.
  const picture = PNG.sync.read(
    await hostPage.getByRole('img', { name: /QR code/ }).screenshot(),
  )
  const scanned = jsQR(
    new Uint8ClampedArray(picture.data),
    picture.width,
    picture.height,
  )
  expect(scanned?.data).toBe(`http://localhost:4173/j/${code}`)

  const started = Date.now()
  const guestPage = await guest(browser, scanned!.data, 'Gus')
  await expect(players(hostPage)).toHaveText([/^Hana/, /^Gus/])
  expect(Date.now() - started).toBeLessThan(15_000)

  for (const page of [guestPage, hostPage]) {
    await page.reload()
    await expect(players(page)).toHaveText([/^Hana/, /^Gus/])
  }
  await expect(guestPage.getByText('Gus (you)')).toBeVisible()
  await expect(hostPage.getByText('Hana (you) · host')).toBeVisible()
})

test('the host can start once there are four players', async ({ browser }) => {
  const { page: hostPage, link } = await host(browser)
  const start = hostPage.getByRole('button', { name: 'Start the game' })
  const guests = [
    await guest(browser, link, 'Gus'),
    await guest(browser, link, 'Mo'),
  ]
  await expect(hostPage.getByText('Waiting for 1 more player.')).toBeVisible()
  await expect(start).toBeDisabled()

  guests.push(await guest(browser, link, 'Pia'))
  await expect(guests[0].getByText('Waiting for Hana to start.')).toBeVisible()
  await expect(guests[0].getByRole('button', { name: /Start/ })).toHaveCount(0)
  await start.click()
  for (const page of [hostPage, ...guests])
    await expect(page.getByRole('heading', { name: 'Started' })).toBeVisible()
})

test('a removed player is told, and cannot come back', async ({ browser }) => {
  const { page: hostPage, link } = await host(browser)
  const guestPage = await guest(browser, link, 'Gus')
  await expect(
    guestPage.getByRole('button', { name: 'Remove Hana' }),
  ).toHaveCount(0)

  await hostPage.getByRole('button', { name: 'Remove Gus' }).click()
  await hostPage.getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(players(hostPage)).toHaveCount(1)
  await expect(guestPage.getByText(/the host removed you/)).toBeVisible()

  await join(guestPage, link, 'Gus again')
  await expect(guestPage.getByRole('alert')).toHaveText(
    'The host removed you from that room.',
  )
})

test('typing the code works, and mistakes get a friendly message', async ({
  browser,
}) => {
  const { code } = await host(browser)
  const page = await phone(browser)
  await page.goto('/')
  await page.getByLabel('Your name').fill('hana')
  // Real codes have no vowels, so this room can't exist.
  await page.getByLabel('Room code').fill('aeio')
  await page.getByRole('button', { name: 'Join', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('No room has that code')

  await page.getByLabel('Room code').fill(code.toLowerCase())
  await page.getByRole('button', { name: 'Join', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('already has that name')

  await page.getByLabel('Your name').fill('Gus')
  await page.getByRole('button', { name: 'Join', exact: true }).click()
  await expect(players(page)).toHaveCount(2)
})

test('the player list still updates without the live connection', async ({
  browser,
}) => {
  const page = await phone(browser)
  await page.routeWebSocket(/\/realtime\//, (socket) => socket.close())
  await page.goto('/')
  await page.getByLabel('Your name').fill('Hana')
  await page.getByRole('button', { name: 'Host a game' }).click()
  await expect(players(page)).toHaveCount(1)
  await guest(browser, page.url(), 'Gus')
  await expect(players(page)).toHaveCount(2, { timeout: 8000 })
})
