import { expect, test } from '@playwright/test'
import { GAME } from '../../src/config'

// /j/CODE is what the lobby QR code will link to, so it must load the app too.
for (const path of ['/', '/j/BCDF']) {
  test(`${path} opens on a phone without sideways scrolling`, async ({
    page,
  }) => {
    await page.goto(path)
    await expect(page).toHaveTitle(GAME.name)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(GAME.name)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })
}
