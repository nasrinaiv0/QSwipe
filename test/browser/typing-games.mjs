// Typing games acceptance: Classic (solo and same-device multiplayer), Ghost Race, Typing Fighter and Typing Racer all
// run on the one shared typing engine. A fake clock skips the timed parts so the suite stays fast and deterministic.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(`${process.env.QSWIPE_BROWSER_PACKAGE}/node_modules/playwright`);
const origin = 'http://127.0.0.1:4173';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], { stdio: 'inherit' });
let browser;

const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('qswipe-v3') || 'null'));

try {
  for (let i = 0; i < 100; i++) {
    if (await fetch(origin).then(r => r.ok, () => false)) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({ executablePath: process.env.QSWIPE_CHROME, args: ['--no-sandbox'] });
  await mkdir('typing-games-previews', { recursive: true });
  for (const [name, width, height, colorScheme] of [['desktop', 1280, 900, 'light'], ['mobile', 320, 780, 'dark']]) {
    const ctx = await browser.newContext({ viewport: { width, height }, colorScheme, reducedMotion: 'reduce' });
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.install();
    await page.goto(origin);
    await page.locator('#si-name').fill('Alex Rivera');
    await page.locator('#si-pass').fill('fictional-pass');
    await page.locator('#si-pass2').fill('fictional-pass');
    await page.locator('form[data-submit=signin-submit] button[type=submit]').click();
    await page.locator('#ws-name').fill('Orion Team');
    await page.locator('#owner-name').fill('Alex Rivera');
    await page.locator('#owner-level').selectOption('3');
    await page.locator('#create-form button[type=submit]').click();
    await page.locator('.engage-summary').waitFor();
    await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('qswipe-v3')); d.settings.sound = false; localStorage.setItem('qswipe-v3', JSON.stringify(d)); });

    const fits = async where => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${name} ${where}: no horizontal overflow`);
    const shot = what => page.screenshot({ path: `typing-games-previews/${name}-${what}.png`, animations: 'disabled' });
    const current = () => page.locator('.tw.cur').first().textContent();
    // Waits out the 3-2-1-Go countdown, then types `n` words exactly as shown.
    const live = async () => { await page.clock.runFor(1500); await page.locator('.tr-text.live').waitFor(); };
    const typeWords = async n => { for (let i = 0; i < n; i++) await page.keyboard.type(`${await current()} `); };
    const num = async sel => Number((await page.locator(sel).textContent()).replace(/[^\d.-]/g, ''));

    /* Classic: durations, difficulty, punctuation, live stats with errors, personal best and history. */
    await page.goto(`${origin}/#/play/type`);
    const durations = await page.locator('[data-action=tr-time]').allTextContents();
    assert.deepEqual(durations, ['1 min', '3 min', '5 min', '10 min']);
    await page.locator('[data-action=tr-diff][data-v=hard]').click();
    await page.locator('[data-action=tr-punct]').click();
    assert.equal(await page.locator('[data-action=tr-punct]').getAttribute('aria-pressed'), 'true');
    await fits('classic setup');
    await page.locator('[data-action=tr-start]').click();
    await live();
    assert.equal(await page.locator('#tr-input').evaluate(input => input === document.activeElement), true, 'input is focused');
    const first = await current();
    await page.keyboard.type(first[0] === 'q' ? 'z' : 'q');
    await page.keyboard.press('Backspace');
    await page.keyboard.type(`${first} `);
    await typeWords(7);
    await page.clock.runFor(1200);
    assert.ok(await num('#tr-wpm') > 0, 'live wpm updates');
    assert.equal(await num('#tr-err'), 1, 'the wrong keystroke counts as one error');
    assert.ok(await num('#tr-acc') < 100, 'accuracy reflects the error');
    assert.ok(Number(await page.locator('#tr-combo').textContent()) >= 7, 'clean words build a combo');
    await fits('classic run');
    await shot('classic-run');
    await page.clock.runFor(61000);
    await page.locator('.tr-results .tr-big').waitFor();
    await page.locator('.tr-results').getByText('New personal best').waitFor();
    let data = await stored(page);
    assert.equal(data.typingHistory.length, 1);
    assert.equal(data.typingHistory[0].mode, 'classic');
    assert.equal(data.typingHistory[0].secs, 60);
    assert.ok(data.typingHistory[0].errors >= 1);
    assert.ok(data.typing['60'].wpm > 0, 'personal best stored');
    assert.equal(await page.locator('.tr-results .tr-history').count(), 1, 'history list on results');
    await shot('classic-results');

    /* Classic multiplayer on one device: pass-and-play turns and a ranked table. */
    await page.locator('[data-action=tr-setup]').first().click();
    await page.locator('[data-action=tr-mode][data-v=multi]').click();
    while (await page.locator('[data-action=tr-remove]').count() > 0 && await page.locator('.tr-player').count() > 2) await page.locator('[data-action=tr-remove]').last().click();
    if (await page.locator('.tr-player').count() < 2) { await page.locator('#tr-name').fill('Jamie'); await page.locator('form[data-submit=tr-add] button').click(); }
    const players = await page.locator('.tr-player strong').allTextContents();
    assert.equal(players.length, 2);
    await page.locator('[data-action=tr-start]').click();
    for (const player of players) {
      await page.getByRole('heading', { name: `Pass to ${player}` }).waitFor();
      await page.locator('[data-action=tr-go]').click();
      await live();
      await typeWords(player === players[0] ? 4 : 2);
      await page.clock.runFor(61000);
    }
    await page.locator('.tr-table .tr-trow').first().waitFor();
    assert.equal(await page.locator('.tr-table .tr-trow').count(), 2);
    assert.equal((await page.locator('.tr-table .tr-trow').first().textContent()).includes(players[0]), true, 'faster typist ranks first');
    await fits('classic multiplayer results');

    /* Ghost Race: personal-best ghost plus a pacer, a one-time dash, and a comparison on results. */
    await page.goto(`${origin}/#/play/ghost`);
    assert.equal(await page.locator('[data-action=tr-ghost]').isDisabled(), false, 'best from Classic enables the ghost');
    await page.locator('[data-action=tr-pacer][data-v="40"]').click();
    await page.locator('[data-action=tr-start]').click();
    await live();
    assert.equal(await page.locator('.tr-lane').count(), 3, 'you, your best and the 40 wpm pacer');
    await typeWords(3);
    const skipped = await current();
    await page.keyboard.press('Enter');
    assert.notEqual(await current(), skipped, 'Enter dashes past one word');
    assert.equal(await page.locator('#tr-dash').isDisabled(), true, 'dash is one-time');
    await typeWords(3);
    await fits('ghost run');
    await shot('ghost-run');
    await page.clock.runFor(61000);
    await page.locator('.tr-results .tr-big').waitFor();
    data = await stored(page);
    assert.equal(data.typingHistory.filter(r => r.mode === 'ghost').length, 1);

    /* Typing Fighter: CPU opponent, combos, special charge, KO/rounds and recorded result. */
    await page.goto(`${origin}/#/play/fighter`);
    assert.equal(await page.locator('.tf-roster [role=radio]').count(), 8);
    await page.locator('[data-action=tf-style]').nth(2).click();
    await page.locator('[data-action=tf-foes][data-v="1"]').click();
    await page.locator('[data-action=tf-foes][data-v="1"]').click();
    assert.equal(await page.locator('.tf-setup .stepper b').textContent(), '4');
    await page.locator('[data-action=tf-mode][data-v=teams]').click();
    await page.locator('.tf-more summary').click();
    await page.locator('[data-action=tf-rounds][data-v="1"]').click();
    await page.locator('[data-action=tf-secs][data-v="30"]').click();
    await fits('fighter setup');
    await page.locator('[data-action=tf-start]').click();
    await live();
    assert.equal(await page.locator('.tf-fighter').count(), 4, 'two teams of two');
    const foeHp = () => page.locator('.tf-side.right .tf-hp').evaluateAll(els => els.reduce((n, e) => n + Number(e.getAttribute('aria-valuenow')), 0));
    const before = await foeHp();
    await typeWords(5);
    assert.ok(await foeHp() < before, 'correct words strike the other team');
    assert.ok(Number(await page.locator('#tf-combo').textContent()) >= 5, 'combo chains');
    assert.equal(await page.locator('#tf-special').isDisabled(), false, 'five clean words charge the special');
    const charged = await foeHp();
    await page.keyboard.press('Enter');
    assert.ok(await foeHp() < charged, 'special hits');
    assert.equal(await page.locator('.tf-charge').getAttribute('aria-valuenow'), '0');
    await fits('fighter run');
    await shot('fighter-run');
    await page.clock.runFor(35000);
    await page.locator('.tf-results h2').waitFor();
    assert.match(await page.locator('.tf-results h2').textContent(), /Victory|Defeat|Draw/);
    assert.equal(await page.locator('.tf-results .tr-trow').count(), 4);
    await shot('fighter-results');
    data = await stored(page);
    assert.equal(data.typingHistory.filter(r => r.mode === 'fighter').length, 1);

    /* Typing Racer: garage, nitro from clean words, one dash, finish line and placings. */
    await page.goto(`${origin}/#/play/racer`);
    await page.locator('[data-action=rc-model][data-v=formula]').click();
    await page.locator('[data-action=rc-color][data-v="3"]').click();
    for (let i = 0; i < 3; i++) await page.locator('[data-action=rc-foes][data-v="-1"]').click();
    assert.equal(await page.locator('.rc-setup .stepper b').textContent(), '3');
    await page.locator('.tf-more summary').click();
    await page.locator('[data-action=rc-len][data-v="20"]').click();
    await page.locator('[data-action=rc-track][data-v=night]').click();
    await fits('racer setup');
    await page.locator('[data-action=rc-start]').click();
    await live();
    assert.equal(await page.locator('.rc-lane').count(), 3);
    const carX = () => page.locator('#rc-car-0').evaluate(e => new DOMMatrix(getComputedStyle(e).transform).m41);
    const startX = await carX();
    await typeWords(4);
    await page.clock.runFor(400);
    assert.ok(await carX() > startX, 'typing drives the car');
    assert.equal(await page.locator('#rc-nitro-btn').isDisabled(), false, 'four clean words fill nitro');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#rc-nitro-btn').isDisabled(), true, 'nitro fired');
    await page.keyboard.press('Shift+Enter');
    assert.equal(await page.locator('#rc-dash-btn').isDisabled(), true, 'dash is one-time');
    await fits('racer run');
    await shot('racer-run');
    // Keep typing until the car crosses the line (the input blurs), then let the podium settle.
    for (let i = 0; i < 60 && await page.locator('#tr-input').evaluate(input => input === document.activeElement).catch(() => false); i++) {
      await typeWords(1);
      await page.clock.runFor(200);
    }
    // Typists keep going for a beat after the line: those keys must not trigger the app's g-chord or q shortcuts.
    await page.keyboard.type('go qg');
    await page.clock.runFor(4000);
    assert.equal(await page.evaluate(() => location.hash), '#/play/racer', 'stray keys after the finish stay on the race');
    assert.equal(await page.locator('dialog[open]').count(), 0);
    await page.locator('.rc-results h2').waitFor();
    assert.match(await page.locator('.rc-results h2').textContent(), /You win!|You finished/);
    assert.equal(await page.locator('.rc-results .tr-trow').count(), 3);
    await fits('racer results');
    await shot('racer-results');
    data = await stored(page);
    assert.equal(data.typingHistory.filter(r => r.mode === 'racer').length, 1);

    assert.deepEqual(errors, []);
    await ctx.close();
    console.log('Typing games browser passed:', name);
  }
} finally {
  await browser?.close();
  server.kill();
}
