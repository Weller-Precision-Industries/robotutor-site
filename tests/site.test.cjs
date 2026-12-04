const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const path = require('node:path');
const { chromium } = require('playwright');

const site = 'http://robotutor.test/';
const endpoint = 'https://interest.robotutor.ai/interest';
const docs = path.resolve(__dirname, '../docs');
let browser;

before(async () => {
	browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
});
after(async () => browser?.close());

async function openSite(t, options = {}, visit = '/') {
	const context = await browser.newContext({ reducedMotion: 'reduce', ...options });
	t.after(() => context.close());
	const page = await context.newPage();
	// Only fixture files and explicitly intercepted responses are available to the page.
	await page.route('**/*', async (route) => {
		const url = new URL(route.request().url());
		if (url.origin !== new URL(site).origin) return route.abort();
		const file = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
		await route.fulfill({ path: path.join(docs, file) });
	});
	await page.goto(new URL(visit, site).href);
	return page;
}

test('keyboard visitor can recover from failure and return from the film to confirmation', async (t) => {
	const page = await openSite(t);
	const email = page.getByRole('textbox', { name: 'Email' });
	const button = page.getByRole('button', { name: 'Email me when lessons return' });
	const posts = [];
	await page.route(endpoint, async (route) => {
		posts.push(route.request().postDataJSON());
		const success = posts.length === 2;
		await route.fulfill({ status: success ? 200 : 503, json: { ok: success } });
	});

	await page.keyboard.press('Tab');
	await page.keyboard.press('Enter');
	assert.equal(await page.locator(':focus').getAttribute('id'), 'email');
	await page.keyboard.press('Tab');
	await page.keyboard.press('Enter');
	assert.equal(await page.locator(':focus').getAttribute('id'), 'email');
	assert.ok(await page.getByText('Enter an email address, for example name@example.com.').isVisible());
	assert.equal(posts.length, 0);

	await email.fill('fictional@example.invalid');
	assert.equal(await email.getAttribute('aria-invalid'), null);
	await button.focus();
	await page.keyboard.press('Enter');
	const retry = page.getByRole('button', { name: 'Try again' });
	await retry.waitFor();
	assert.equal(await page.locator(':focus').textContent(), 'Try again');
	assert.equal(await email.inputValue(), 'fictional@example.invalid');
	assert.match(await page.getByRole('status').textContent(), /couldn’t confirm/);
	await page.keyboard.press('Enter');
	await page.locator('#thanks').waitFor();
	assert.equal(await page.locator(':focus').getAttribute('id'), 'thanks');
	assert.equal(await page.locator('a[href="#interest"]').count(), 0);
	assert.deepEqual(posts, Array(2).fill({ email: 'fictional@example.invalid', website: '' }));

	await page.getByRole('link', { name: 'Watch the one-minute film' }).click();
	const video = page.locator('video');
	assert.ok(await video.evaluate((v) => v.paused && v.controls && !v.autoplay));
	const description = page.getByText('Read the film description', { exact: true });
	await description.focus();
	await page.keyboard.press('Space');
	assert.ok(await page.getByText(/Chalk touches a board/).isVisible());
	await page.keyboard.press('Tab');
	await page.keyboard.press('Enter');
	assert.ok(await page.getByRole('definition').first().isVisible());

	await video.dispatchEvent('ended');
	await page.locator('#film-cta').click();
	assert.equal(await page.locator(':focus').getAttribute('id'), 'thanks');
	await video.dispatchEvent('play');
	assert.ok(await page.locator('#film-cta').isHidden());
	await page.locator('.film-return a').click();
	assert.equal(await page.locator(':focus').getAttribute('id'), 'thanks');
});

test('a stalled request unlocks one retry and preserves the email', async (t) => {
	const page = await openSite(t);
	await page.clock.install();
	let posts = 0;
	// Hold the response so that only the site's own abort deadline can end the wait.
	await page.route(endpoint, () => { posts++; });
	await page.getByLabel('Email', { exact: true }).fill('fictional@example.invalid');
	await page.locator('button').click();
	await page.waitForFunction(() => document.querySelector('button').disabled);
	await page.locator('form').evaluate((form) => form.requestSubmit());
	await page.clock.fastForward(12100);
	await page.getByRole('button', { name: 'Try again' }).waitFor();
	assert.equal(posts, 1);
	assert.equal(await page.locator('#email').inputValue(), 'fictional@example.invalid');
	assert.equal(await page.locator('#email').getAttribute('readonly'), null);
});

test('the ordinary form-post redirect also shows confirmation with scripting disabled', async (t) => {
	const page = await openSite(t, { javaScriptEnabled: false });
	assert.ok(await page.getByRole('form').isVisible());
	await page.goto(site + '?thanks=1#thanks');
	assert.ok(await page.getByRole('heading', { name: 'Thank you. You are on the list.' }).isVisible());
	assert.equal(await page.getByRole('form').count(), 0);
	assert.equal(await page.getByRole('link', { name: 'Get a return notice' }).count(), 0);
});

test('the reading column stays clear of the portrait throughout the supported widths', async (t) => {
	const page = await openSite(t);
	for (const width of [320, 390, 560, 704, 705, 768, 861, 1024, 1100, 1152, 1153, 1440]) {
		await page.setViewportSize({ width, height: 844 });
		const layout = await page.evaluate(() => {
			const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
			const art = rect('.hero-art');
			const copy = rect('.hero-copy');
			return {
				overflow: document.documentElement.scrollWidth > innerWidth,
				separate: art.right <= copy.left || art.bottom <= copy.top,
				eligibilityFirst: rect('#eligibility').bottom <= rect('#email').top,
				submitBottom: rect('button').bottom,
				motion: getComputedStyle(document.documentElement).scrollBehavior,
			};
		});
		assert.ok(!layout.overflow && layout.separate && layout.eligibilityFirst, String(width));
		assert.equal(layout.motion, 'auto');
		if (width === 390) assert.ok(layout.submitBottom <= 844);
	}
});
