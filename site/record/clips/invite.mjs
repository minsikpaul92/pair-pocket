// Invite a partner: the invite dialog (already open on the first frame), email and
// shared start date, send. Recorded on a phone. The demo couple is already
// linked, so setup disconnects Tester 3 first (the backend stubs the email).
export const account = 'tester3';
export const poster = 40; // webp quality, keeps the poster under 40 KB

const button = (page, name) => page.getByRole('button', { name, exact: true });
const tab = (page, name) => page.getByText(name, { exact: true }).filter({ visible: true }).last();
const invite = (page) => page.getByRole('button', { name: 'Invite', exact: true }).filter({ visible: true }).first();
const dialog = (page) => page.getByRole('dialog');

async function type(page, ui, locator, text) {
  await ui.click(locator, { before: 250, after: 150 });
  await page.keyboard.type(text, { delay: 45 });
}

export async function setup(page) {
  await page.evaluate(async () => {
    const res = await fetch('http://localhost:8000/api/invitations/partnership', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${localStorage.getItem('pairpocket_token')}` },
    });
    if (!res.ok && res.status !== 400 && res.status !== 404) throw new Error(`unlink answered ${res.status}`);
  });
  await page.reload();
  await tab(page, 'Dashboard').click();
  await button(page, 'Canada').click();
  await invite(page).waitFor();
  await page.waitForLoadState('networkidle');
  // The clip starts on the open invite dialog, so the poster shows it.
  await invite(page).click();
  await dialog(page).getByPlaceholder('partner@gmail.com').waitFor();
  await page.waitForTimeout(900);
}

export async function play(page, ui) {
  const d = dialog(page);
  await ui.pause(700);
  await type(page, ui, d.getByPlaceholder('partner@gmail.com'), 'partner@example.com');
  await ui.pause(400);
  // Shared ledger starts on the 1st of this month.
  await ui.click(d.getByText('Wed, December 9, 2026', { exact: true }), { before: 200, after: 300 });
  await ui.click(page.getByRole('button', { name: '1', exact: true }).first(), { before: 200, after: 400 });
  await ui.click(d.getByRole('button', { name: 'Send invite', exact: true }), { before: 300, after: 0 });
  await page.getByText('Invitation email sent.').first().waitFor();
  await ui.pause(1800);
}
