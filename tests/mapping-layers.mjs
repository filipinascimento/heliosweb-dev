// Run with ENGINE=chromium|firefox|webkit node tests/mapping-layers.mjs <origin> <Helios Web checkout>.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const [origin, checkout] = process.argv.slice(2);
const engine = process.env.ENGINE || 'chromium';
const browsers = createRequire(resolve(checkout, 'package.json'))('playwright');
const browser = await browsers[engine].launch(
  engine === 'chromium'
    ? { channel: process.env.CHROME_CHANNEL, args: ['--enable-unsafe-swiftshader'] }
    : {},
);
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto(
    new URL('/concepts/workspace/studio/?renderer=webgl&tool=style&tab=density', origin).href,
  );
  await page.waitForSelector('body[data-ready]');
  const mapper = page.locator('.module[data-key="style"]');
  const tab = (name) => mapper.getByRole('tab', { name, exact: true }).click();
  const toggle = (host, name) => host.getByRole('switch', { name, exact: true });
  const number = (host, name) => host.getByRole('spinbutton', { name, exact: true });
  const visibility = mapper.getByRole('radiogroup', { name: 'Visibility', exact: true });
  const set = async (input, value) => {
    await input.fill(value);
    await input.press('Tab');
  };
  const density = toggle(mapper, 'Show density');
  await density.uncheck();
  assert.equal(await number(mapper, 'Bandwidth').isVisible(), false);
  assert.equal(await mapper.getByText('Comparison', { exact: true }).isVisible(), false);
  await density.check();
  await set(number(mapper, 'Bandwidth'), '14');
  await density.uncheck();
  assert.equal(await number(mapper, 'Bandwidth').isVisible(), false);
  await density.check();
  assert.equal(await number(mapper, 'Bandwidth').inputValue(), '14');

  await tab('Labels');
  await visibility.getByRole('radio', { name: 'Selected only' }).click();
  await mapper.getByText('Visibility budget', { exact: true }).click();
  await set(number(mapper, 'Maximum labels'), '23');
  await visibility.getByRole('radio', { name: 'Off' }).click();
  assert.equal(await mapper.getByRole('heading', { name: 'Visuals', exact: true }).isVisible(), false);
  assert.equal(await number(mapper, 'Maximum labels').isVisible(), false);
  assert.equal(await mapper.getByLabel('Text source', { exact: true }).isVisible(), false);
  await visibility.getByRole('radio', { name: 'Selected only' }).click();
  assert.equal(await number(mapper, 'Maximum labels').inputValue(), '23');
  assert.ok(await mapper.getByRole('heading', { name: 'Visuals', exact: true }).isVisible());

  await tab('Legends');
  await toggle(mapper, 'Show legends').check();
  await toggle(mapper, 'Node sizes').check();
  await toggle(mapper, 'Show legends').uncheck();
  assert.equal(await toggle(mapper, 'Node sizes').isVisible(), false);
  await mapper.getByRole('button', { name: 'Open Legends as a separate panel' }).click();
  const detached = page.locator('.module[data-key="legends"]');
  assert.ok(await toggle(detached, 'Show legends').isVisible());
  assert.equal(await toggle(detached, 'Node sizes').isVisible(), false);
  await toggle(detached, 'Show legends').check();
  assert.ok(await toggle(detached, 'Node sizes').isChecked());
  await toggle(detached, 'Show legends').uncheck();
  await detached.getByRole('button', { name: 'Close Legends' }).click();
  assert.equal(await toggle(mapper, 'Node sizes').isVisible(), false);
  await toggle(mapper, 'Show legends').check();
  assert.ok(await toggle(mapper, 'Node sizes').isChecked());

  await tab('Density');
  assert.equal(await number(mapper, 'Bandwidth').inputValue(), '14');
  await tab('Labels');
  assert.ok(await visibility.getByRole('radio', { name: 'Selected only' }).isChecked());
  await mapper.getByText('Visibility budget', { exact: true }).click();
  assert.equal(await number(mapper, 'Maximum labels').inputValue(), '23');
  // Arrow keys move the single tab stop through the joined options.
  const selected = visibility.getByRole('radio', { name: 'Selected only' });
  await selected.focus();
  await selected.press('ArrowRight');
  const off = visibility.getByRole('radio', { name: 'Off' });
  assert.ok(await off.isChecked());
  assert.equal(await off.evaluate((node) => node === document.activeElement), true);
  await off.press('End');
  assert.ok(await selected.isChecked());

  const nav = page.getByRole('navigation', { name: 'Workspace tools' });
  await nav.getByRole('button', { name: 'Scene & effects', exact: true }).click();
  const dimension = page.getByRole('switch', { name: 'Dimension, 3D', exact: true });
  assert.equal(await dimension.count(), 1);
  await dimension.press('End');
  assert.ok(await dimension.isChecked());
  await dimension.press('Space');
  assert.equal(await dimension.isChecked(), false);
  await dimension.click();
  assert.ok(await dimension.isChecked());
  await page.waitForFunction(()=>!document.querySelector('.mode-switch').hasAttribute('aria-busy'));
  await nav.getByRole('button', { name: 'Scene & effects', exact: true }).click();
  await page.locator('.module[data-key=scene]').getByRole('tab', { name: 'Camera' }).click();
  await page.getByRole('spinbutton', { name: 'Distance', exact: true }).waitFor();
  await page.locator('.module[data-key=scene]').getByRole('tab', { name: 'Scene', exact: true }).click();
  assert.ok(await dimension.isChecked());
  await dimension.press('Home');
  assert.equal(await dimension.isChecked(), false);
  assert.deepEqual(errors, []);
  console.log(engine + ': toggling density, labels, attached and detached legends preserves settings.');
} finally {
  await browser.close();
}
