// Receipt scan: add a photo, start the analysis, the draft fills in, save.
// Recorded on a phone. No AI service is called: the scan request is answered
// here with a made-up receipt (clips/receipt-sample.png, drawn for this clip).
import { fileURLToPath } from 'node:url';

export const account = 'tester3';

const sample = fileURLToPath(new URL('./receipt-sample.png', import.meta.url));
const button = (page, name) => page.getByRole('button', { name, exact: true });
const tab = (page, name) => page.getByText(name, { exact: true }).filter({ visible: true }).last();
const dialog = (page) => page.getByRole('dialog');

const result = {
  date: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }),
  amount: 17.8, currency: 'CAD', merchant: 'Maple Cafe',
  category: '식비', sub_category: '카페/간식', file_name: 'receipt-sample.png',
  subtotal: 15.75, tax_amount: 2.05,
  items: [
    { name: 'Flat white', quantity: 1, unit_price: 5.25, total_price: 5.25 },
    { name: 'Almond croissant', quantity: 1, unit_price: 4.75, total_price: 4.75 },
    { name: 'Oat latte', quantity: 1, unit_price: 5.75, total_price: 5.75 },
  ],
};

// Scroll an element smoothly into view (taps only reach what is on screen).
const reveal = async (page, locator) => {
  await locator.evaluate((el) => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  await page.waitForTimeout(700);
};

export async function setup(page) {
  await page.route('**/api/ai/parse-stream*', async (route) => {
    await new Promise((r) => setTimeout(r, 1800)); // a believable wait
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ event: 'success', result })}\n\n`,
    });
  });
  await tab(page, 'List').click();
  await button(page, 'Personal').click();
  await button(page, 'Canada').click();
  await page.getByText('Netflix', { exact: true }).first().waitFor();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(800);
}

export async function play(page, ui) {
  const d = dialog(page);
  await ui.pause(800);
  await ui.click(page.locator('main').getByRole('button', { name: 'Add', exact: true }).first(), { before: 250, after: 300 });
  await page.getByText('New transaction', { exact: true }).waitFor();
  await ui.pause(900);
  const add = page.getByRole('button', { name: 'Add photo', exact: true });
  await reveal(page, add);
  const chooser = page.waitForEvent('filechooser');
  await ui.click(add, { before: 250, after: 0 });
  await (await chooser).setFiles(sample);
  await ui.pause(900);
  const start = page.getByRole('button', { name: 'Start analysis', exact: true });
  await reveal(page, start);
  await ui.click(start, { before: 250, after: 0 });
  await page.getByText('Fields filled from scan. Review and save.').waitFor();
  await ui.pause(1800); // the draft is filled in
  const save = page.getByRole('button', { name: /^Save/ }).filter({ visible: true }).last();
  await reveal(page, save);
  await ui.pause(900);
  await ui.click(save, { before: 300, after: 0 });
  await page.getByText('Saved', { exact: true }).first().waitFor();
  await ui.pause(1800);
}
