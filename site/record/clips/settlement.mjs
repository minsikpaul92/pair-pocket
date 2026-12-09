// Settle a dinner a friend paid back: open the expense, tap Settle, say who
// paid, save. The expense is then stamped Settled and the repayment shows up
// in the list. Recorded on a phone.
export const account = 'tester3';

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
}

export async function play(page, ui) {
  const d = dialog(page);
  await ui.pause(800);
  await ui.click(page.getByText('Dinner with friends', { exact: true }).first(), { before: 200, after: 700 });
  const settle = d.getByRole('button', { name: 'Settle', exact: true });
  await reveal(page, settle);
  await ui.click(settle, { before: 300, after: 700 });
  await ui.click(page.getByPlaceholder('e.g. Lucy'), { before: 250, after: 150 });
  await page.keyboard.type('Lucy', { delay: 90 });
  await ui.pause(600);
  const save = page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true });
  await reveal(page, save);
  await ui.click(save, { before: 300, after: 0 });
  await d.waitFor({ state: 'detached' });
  await page.getByText('Saved', { exact: true }).first().waitFor();
  await ui.pause(2200);
}
