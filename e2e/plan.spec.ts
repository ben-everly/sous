import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

test.use({ isolatedUser: true, locale: 'en-US' })

test('plan: a full load renders server-prefetched kitchens without a browser fetch', async ({
  page,
}) => {
  const fetches: string[] = []
  const errors: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'GET' && r.url().includes('/rest/v1/kitchens')) fetches.push(r.url())
  })
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))

  const html = await (await page.goto('/plan'))!.text()
  expect(html).not.toContain('Loading your kitchens')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^This week/)
  await page.waitForLoadState('networkidle')
  expect(fetches).toEqual([])
  expect(errors).toEqual([])
})

test('plan: a full load of ?week renders the server-prefetched week without a browser fetch', async ({
  page,
}) => {
  const start = '2026-10-11'
  const fetches: string[] = []
  const errors: string[] = []
  page.on('request', (r) => {
    if (
      r.method() === 'GET' &&
      r.url().includes('/rest/v1/meal_plan_slots') &&
      r.url().includes(`date=gte.${start}`)
    )
      fetches.push(r.url())
  })
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))

  await page.goto(`/plan?week=${start}`)
  await expect(page.getByRole('button', { name: /^Add recipe to/ }).first()).toBeVisible()
  await page.waitForLoadState('networkidle')
  expect(fetches).toEqual([])
  expect(errors).toEqual([])
})

test('plan: add a recipe to today, persist across reload, remove it', async ({ page }) => {
  const now = new Date()
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(now)
  const where = `${weekday} dinner`
  const link = page.getByRole('link', { name: 'Ambrosia', exact: true })

  await page.clock.setFixedTime(now)
  await page.goto('/')
  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  await page.getByRole('button', { name: `Add recipe to ${where}` }).click()
  await page.getByPlaceholder('Search recipes...').fill('ambros')
  await page.getByRole('option', { name: 'Ambrosia', exact: true }).click()
  await expect(link).toBeVisible()

  await page.reload()
  await expect(link).toBeVisible()

  await page.getByRole('button', { name: `Remove Ambrosia from ${where}`, exact: true }).click()
  await expect(link).toHaveCount(0)
  await expect(page.getByText(`Removed "Ambrosia" from ${where}`)).toBeVisible()
})

test('plan: drag a recipe to another meal, persist across reload, undo', async ({ page }) => {
  const now = new Date()
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(now)
  const link = page.getByRole('link', { name: 'Ambrosia', exact: true })
  const lunch = page.getByRole('button', { name: `Add recipe to ${weekday} lunch` })
  const inMeal = (meal: string) =>
    page.getByRole('button', { name: `Remove Ambrosia from ${weekday} ${meal}`, exact: true })

  await page.clock.setFixedTime(now)
  await page.goto('/')
  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  await page.getByRole('button', { name: `Add recipe to ${weekday} dinner` }).click()
  await page.getByPlaceholder('Search recipes...').fill('ambros')
  await page.getByRole('option', { name: 'Ambrosia', exact: true }).click()
  await expect(inMeal('dinner')).toHaveCount(1)
  const url = page.url()

  // Several steps so the pointer passes the 5 px activation distance before the drop.
  const drag = async () => {
    const from = (await link.boundingBox())!
    const to = (await lunch.boundingBox())!
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 })
    await page.mouse.up()
    await expect(inMeal('lunch')).toHaveCount(1)
    await expect(inMeal('dinner')).toHaveCount(0)
    expect(page.url()).toBe(url)
  }

  await drag()
  await expect(page.getByText(`Moved "Ambrosia" to ${weekday} lunch`)).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(inMeal('dinner')).toHaveCount(1)
  await expect(inMeal('lunch')).toHaveCount(0)

  await page.reload()
  await expect(inMeal('dinner')).toHaveCount(1)
  await drag()
  await page.reload()
  await expect(inMeal('lunch')).toHaveCount(1)
  await expect(inMeal('dinner')).toHaveCount(0)

  // Space picks a card up; Enter still opens the recipe.
  await link.focus()
  await page.keyboard.press('Space')
  await expect(link).toHaveAttribute('aria-grabbed', 'true')
  await page.keyboard.press('Escape')
  await expect(link).toHaveAttribute('aria-grabbed', 'false')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/recipes\/ambrosia$/)
})

test('plan: a collapsed past day opens while a drag hovers it', async ({ page }) => {
  const link = page.getByRole('link', { name: 'Ambrosia', exact: true })

  await page.clock.setFixedTime(new Date(2026, 11, 3, 12))
  await page.goto('/')
  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  await page.getByRole('button', { name: 'Add recipe to Thursday dinner' }).click()
  await page.getByPlaceholder('Search recipes...').fill('ambros')
  await page.getByRole('option', { name: 'Ambrosia', exact: true }).click()
  await expect(link).toBeVisible()

  const from = (await link.boundingBox())!
  const row = (await page.getByRole('button', { name: 'Show Monday' }).boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(row.x + row.width / 2, row.y + row.height / 2, { steps: 10 })
  await expect(page.getByRole('button', { name: 'Hide Monday' })).toBeVisible()

  const to = (await page.getByRole('button', { name: 'Add recipe to Monday lunch' }).boundingBox())!
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 })
  await page.mouse.up()
  const inLunch = page.getByRole('button', {
    name: 'Remove Ambrosia from Monday lunch',
    exact: true,
  })
  await expect(inLunch).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Hide Monday' })).toBeVisible()

  // A day opened only by hovering folds again once the drop lands elsewhere.
  // A drag can't start while the last drop is still animating.
  await expect(page.locator('[data-dnd-overlay]')).toBeEmpty()
  const back = (await link.boundingBox())!
  const tuesday = (await page.getByRole('button', { name: 'Show Tuesday' }).boundingBox())!
  await page.mouse.move(back.x + back.width / 2, back.y + back.height / 2)
  await page.mouse.down()
  await page.mouse.move(tuesday.x + tuesday.width / 2, tuesday.y + tuesday.height / 2, {
    steps: 10,
  })
  await expect(page.getByRole('button', { name: 'Hide Tuesday' })).toBeVisible()
  const thursday = page.getByRole('button', { name: 'Add recipe to Thursday lunch' })
  const t = (await thursday.boundingBox())!
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2, { steps: 10 })
  await page.mouse.up()
  await expect(
    page.getByRole('button', { name: 'Remove Ambrosia from Thursday lunch', exact: true }),
  ).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Show Tuesday' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Hide Monday' })).toBeVisible()

  await page.reload()
  await page.getByRole('button', { name: 'Show Monday' }).click()
  await expect(inLunch).toHaveCount(0)
})

test('plan: navigate weeks with history, and open a misaligned week', async ({ page }) => {
  const now = new Date()
  const link = page.getByRole('link', { name: 'Ambrosia', exact: true })
  const heading = page.getByRole('heading', { level: 1 })

  await page.clock.setFixedTime(now)
  await page.goto('/')
  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  await expect(heading).toHaveText(/^This week/)

  await page.getByRole('button', { name: 'Next week' }).click()
  await expect(heading).toHaveText(/^Next week/)
  await page
    .getByRole('button', { name: /^Add recipe to / })
    .first()
    .click()
  await page.getByPlaceholder('Search recipes...').fill('ambros')
  await page.getByRole('option', { name: 'Ambrosia', exact: true }).click()
  await expect(link).toBeVisible()

  await page.goBack()
  await expect(heading).toHaveText(/^This week/)
  await expect(link).toHaveCount(0)
  await page.goForward()
  await expect(heading).toHaveText(/^Next week/)
  await expect(link).toBeVisible()

  await page.reload()
  await expect(heading).toHaveText(/^Next week/)
  await expect(link).toBeVisible()

  const wednesday = '2026-03-04'
  await page.goto(`/plan?week=${wednesday}`)
  await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(/Wednesday/)
})

test('plan: pick a week from the heading calendar', async ({ page }) => {
  const heading = page.getByRole('heading', { level: 1 })

  await page.clock.setFixedTime(new Date(2026, 2, 4, 12))
  await page.goto('/plan')
  await expect(heading).toHaveText(/^This week/)
  // force: a real click at the heading's center, which the trigger's overlay must catch.
  await heading.click({ force: true })
  await page.getByRole('button', { name: 'Go to the Next Month' }).click()
  await page.locator('td[data-day="2026-04-15"] button').click()

  await expect(page).toHaveURL(/\?week=2026-04-12$/)
  await expect(heading).toHaveText(/^Apr 12/)
  await expect(page.getByRole('grid')).toHaveCount(0)
})

test('plan: changing week with the picker open keeps focus on the clicked control', async ({
  page,
}) => {
  const heading = page.getByRole('heading', { level: 1 })

  await page.clock.setFixedTime(new Date(2026, 9, 6, 12))
  await page.goto('/plan')
  await expect(heading).toHaveText(/^This week/)
  await page.getByRole('button', { name: 'Choose week' }).click()
  await expect(page.getByRole('grid')).toBeVisible()
  await page.getByRole('button', { name: 'Previous week' }).click()

  await expect(heading).toHaveText(/^Last week/)
  await expect(page.getByRole('grid')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Previous week' })).toBeFocused()
})

test('plan: dragging to the edge of a day scrolls it to reach later meals', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.clock.setFixedTime(new Date(2026, 10, 30, 12))
  await page.goto('/plan')
  const add = async (meal: string, query: string, nth: number) => {
    await page.getByRole('button', { name: `Add recipe to Monday ${meal}` }).click()
    await page.getByPlaceholder('Search recipes...').fill(query)
    await page
      .getByRole('option', { name: new RegExp(query, 'i') })
      .nth(nth)
      .click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await add('breakfast', 'ambros', 0)
  for (let i = 0; i < 4; i++) await add('lunch', 'salad', i)

  const link = page.getByRole('link', { name: 'Ambrosia', exact: true })
  const dinner = page.getByRole('button', { name: 'Add recipe to Monday dinner' })
  await expect(dinner).not.toBeInViewport()
  const from = (await link.boundingBox())!
  // Onto the scroll arrow from above the strip; the arrow must let auto-scroll see the strip under it.
  const right = page.locator('[aria-label="Scroll right"]').first()
  const arrow = (await right.boundingBox())!
  const x = arrow.x + arrow.width / 2
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2 + 20, from.y + from.height / 2, { steps: 5 })
  await expect(right).toHaveCSS('opacity', '1')
  await page.mouse.move(x, 10, { steps: 10 })
  // One step, so the pointer never crosses the strip and starts scrolling it before the arrow.
  await page.mouse.move(x, arrow.y + arrow.height / 2)
  await expect(dinner).toBeInViewport()
  const to = (await dinner.boundingBox())!
  await page.mouse.move(to.x + to.width / 2, to.y + to.height - 10, { steps: 10 })
  await page.mouse.up()
  await expect(
    page.getByRole('button', { name: 'Remove Ambrosia from Monday dinner', exact: true }),
  ).toHaveCount(1)
})

const keyboardToDinner = async (
  page: Page,
  key: string,
  step: () => Promise<unknown> = () => page.keyboard.press('ArrowRight'),
) => {
  await page.clock.setFixedTime(new Date(2026, 10, 30, 12))
  await page.goto('/plan')
  await page.getByRole('button', { name: 'Add recipe to Monday lunch' }).click()
  await page.getByPlaceholder('Search recipes...').fill('ambros')
  await page.getByRole('option', { name: 'Ambrosia', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const link = page.getByRole('link', { name: 'Ambrosia', exact: true })
  await link.focus()
  await page.keyboard.press('Space')
  await step()
  await page.keyboard.press(key)
  return link
}

test('plan: a keyboard drop keeps focus on the moved card', async ({ page }) => {
  const link = await keyboardToDinner(page, 'Space')
  await expect(
    page.getByRole('button', { name: 'Remove Ambrosia from Monday dinner', exact: true }),
  ).toHaveCount(1)
  await expect(link).toBeFocused()
})

test('plan: numpad arrows step a keyboard drag', async ({ page }) => {
  // NumLock off: the numpad sends an arrow key under a digit's code, which Playwright can't press.
  await keyboardToDinner(page, 'Space', () =>
    page.evaluate(() =>
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'Numpad6', bubbles: true }),
      ),
    ),
  )
  await expect(
    page.getByRole('button', { name: 'Remove Ambrosia from Monday dinner', exact: true }),
  ).toHaveCount(1)
})

test('plan: a rejected keyboard drop keeps focus on the card', async ({ page }) => {
  await page.route('**/rest/v1/meal_plan_slots*', (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({ status: 400, json: { code: 'P0001', message: 'rejected' } })
      : route.fallback(),
  )
  const link = await keyboardToDinner(page, 'Space')
  await expect(page.getByText("Couldn't move Ambrosia. It's back in Monday lunch.")).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Remove Ambrosia from Monday lunch', exact: true }),
  ).toHaveCount(1)
  await expect(link).toBeFocused()
})

test('plan: a keyboard drop leaves focus alone once the user moves it', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((r) => (release = r))
  await page.route('**/rest/v1/meal_plan_slots*', async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback()
    await held
    await route.fulfill({ status: 400, json: { code: 'P0001', message: 'rejected' } })
  })
  const link = await keyboardToDinner(page, 'Space')
  await expect(link).toBeFocused()
  await page.mouse.click(1, 400)
  await expect(page.locator('body')).toBeFocused()
  const refetch = page.waitForResponse(
    (r) => r.url().includes('/meal_plan_slots') && r.request().method() === 'GET',
  )
  release()
  await refetch
  await expect(
    page.getByRole('button', { name: 'Remove Ambrosia from Monday lunch', exact: true }),
  ).toHaveCount(1)
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
})

test('plan: arrow keys step a keyboard drag from meal to meal', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 30, 12))
  await page.goto('/plan')
  await page.getByRole('button', { name: 'Add recipe to Monday lunch' }).click()
  await page.getByPlaceholder('Search recipes...').fill('ambros')
  await page.getByRole('option', { name: 'Ambrosia', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('link', { name: 'Ambrosia', exact: true }).focus()
  await page.keyboard.press('Space')

  await page.keyboard.press('ArrowDown')
  await expect(page.getByText('Ambrosia is over Tuesday lunch.')).toBeAttached()
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByText('Ambrosia is over Tuesday breakfast.')).toBeAttached()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Space')

  await expect(
    page.getByRole('button', { name: 'Remove Ambrosia from Tuesday breakfast', exact: true }),
  ).toHaveCount(1)
})

test('plan: a keyboard drag opens a folded day as it steps into it', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 2, 12))
  await page.goto('/plan')
  await page.getByRole('button', { name: 'Add recipe to Wednesday lunch' }).click()
  await page.getByPlaceholder('Search recipes...').fill('ambros')
  await page.getByRole('option', { name: 'Ambrosia', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Show Tuesday' })).toBeVisible()
  await page.getByRole('link', { name: 'Ambrosia', exact: true }).focus()
  await page.keyboard.press('Space')

  await page.keyboard.press('ArrowUp')
  await expect(page.getByText('Ambrosia is over Tuesday lunch.')).toBeAttached()
  await page.keyboard.press('Space')

  await expect(
    page.getByRole('button', { name: 'Remove Ambrosia from Tuesday lunch', exact: true }),
  ).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Hide Tuesday' })).toBeVisible()
})

test('plan: quick keys through folded days land where they point', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 3, 12))
  await page.goto('/plan')
  await page.getByRole('button', { name: 'Add recipe to Thursday lunch' }).click()
  await page.getByPlaceholder('Search recipes...').fill('ambros')
  await page.getByRole('option', { name: 'Ambrosia', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('link', { name: 'Ambrosia', exact: true }).focus()
  await page.keyboard.press('Space')

  for (const key of ['ArrowUp', 'ArrowUp', 'ArrowLeft', 'Space']) await page.keyboard.press(key)

  await expect(
    page.getByRole('button', { name: 'Remove Ambrosia from Tuesday breakfast', exact: true }),
  ).toHaveCount(1)
})

test('plan: Tab cancels a keyboard drag instead of dropping the card', async ({ page }) => {
  await keyboardToDinner(page, 'Tab')
  await expect(page.getByText('Ambrosia stays in Monday lunch.')).toBeAttached()
  await expect(
    page.getByRole('button', { name: 'Remove Ambrosia from Monday lunch', exact: true }),
  ).toHaveCount(1)
})
