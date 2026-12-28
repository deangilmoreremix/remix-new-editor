const { launch, shots } = require('./lib.cjs');
async function newDesign(page) {
  await page.goto('http://localhost:4200/media/designer', { waitUntil: 'networkidle' });
  await page.getByText('New Photo', { exact: true }).click();
  await page.locator('.z-400').getByText('Instagram Post', { exact: true }).click();
  await page.locator('.z-400 button').filter({ hasText: /^Create/ }).last().click();
  await page.waitForTimeout(1500);
}
async function addText(page, text, x, y) {
  await page.mouse.click(379, 269); // Text tool
  await page.waitForTimeout(300);
  await page.mouse.click(x, y);
  await page.waitForTimeout(800);
  await page.mouse.dblclick(x + 17, y + 8);
  await page.waitForTimeout(500);
  await page.keyboard.press('Control+a');
  await page.keyboard.type(text);
  await page.waitForTimeout(300);
  await page.mouse.click(950, 700); // commit by clicking blank canvas (Escape cancels the edit)
  await page.waitForTimeout(500);
  // widen so the variable does not wrap
  const w = page.locator('input[type=number], input[inputmode=numeric]').nth(2);
  await page.waitForTimeout(200);
}
async function openBulk(page) {
  await page.getByText('File', { exact: true }).first().click();
  await page.getByText(/^Bulk Create/).first().click();
  await page.waitForTimeout(800);
}
module.exports = { launch, shots, newDesign, addText, openBulk };
