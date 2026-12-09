// Add an expense: type an amount, pick a merchant from the suggestions, save,
// and see the new row at the top of the list. Recorded on a phone.
export const account = 'tester3';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const tab = (page, name) => page.getByText(name, { exact: true }).filter({ visible: true }).last();
const dialog = (page) => page.getByRole('dialog');

export async function setup(page) {
  await tab(page, 'List').click();
  await button(page, 'Personal').click();
  await button(page, 'Canada').click();
  await page.getByText('Netflix', { exact: true }).first().waitFor();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(800);
}

export async function play(page, ui) {
  await ui.pause(800);
  await ui.click(page.locator('main').getByRole('button', { name: 'Add', exact: true }).first(), { before: 200, after: 500 });
  const d = dialog(page);
  await ui.click(d.locator('input[inputmode="decimal"]'), { before: 150, after: 150 });
  await page.keyboard.type('18.50', { delay: 90 });
  await ui.pause(400);
  await ui.click(d.getByPlaceholder('Select merchant'), { before: 200, after: 150 });
  await page.keyboard.type('Star', { delay: 90 });
  await ui.pause(500);
  await ui.click(d.getByText('Starbucks', { exact: true }).first(), { before: 200, after: 500 });
  await ui.pause(500);
  await ui.click(d.getByRole('button', { name: 'Save', exact: true }), { before: 250, after: 0 });
  await d.waitFor({ state: 'detached' });
  await page.getByText('Saved', { exact: true }).first().waitFor();
  await ui.pause(1800); // the new row sits in the list
}
