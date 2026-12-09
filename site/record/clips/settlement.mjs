// Settle part of a dinner: the Settle form is open on the first frame, a friend
// paid back $25.00, so the expense is stamped Partial and the repayment shows
// up in the list. Recorded on a phone.
export const account = 'tester3';
export const poster = 45;

const button = (page, name) => page.getByRole('button', { name, exact: true });
const tab = (page, name) => page.getByText(name, { exact: true }).filter({ visible: true }).last();
const dialog = (page) => page.getByRole('dialog');

// Scroll an element smoothly into view (taps only reach what is on screen).
const reveal = async (page, locator) => {
  await locator.evaluate((el) => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  await page.waitForTimeout(700);
};

export async function setup(page) {
  await tab(page, 'List').click();
  await button(page, 'Personal').click();
  await button(page, 'Canada').click();
  await page.getByText('Dinner with friends', { exact: true }).first().waitFor();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(800);
  // The clip starts on the Settle form for the dinner, so the poster shows it.
  await page.getByText('Dinner with friends', { exact: true }).first().click();
  const settle = page.getByRole('dialog').getByRole('button', { name: 'Settle', exact: true });
  await settle.waitFor();
  await page.waitForTimeout(500);
  await reveal(page, settle);
  await settle.click();
  await page.getByPlaceholder('e.g. Lucy').waitFor();
  await page.evaluate(() => document.querySelector('[role="dialog"]')?.scrollTo({ top: 0 }));
  await page.waitForTimeout(800);
}

export async function play(page, ui) {
  await ui.pause(1000); // the Settle form: $100.00 left to settle
  // A friend only paid back part of it: $25.00.
  const amount = page.locator('input[inputmode="decimal"]').filter({ visible: true }).first();
  await ui.click(amount, { before: 250, after: 150 });
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace', { delay: 60 });
  for (let i = 0; i < 8; i++) await page.keyboard.press('Backspace');
  await page.keyboard.type('25', { delay: 110 });
  await ui.pause(900);
  const name = page.getByPlaceholder('e.g. Lucy');
  await reveal(page, name);
  await ui.click(name, { before: 250, after: 150 });
  await page.keyboard.type('Lucy', { delay: 90 });
  await ui.pause(600);
  const save = page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true });
  await reveal(page, save);
  await ui.click(save, { before: 300, after: 0 });
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await page.getByText('Saved', { exact: true }).first().waitFor();
  await ui.pause(2600); // Dinner is stamped Partial, $75.00 left
}
