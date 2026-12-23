import { test, expect } from './fixtures'
import type { Locator, Page } from '@playwright/test'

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

  await page.getByRole('button', { name: `Options for Ambrosia in ${where}`, exact: true }).click()
  await page.getByRole('menuitem', { name: 'Remove' }).click()
  await expect(link).toHaveCount(0)
  await expect(page.getByText(`Removed "Ambrosia" from ${where}`)).toBeVisible()
})

test('plan: drag a recipe to another meal, persist across reload, undo', async ({ page }) => {
  const now = new Date()
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(now)
  const link = page.getByRole('link', { name: 'Ambrosia', exact: true })
  const lunch = page.getByRole('button', { name: `Add recipe to ${weekday} lunch` })
  const inMeal = (meal: string) =>
    page.getByRole('button', { name: `Options for Ambrosia in ${weekday} ${meal}`, exact: true })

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
    await link.scrollIntoViewIfNeeded()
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

  await page.goBack()
  await link.click()
  await expect(page).toHaveURL(/\/recipes\/ambrosia$/)
})

// Adds the nth recipe matching `query` to a Monday meal and returns its name.
const addNth = async (page: Page, meal: string, query: string, nth: number) => {
  await page.getByRole('button', { name: `Add recipe to Monday ${meal}` }).click()
  await page.getByPlaceholder('Search recipes...').fill(query)
  const option = page.getByRole('option', { name: new RegExp(query, 'i') }).nth(nth)
  const name = (await option.textContent())!.trim()
  await option.click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  return name
}

const mealOrder = (page: Page, meal: string) =>
  page
    .getByRole('button', { name: new RegExp(`^Options for .+ in Monday ${meal}$`) })
    .evaluateAll((els) =>
      els.map((e) => e.getAttribute('aria-label')!.replace(/^Options for (.+) in .+$/, '$1')),
    )

// Step by step, as a person drags, letting the cards settle each time.
const dragOnto = async (page: Page, from: string, onto: string | Locator) => {
  const a = (await page.getByRole('link', { name: from, exact: true }).boundingBox())!
  const to = typeof onto === 'string' ? page.getByRole('link', { name: onto, exact: true }) : onto
  const b = (await to.boundingBox())!
  const [x0, y] = [a.x + a.width / 2, a.y + a.height / 2]
  const x1 = b.x + b.width / 4
  await page.mouse.move(x0, y)
  await page.mouse.down()
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(x0 + ((x1 - x0) * i) / 12, y)
    await page.waitForFunction(() =>
      document
        .getAnimations()
        .every((a) => a.playState !== 'running' || !(a.timeline instanceof DocumentTimeline)),
    )
  }
  await page.mouse.up()
}

test('plan: drag a recipe to an earlier spot in its meal, persist across reload', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 10, 30, 12))
  await page.goto('/plan')
  const names: string[] = []
  for (let i = 0; i < 3; i++) names.push(await addNth(page, 'dinner', 'salad', i))
  const [first, second, third] = names
  await page.getByRole('link', { name: first, exact: true }).scrollIntoViewIfNeeded()
  await expect.poll(() => mealOrder(page, 'dinner')).toEqual(names)

  await dragOnto(page, third, first)
  await expect.poll(() => mealOrder(page, 'dinner')).toEqual([third, first, second])
  await expect(page.getByText(/^Moved "/)).toHaveCount(0)

  await page.reload()
  await expect.poll(() => mealOrder(page, 'dinner')).toEqual([third, first, second])
})

test('plan: drag a recipe into the middle of another meal', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 30, 12))
  await page.goto('/plan')
  // The meal it leaves keeps a card, so React still renders that list after the move.
  const ambrosia = await addNth(page, 'breakfast', 'ambros', 0)
  const stays = await addNth(page, 'breakfast', 'chicken', 0)
  const lunch = [await addNth(page, 'lunch', 'salad', 0), await addNth(page, 'lunch', 'salad', 1)]
  await page.getByRole('link', { name: ambrosia, exact: true }).scrollIntoViewIfNeeded()

  await dragOnto(page, ambrosia, lunch[1])
  await expect.poll(() => mealOrder(page, 'lunch')).toEqual([lunch[0], ambrosia, lunch[1]])
  await expect.poll(() => mealOrder(page, 'breakfast')).toEqual([stays])

  await page.reload()
  await expect.poll(() => mealOrder(page, 'lunch')).toEqual([lunch[0], ambrosia, lunch[1]])
})

test('plan: drag a recipe onto a meal label to put it first', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 30, 12))
  await page.goto('/plan')
  const ambrosia = await addNth(page, 'breakfast', 'ambros', 0)
  const lunch = [await addNth(page, 'lunch', 'salad', 0), await addNth(page, 'lunch', 'salad', 1)]
  await page.getByRole('link', { name: ambrosia, exact: true }).scrollIntoViewIfNeeded()

  await dragOnto(page, ambrosia, page.locator('[data-flip="2026-11-30:lunch"]').getByText('lunch'))
  await expect.poll(() => mealOrder(page, 'lunch')).toEqual([ambrosia, ...lunch])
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
  // Adding scrolls the strip to the new card, past Ambrosia.
  await link.scrollIntoViewIfNeeded()
  await expect(dinner).not.toBeInViewport()
  const from = (await link.boundingBox())!
  // Onto the scroll arrow from above the strip; the arrow must let auto-scroll see the strip under it.
  const right = link.locator('xpath=ancestor::section').locator('[aria-label="Scroll right"]')
  const arrow = (await right.boundingBox())!
  const x = arrow.x + arrow.width / 2
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2 + 20, from.y + from.height / 2, { steps: 5 })
  await expect(right).toHaveCSS('opacity', '1')
  await page.mouse.move(x, 10, { steps: 10 })
  // One step, so the pointer never crosses the strip and starts scrolling it before the arrow.
  await page.mouse.move(x, arrow.y + arrow.height / 2)
  const strip = link.locator('xpath=ancestor::div[contains(@class, "overflow-x-auto")]')
  await expect
    .poll(() => strip.evaluate((e) => e.scrollLeft + e.clientWidth >= e.scrollWidth - 1))
    .toBe(true)
  const to = (await dinner.boundingBox())!
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 5 })
  await page.mouse.up()
  await expect(
    page.getByRole('button', { name: 'Options for Ambrosia in Monday dinner', exact: true }),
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
  await expect(page.getByRole('button', { name: 'Add recipe to Monday lunch' })).toBeFocused()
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
    page.getByRole('button', { name: 'Options for Ambrosia in Monday dinner', exact: true }),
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
    page.getByRole('button', { name: 'Options for Ambrosia in Monday dinner', exact: true }),
  ).toHaveCount(1)
})

test('plan: a rejected keyboard drop keeps focus on the card', async ({ page }) => {
  await page.route('**/rest/v1/rpc/move_slot', (route) =>
    route.fulfill({ status: 400, json: { code: 'P0001', message: 'rejected' } }),
  )
  const link = await keyboardToDinner(page, 'Space')
  await expect(page.getByText("Couldn't move Ambrosia. It's back in Monday lunch.")).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Options for Ambrosia in Monday lunch', exact: true }),
  ).toHaveCount(1)
  await expect(link).toBeFocused()
})

test('plan: a keyboard drop leaves focus alone once the user moves it', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((r) => (release = r))
  await page.route('**/rest/v1/rpc/move_slot', async (route) => {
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
    page.getByRole('button', { name: 'Options for Ambrosia in Monday lunch', exact: true }),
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
  await expect(page.getByRole('button', { name: 'Add recipe to Monday lunch' })).toBeFocused()
  await page.getByRole('link', { name: 'Ambrosia', exact: true }).focus()
  await page.keyboard.press('Space')

  await page.keyboard.press('ArrowDown')
  await expect(page.getByText('Ambrosia is position 1 of 1 in Tuesday lunch.')).toBeAttached()
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByText('Ambrosia is position 1 of 1 in Tuesday breakfast.')).toBeAttached()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Space')

  await expect(
    page.getByRole('button', { name: 'Options for Ambrosia in Tuesday breakfast', exact: true }),
  ).toHaveCount(1)
})

test('plan: a keyboard step right holds the card over its drop spot', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 30, 12))
  await page.goto('/plan')
  for (const [query, name] of [
    ['ambros', 'Ambrosia'],
    ['salad', undefined],
  ] as const) {
    await page.getByRole('button', { name: 'Add recipe to Monday lunch' }).click()
    await page.getByPlaceholder('Search recipes...').fill(query)
    const options = page.getByRole('option', name ? { name, exact: true } : {})
    await options.first().click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  const link = page.getByRole('link', { name: 'Ambrosia', exact: true })
  await link.focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByText('Ambrosia is position 2 of 2 in Monday lunch.')).toBeAttached()

  const centre = async (l: Locator) => {
    const b = (await l.boundingBox())!
    return b.x + b.width / 2
  }
  const spot = link.locator('xpath=ancestor::li')
  const overlay = page.locator('[data-dnd-overlay]')
  await expect
    .poll(async () => Math.abs((await centre(overlay)) - (await centre(spot))))
    .toBeLessThan(2)
})

test('plan: a keyboard step to the end of a meal scrolls its drop spot into view', async ({
  page,
}) => {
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
  await link.scrollIntoViewIfNeeded()
  await link.focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('Shift+ArrowRight')
  await expect(page.getByText('Ambrosia is position 5 of 5 in Monday lunch.')).toBeAttached()

  const strip = link.locator('xpath=ancestor::div[contains(@class, "overflow-x-auto")]')
  const ghost = (await page.locator('[data-flip="ghost"]').boundingBox())!
  const clip = (await strip.boundingBox())!
  expect(ghost.x).toBeGreaterThanOrEqual(clip.x - 1)
  expect(ghost.x + ghost.width).toBeLessThanOrEqual(clip.x + clip.width + 1)
  const overlay = (await page.locator('[data-dnd-overlay]').boundingBox())!
  expect(Math.abs(overlay.x + overlay.width / 2 - (ghost.x + ghost.width / 2))).toBeLessThan(2)
})

test('plan: quick keys land where they point', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 3, 12))
  await page.goto('/plan')
  await page.getByRole('button', { name: 'Add recipe to Thursday lunch' }).click()
  await page.getByPlaceholder('Search recipes...').fill('ambros')
  await page.getByRole('option', { name: 'Ambrosia', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Add recipe to Thursday lunch' })).toBeFocused()
  await page.getByRole('link', { name: 'Ambrosia', exact: true }).focus()
  await page.keyboard.press('Space')

  for (const key of ['ArrowUp', 'ArrowUp', 'ArrowLeft', 'Space']) await page.keyboard.press(key)

  await expect(
    page.getByRole('button', { name: 'Options for Ambrosia in Tuesday breakfast', exact: true }),
  ).toHaveCount(1)
})

test('plan: arrow keys reorder a recipe within its meal, persist across reload', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 10, 30, 12))
  await page.goto('/plan')
  const names: string[] = []
  for (let i = 0; i < 3; i++) names.push(await addNth(page, 'dinner', 'salad', i))
  const [first, second, third] = names
  await expect.poll(() => mealOrder(page, 'dinner')).toEqual(names)

  await page.getByRole('link', { name: third, exact: true }).focus()
  for (const key of ['Space', 'ArrowLeft', 'ArrowLeft', 'Space']) await page.keyboard.press(key)
  await expect.poll(() => mealOrder(page, 'dinner')).toEqual([third, first, second])
  await expect(page.getByText(/^Moved "/)).toHaveCount(0)

  await page.reload()
  await expect.poll(() => mealOrder(page, 'dinner')).toEqual([third, first, second])
})

test('plan: Shift+Arrow jumps a keyboard drag to the end of the next meal', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 30, 12))
  await page.goto('/plan')
  const ambrosia = await addNth(page, 'breakfast', 'ambros', 0)
  const lunch = [await addNth(page, 'lunch', 'salad', 0), await addNth(page, 'lunch', 'salad', 1)]

  await page.getByRole('link', { name: ambrosia, exact: true }).focus()
  for (const key of ['Space', 'Shift+ArrowRight', 'Space']) await page.keyboard.press(key)

  await expect.poll(() => mealOrder(page, 'lunch')).toEqual([...lunch, ambrosia])
})

test('plan: Tab cancels a keyboard drag instead of dropping the card', async ({ page }) => {
  await keyboardToDinner(page, 'Tab')
  await expect(page.getByText('Ambrosia stays in Monday lunch.')).toBeAttached()
  await expect(
    page.getByRole('button', { name: 'Options for Ambrosia in Monday lunch', exact: true }),
  ).toHaveCount(1)
})

const addRecipe = async (page: Page, meal: string, query: string, name: string) => {
  await page.getByRole('button', { name: `Add recipe to ${meal}` }).click()
  await page.getByPlaceholder('Search recipes...').fill(query)
  await page.getByRole('option', { name, exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

const addAmbrosia = async (page: Page, meal: string) => {
  await page.clock.setFixedTime(new Date(2026, 10, 30, 12))
  await page.goto('/plan')
  await addRecipe(page, meal, 'ambros', 'Ambrosia')
  return page.getByRole('button', { name: `Options for Ambrosia in ${meal}`, exact: true })
}

test('plan: removing through the card menu shows Undo and focuses the remaining recipe', async ({
  page,
}) => {
  const options = await addAmbrosia(page, 'Monday lunch')
  await addRecipe(page, 'Monday lunch', 'angel food cake', 'Angel Food Cake')

  await options.click()
  await page.getByRole('menuitem', { name: 'Remove' }).click()

  await expect(page.getByText('Removed "Ambrosia" from Monday lunch')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Ambrosia', exact: true })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Angel Food Cake', exact: true })).toBeFocused()
})

test('plan: move a recipe through its menu with the mouse', async ({ page }) => {
  const options = await addAmbrosia(page, 'Saturday dinner')
  await options.scrollIntoViewIfNeeded()
  const y = await page.evaluate(() => window.scrollY)
  expect(y).toBeGreaterThan(0)

  await options.click()
  await page.getByRole('menuitem', { name: 'Move to…' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sunday breakfast' }).click()

  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Options for Ambrosia in Sunday breakfast', exact: true }),
  ).toHaveCount(1)
  await expect(page.getByText('Moved "Ambrosia" to Sunday breakfast')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Ambrosia', exact: true })).toBeFocused()
  expect(await page.evaluate(() => window.scrollY)).toBe(y)
  await expect(page.locator('body')).not.toHaveCSS('pointer-events', 'none')
})

test('plan: move a recipe through its menu with the keyboard', async ({ page }) => {
  const options = await addAmbrosia(page, 'Monday lunch')
  await options.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menuitem', { name: 'Move to…' })).toBeFocused()
  await page.keyboard.press('Enter')
  await page.getByRole('dialog').getByRole('button', { name: 'Tuesday dinner' }).focus()
  // Focus inside the dialog's aria-hidden backdrop goes unannounced in some screen readers.
  const hidden = page.evaluateHandle(
    () =>
      new Promise<boolean>((resolve) =>
        document.addEventListener(
          'focusin',
          (e) => resolve(!!(e.target as Element).closest('[aria-hidden="true"]')),
          { once: true },
        ),
      ),
  )
  await page.keyboard.press('Enter')

  await expect(
    page.getByRole('button', { name: 'Options for Ambrosia in Tuesday dinner', exact: true }),
  ).toHaveCount(1)
  await expect(page.getByRole('link', { name: 'Ambrosia', exact: true })).toBeFocused()
  expect(await (await hidden).jsonValue()).toBe(false)
})

test('plan: picking the current meal closes the move panel and moves nothing', async ({ page }) => {
  const options = await addAmbrosia(page, 'Monday lunch')
  await options.click()
  await page.getByRole('menuitem', { name: 'Move to…' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Monday lunch' }).click()

  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(options).toHaveCount(1)
  await expect(page.getByText(/^Moved "Ambrosia"/)).toHaveCount(0)
  await expect(page.locator('body')).not.toHaveCSS('pointer-events', 'none')
  await expect(options).toBeFocused()
})

test('plan: Escape closes the move panel back to the card menu', async ({ page }) => {
  const options = await addAmbrosia(page, 'Monday lunch')
  await options.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')

  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(options).toBeFocused()
})

const openSwap = async (page: Page, options: Locator, { keyboard = false } = {}) => {
  const item = page.getByRole('menuitem', { name: 'Swap for…' })
  if (keyboard) {
    await options.focus()
    await page.keyboard.press('Enter')
    await item.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByPlaceholder('Search recipes...')).toBeFocused()
  } else {
    await options.click()
    await item.click()
  }
}

test('plan: swap a recipe through its menu with the mouse, persist across reload, undo', async ({
  page,
}) => {
  const options = await addAmbrosia(page, 'Monday lunch')
  await openSwap(page, options)
  await page.getByPlaceholder('Search recipes...').fill('angel food cake')
  await page.getByRole('option', { name: 'Angel Food Cake', exact: true }).click()

  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Options for Angel Food Cake in Monday lunch', exact: true }),
  ).toHaveCount(1)
  await expect(page.getByRole('link', { name: 'Ambrosia', exact: true })).toHaveCount(0)
  await expect(
    page.getByText('Swapped "Ambrosia" for "Angel Food Cake" in Monday lunch'),
  ).toBeVisible()

  await page.reload()
  await expect(page.getByRole('link', { name: 'Angel Food Cake', exact: true })).toHaveCount(1)
  await expect(page.getByRole('link', { name: 'Ambrosia', exact: true })).toHaveCount(0)

  await openSwap(
    page,
    page.getByRole('button', { name: 'Options for Angel Food Cake in Monday lunch' }),
  )
  await page.getByPlaceholder('Search recipes...').fill('ambros')
  await page.getByRole('option', { name: 'Ambrosia', exact: true }).click()
  await expect(
    page.getByText('Swapped "Angel Food Cake" for "Ambrosia" in Monday lunch'),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('link', { name: 'Angel Food Cake', exact: true })).toHaveCount(1)
  await expect(page.getByRole('link', { name: 'Ambrosia', exact: true })).toHaveCount(0)
})

test('plan: a keyboard swap focuses the swapped card', async ({ page }) => {
  const options = await addAmbrosia(page, 'Monday lunch')
  await openSwap(page, options, { keyboard: true })
  await page.keyboard.type('angel food cake')
  await page.getByRole('option', { name: 'Angel Food Cake', exact: true }).waitFor()
  await page.keyboard.press('Enter')

  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Angel Food Cake', exact: true })).toBeFocused()
})

test('plan: Escape closes the swap picker back to the card menu button', async ({ page }) => {
  const options = await addAmbrosia(page, 'Monday lunch')
  await openSwap(page, options, { keyboard: true })
  await page.keyboard.press('Escape')

  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(options).toBeFocused()
})

test("plan: the swap picker shows the meal's other recipe as Added", async ({ page }) => {
  const options = await addAmbrosia(page, 'Monday lunch')
  await addRecipe(page, 'Monday lunch', 'angel food cake', 'Angel Food Cake')

  await openSwap(page, options)
  await page.getByPlaceholder('Search recipes...').fill('angel food cake')
  await expect(
    page.getByRole('option', { name: 'Angel Food Cake Added', exact: true }),
  ).toBeVisible()
})

test('plan: the swap picker stays open when the mouse moves over the closing menu', async ({
  page,
}) => {
  const options = await addAmbrosia(page, 'Monday lunch')
  await options.click()
  const item = page.getByRole('menuitem', { name: 'Swap for…' })
  const box = (await item.boundingBox())!
  await item.click()
  await page.mouse.move(box.x + box.width / 2 + 3, box.y + box.height / 2 + 1)
  await page.mouse.move(box.x + box.width / 2 + 6, box.y + box.height / 2 + 2)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(page.getByPlaceholder('Search recipes...')).toBeVisible()
})
