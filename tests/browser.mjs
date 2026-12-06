import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';

const url = process.env.ZEST_URL || 'http://127.0.0.1:4173/';
const channel = process.env.ZEST_BROWSER || 'chrome';
const browser = await chromium.launch({channel});
const dimensions = [[1920, 1080], [1440, 900], [1366, 768], [390, 844], [360, 800]];
const first = 'Prelude No. 1 in C major, BWV 846';
const second = 'Fugue No. 11 in F major, BWV 856';
await mkdir('screenshots', {recursive: true});

try {
  for (const [width, height] of dimensions) {
    const page = await browser.newPage({viewport: {width, height}, isMobile: width < 800, hasTouch: width < 800});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url, {waitUntil: 'domcontentloaded'});
    await page.getByRole('heading', {name: 'Open recordings'}).waitFor();
    const nav = page.getByRole('navigation', {name: width < 800 ? 'Mobile navigation' : 'Main navigation'});
    await nav.getByRole('link', {name: 'Search', exact: true}).click();
    await page.getByRole('searchbox').fill('Bach');
    await page.getByRole('button', {name: first, exact: true}).waitFor({timeout: 30000});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'No horizontal overflow');
    if (width === 1440 || width === 390) {
      await nav.getByRole('link', {name: 'Home', exact: true}).click();
      await page.getByRole('heading', {name: 'Open recordings'}).waitFor();
      await page.screenshot({path: `screenshots/zest-${width < 800 ? 'mobile' : 'desktop'}.png`});
    }
    if (width === 1440 || width === 390) {
      await page.getByRole('button', {name: first, exact: true}).click();
      await page.waitForFunction(() => document.querySelector('audio').currentTime > 0.4, {}, {timeout: 25000});
      const duration = await page.locator('audio').evaluate(media => media.duration);
      assert.ok(duration > 160, 'The complete recording is playable');
      await nav.getByRole('link', {name: 'Library', exact: true}).click();
      assert.equal(await page.locator('audio').evaluate(media => media.paused), false, 'Playback survives page navigation');
      await page.getByRole('link', {name: 'Open Now Playing'}).click();
      const now = page.locator('.now-page');
      await now.getByRole('slider', {name: 'Seek'}).fill('12');
      await page.waitForFunction(() => document.querySelector('audio').currentTime >= 11);
      await now.getByRole('slider', {name: 'Volume'}).fill('0.4');
      assert.equal(await page.locator('audio').evaluate(media => media.volume), 0.4);
      await now.getByRole('button', {name: 'Repeat: off'}).click();
      await now.getByRole('button', {name: 'Repeat: queue'}).click();
      await now.getByRole('button', {name: 'Repeat: track'}).click();
      await now.getByRole('button', {name: 'Next track'}).click();
      await page.getByRole('heading', {name: second}).waitFor();
      await page.waitForFunction(() => document.querySelector('audio').currentTime > 0.4, {}, {timeout: 25000});
      await now.getByRole('button', {name: 'Shuffle'}).click();
      assert.equal(await now.getByRole('button', {name: 'Shuffle'}).getAttribute('aria-pressed'), 'true');
      await now.getByRole('link', {name: 'Queue', exact: true}).click();
      await page.getByRole('button', {name: 'Move down', exact: true}).first().click();
      await page.getByRole('button', {name: 'Remove from queue'}).first().click();
      assert.equal(await page.locator('.queue-list li').count(), 2);
      await nav.getByRole('link', {name: 'Home', exact: true}).click();
      await page.getByRole('button', {name: `Add ${first} to playlist`, exact: true}).click();
      await page.getByLabel('New playlist name').fill('Playback test');
      await page.getByRole('dialog').getByRole('button', {name: 'Create playlist', exact: true}).click();
      await page.getByRole('heading', {name: 'Playback test'}).waitFor();
      await page.reload({waitUntil: 'domcontentloaded'});
      await page.getByRole('button', {name: first, exact: true}).waitFor();
      console.log(`${channel} ${width}×${height}: two full streams, seek, volume, repeat modes, shuffle, queue, navigation and playlist persistence passed`);
      await page.getByRole('button', {name: first, exact: true}).click();
      await page.getByRole('link', {name: 'Open Now Playing'}).click();
      await now.getByRole('button', {name: 'Save for offline'}).click();
      await now.getByRole('button', {name: 'Remove offline copy'}).waitFor({timeout: 35000});
      await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
      await page.context().setOffline(true);
      await page.reload({waitUntil: 'domcontentloaded'});
      await nav.getByRole('link', {name: 'Library', exact: true}).click();
      await page.getByRole('button', {name: first, exact: true}).click();
      await page.waitForFunction(() => {
        const audio = document.querySelector('audio');
        return !audio.paused && audio.currentTime > 0.4 && audio.currentSrc.includes('/offline-audio/');
      }, {}, {timeout: 18000});
      await page.context().setOffline(false);
      console.log(`${channel} ${width}×${height}: offline shell and cached full recording passed`);
    }
    assert.deepEqual(errors, [], 'No uncaught page errors');
    console.log(`${channel} ${width}×${height}: responsive layout, routing and live catalog search passed`);
    await page.close();
  }
} finally {
  await browser.close();
}
