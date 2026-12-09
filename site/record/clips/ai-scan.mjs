// Receipt scan: the new transaction form starts open with the receipt attached,
// tap Start analysis, the draft fills in, then a slow scroll shows the merchant,
// category and line items. Recorded on a phone. No AI service is called: the scan request is answered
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

// Scroll the form smoothly (ease in and out) so it reads like a finger swipe.
const glide = (page, locator, delta, ms) =>
  locator.evaluate((el, [d, t]) => {
    let box = el;
    while (box && !(box.scrollHeight > box.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(box).overflowY))) {
      box = box.parentElement;
    }
    if (!box) return;
    const from = box.scrollTop;
    const start = performance.now();
    return new Promise((done) => {
      const step = (now) => {
        const p = Math.min((now - start) / t, 1);
        box.scrollTop = from + d * (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
        p < 1 ? requestAnimationFrame(step) : done();
      };
      requestAnimationFrame(step);
    });
  }, [delta, ms]);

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
  // Start on the open form with the receipt attached (the poster shows it).
  await page.locator('main').getByRole('button', { name: 'Add', exact: true }).first().click();
  await page.getByText('New transaction', { exact: true }).waitFor();
  await page.waitForTimeout(900);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add photo', exact: true }).click();
  await (await chooser).setFiles(sample);
  await page.getByRole('button', { name: 'Start analysis', exact: true }).waitFor();
  await page.evaluate(() => document.activeElement?.blur());
  await glide(page, page.getByText('Merchant', { exact: true }).first(), -3000, 1); // form back to its top
  await page.waitForTimeout(1200);
}

export async function play(page, ui) {
  await ui.pause(1000);
  await ui.click(page.getByRole('button', { name: 'Start analysis', exact: true }), { before: 450, after: 0 });
  await page.getByText('Fields filled from scan. Review and save.').waitFor();
  await ui.pause(1600); // amount, subtotal and tax at the top
  const form = page.getByText('Merchant', { exact: true }).first();
  await glide(page, form, 360, 1600); // merchant, category, sub-category
  await ui.pause(1500);
  await glide(page, form, 330, 1600); // the three line items
  await ui.pause(1000);
}
