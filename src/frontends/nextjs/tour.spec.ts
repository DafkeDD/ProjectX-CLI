import { expect, test, type Page } from '@playwright/test'
import { APP_NAV } from '../src/lib/nav'
/*__MESSAGES__*/

/**
 * De rondleiding (DESIGN.md, regel 8): vanzelf bij het eerste bezoek (met aanmelden: bij de eerste aanmelding), over te
 * slaan (knop, kruisje, Escape), daarna niet meer vanzelf, en opnieuw te starten rechtsboven. Elke pagina van APP_NAV is
 * een stap: een nieuwe pagina wordt hier vanzelf mee getest.
 */
const MESSAGES = { __LOCALES__ }
const T = MESSAGES.nl.app.tour
const PAGES = APP_NAV.map(item => item.label)
const BAR = ['search', 'bell', 'account']
const STEPS = ['welcome', ...PAGES, ...BAR, 'done']

const card = (page: Page) => page.getByTestId('tour').getByRole('dialog')
const button = (page: Page, name: string) => card(page).getByRole('button', { name, exact: true })
const language = (page: Page, value: string) =>
    page.context().addCookies([{ name: 'NEXT_LOCALE', value, url: 'http://localhost:__PORT__' }])

test.beforeEach(({ page }) => language(page, 'nl'))
/*__ROUTE__*/
/*__SIGNED_IN__*/

/** Het hele kaartje met zijn knoppen staat op het scherm. */
async function expectOnScreen(page: Page) {
    const size = page.viewportSize()!
    await expect(async () => {
        const box = (await card(page).boundingBox())!
        expect(box.x).toBeGreaterThanOrEqual(0)
        expect(box.y).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width).toBeLessThanOrEqual(size.width)
        expect(box.y + box.height).toBeLessThanOrEqual(size.height)
        for (const item of await card(page).getByRole('button').all()) {
            const inner = (await item.boundingBox())!
            expect(inner.x).toBeGreaterThanOrEqual(box.x)
            expect(inner.x + inner.width).toBeLessThanOrEqual(box.x + box.width)
        }
    }).toPass({ timeout: 5_000 })
}

/** Het kader ligt rond dit element. */
async function expectHighlighted(page: Page, selector: string) {
    await expect(async () => {
        const target = (await page.locator(selector).filter({ visible: true }).first().boundingBox())!
        const frame = (await page.getByTestId('tour').locator('> div[aria-hidden=true]').boundingBox())!
        expect(Math.abs(frame.x + frame.width / 2 - (target.x + target.width / 2))).toBeLessThan(4)
        expect(Math.abs(frame.y + frame.height / 2 - (target.y + target.height / 2))).toBeLessThan(4)
    }).toPass({ timeout: 5_000 })
}

for (const locale of Object.keys(MESSAGES) as (keyof typeof MESSAGES)[])
    test(`de hele rondleiding in het ${locale.toUpperCase()}, en daarna niet meer vanzelf`, async ({ page }) => {
        const words = MESSAGES[locale].app.tour
        const texts = words.steps as Record<string, { title: string; body: string }>
        await language(page, locale)
        await page.goto('/')
        for (const [index, id] of STEPS.entries()) {
            await expect(card(page)).toContainText(texts[id].title)
            await expect(card(page)).toContainText(texts[id].body)
            await expect(card(page)).toContainText(`${index + 1} / ${STEPS.length}`)
            if (PAGES.includes(id)) await expectHighlighted(page, '[data-tour="page"] h1')
            if (BAR.includes(id)) await expectHighlighted(page, `[data-tour="${id}"]`)
            await expectOnScreen(page)
            if (id !== 'done') await button(page, words.next).click()
        }
        // Vorige gaat een stap terug; op de laatste stap valt er niets meer over te slaan
        await expect(button(page, words.skip)).toHaveCount(0)
        await button(page, words.previous).click()
        await expect(card(page)).toContainText(words.steps.account.title)
        await button(page, words.next).click()
        await button(page, words.finish).click()
        await expect(page.getByTestId('tour')).toHaveCount(0)

        await page.reload()
        await expect(page.getByTestId('tour-open').or(page.getByTestId('account'))).toBeVisible()
        await expect(page.getByTestId('tour')).toHaveCount(0)
    })

for (const way of ['knop', 'kruisje', 'Escape'] as const)
    test(`overslaan met ${way}, en opnieuw starten rechtsboven`, async ({ page }) => {
        await page.goto('/')
        await button(page, T.next).click()
        await expect(card(page)).toContainText('2 / ')
        if (way === 'knop') await button(page, T.skip).click()
        else if (way === 'kruisje') await button(page, 'Sluiten').click()
        else await page.keyboard.press('Escape')
        await expect(page.getByTestId('tour')).toHaveCount(0)

        await page.reload()
        /*__MENU__*/await page.getByTestId('tour-open').click()
        await expect(card(page)).toContainText(T.steps.welcome.title)
        await button(page, T.skip).click()
        await expect(page.getByTestId('tour')).toHaveCount(0)
    })
/*__BACKEND_TESTS__*/
