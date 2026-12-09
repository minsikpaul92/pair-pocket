// A credit card payment moves money but is not spending: log one from the
// List, then the Dashboard still shows the same expenses. Recorded on a phone.
export const account = 'tester3';
export const crf = '30';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const tab = (page, name) => page.getByText(name, { exact: true }).filter({ visible: true }).last();
const dialog = (page) => page.getByRole('dialog');

// Scroll an element smoothly into view (taps only reach what is on screen).
const reveal = async (page, locator) => {
  await locator.evaluate((el) => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  await page.waitForTimeout(700);
};

export async function setup(page) {
  await tab(page, 'Dashboard').click();
  await button(page, 'Personal').click();
  await button(page, 'Canada').click();
  await page.getByText('$269.20', { exact: true }).first().waitFor();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(800);
}

export async function play(page, ui) {
  const d = dialog(page);
  await ui.pause(1500); // Expenses $269.20 before
  await ui.click(tab(page, 'List'), { before: 250, after: 900 });
  await page.getByText('Netflix', { exact: true }).first().waitFor();
  await page.waitForLoadState('networkidle');
  await ui.pause(500);
  const add = page.locator('main').getByRole('button', { name: 'Add', exact: true }).first();
  await ui.click(add, { before: 250, after: 300 });
  await page.getByText('New transaction', { exact: true }).waitFor();
  await ui.pause(900);
  await reveal(page, page.locator('[data-tour="entry-type"]'));
  await ui.click(page.locator('[data-tour="entry-type"]').getByText('Move/Settle', { exact: true }), { before: 250, after: 500 });
  await ui.click(page.getByText('Card payoff', { exact: true }), { before: 250, after: 500 });
  await ui.click(page.locator('input[inputmode="decimal"]').filter({ visible: true }).first(), { before: 200, after: 150 });
  await page.keyboard.type('250', { delay: 100 });
  await ui.pause(400);
  await ui.click(page.getByText('Select card', { exact: true }), { before: 250, after: 500 });
  await ui.click(page.getByText('TD Visa', { exact: true }).last(), { before: 250, after: 500 });
  const save = page.getByRole('button', { name: 'Save', exact: true }).filter({ visible: true }).last();
  await reveal(page, save);
  await ui.click(save, { before: 300, after: 0 });
  await d.waitFor({ state: 'detached' });
  await page.getByText('Saved', { exact: true }).first().waitFor();
  await ui.pause(1600); // the payment sits in the list
  await ui.click(tab(page, 'Dashboard'), { before: 250, after: 0 });
  await page.getByText('$269.20', { exact: true }).first().waitFor();
  await ui.pause(2200); // Expenses unchanged
}
