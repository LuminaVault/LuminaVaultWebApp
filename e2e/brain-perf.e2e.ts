/**
 * /brain performance and idle-cost measurements (all tagged @perf).
 *
 * Run (one worker, so specs do not compete for the CPU):
 *
 *   PERF=1 PUBLIC_API_BASE_URL=http://localhost:8080 \
 *     npm run test:e2e -- e2e/brain-perf.e2e.ts --workers=1
 *
 * These are excluded from the default run and from CI by `grepInvert` in
 * playwright.config.ts unless PERF is set. Every spec prints one JSON object
 * as `[brain-perf] {...}` and attaches it to the report, so it can be pasted
 * into a pull request. Assertions are deliberately loose (p95 <= 34 ms, no
 * long task over 200 ms): the numbers are the point, not a flaky gate.
 *
 * Hardware mode: add PERF_GPU=1 to run the installed Google Chrome headed
 * with GPU rasterisation (Metal via ANGLE) instead of headless software
 * raster. The 3D spec records the WebGL renderer string so a run can prove it.
 *
 * The graph is 1,000 notes and memories, about 60 hubs and 2,500 edges from
 * `fixtures/brain-perf-graph.ts`.
 */

import { gzipSync } from 'node:zlib';
import type { Page, TestInfo } from '@playwright/test';
import type { ApiMock } from './fixtures/api-mock';
import { brainPerfGraph } from './fixtures/brain-perf-graph';
import { expect, gotoApp, test } from './fixtures/app';

const GRAPH_PATH = '/v1/brain/graph';
const P95_BUDGET_MS = 34;
const LONG_TASK_BUDGET_MS = 200;

test.describe.configure({ timeout: 180_000 });
const GPU = Boolean(process.env.PERF_GPU);
test.use({
	viewport: { width: 1440, height: 900 },
	...(GPU ? { channel: 'chrome' as const, headless: false } : {}),
	launchOptions: {
		args: [
			'--js-flags=--expose-gc',
			'--enable-precise-memory-info',
			...(GPU ? ['--enable-gpu-rasterization', '--ignore-gpu-blocklist', '--use-angle=metal'] : [])
		]
	}
});

/* ------------------------------------------------------------- helpers --- */

const graph = brainPerfGraph();

function host(page: Page) {
	return page.getByTestId('brain-canvas');
}

async function draws(page: Page): Promise<number> {
	return Number((await host(page).getAttribute('data-draws')) ?? 0);
}

async function switchView(page: Page, name: '2D' | '3D'): Promise<void> {
	await page.getByRole('group', { name: 'View' }).getByRole('button', { name }).click();
}

function canvasKind(page: Page): Promise<'2d' | 'webgl' | null> {
	return page.evaluate(() => {
		const canvases = document.querySelectorAll('[data-testid="brain-canvas"] canvas');
		if (canvases.length !== 1) return null;
		return (canvases[0] as HTMLCanvasElement).getContext('2d') ? '2d' : 'webgl';
	});
}

async function open(page: Page, api: Pick<ApiMock, 'override'>, path: string) {
	api.override(`GET ${GRAPH_PATH}`, () => graph);
	const t0 = Date.now();
	await gotoApp(page, path);
	await expect(host(page)).toBeVisible();
	await expect(page.getByTestId('brain-counts')).toContainText(`1000 notes`);
	return t0;
}

/** Waits until `data-draws` has not changed for `quietMs`; reports when it last changed. */
async function settle(page: Page, t0: number, quietMs = 1_000) {
	let last = await draws(page);
	let lastChange = Date.now();
	while (Date.now() - lastChange < quietMs) {
		await page.waitForTimeout(100);
		const now = await draws(page);
		if (now !== last) {
			last = now;
			lastChange = Date.now();
		}
	}
	return { settleMs: lastChange - t0, settleDraws: last };
}

const frame = (page: Page) =>
	page.evaluate(
		() =>
			new Promise<void>((r) => {
				requestAnimationFrame(() => r());
			})
	);

async function startCollector(page: Page) {
	await page.evaluate(() => {
		const w = window as unknown as { __perf: Record<string, unknown> };
		const state = {
			frames: [] as number[],
			long: [] as number[],
			stop: false,
			obs: null as unknown
		};
		const obs = new PerformanceObserver((list) => {
			for (const e of list.getEntries()) state.long.push(e.duration);
		});
		try {
			obs.observe({ type: 'longtask', buffered: false });
		} catch {
			/* not supported */
		}
		state.obs = obs;
		let prev = performance.now();
		const loop = (t: number) => {
			state.frames.push(t - prev);
			prev = t;
			if (!state.stop) requestAnimationFrame(loop);
		};
		requestAnimationFrame(loop);
		w.__perf = state;
	});
}

interface Stats {
	frames: number;
	medianMs: number;
	p95Ms: number;
	maxMs: number;
	over20: number;
	over33: number;
	longTasks: number;
	longTaskMaxMs: number;
}

async function stopCollector(page: Page): Promise<Stats> {
	const raw = await page.evaluate(() => {
		const s = (
			window as unknown as {
				__perf: { frames: number[]; long: number[]; stop: boolean; obs: PerformanceObserver };
			}
		).__perf;
		s.stop = true;
		s.obs.disconnect();
		return { frames: s.frames.slice(1), long: s.long };
	});
	const f = [...raw.frames].sort((a, b) => a - b);
	const q = (p: number) => f[Math.min(f.length - 1, Math.floor(p * f.length))] ?? 0;
	const r = (n: number) => Math.round(n * 100) / 100;
	return {
		frames: f.length,
		medianMs: r(q(0.5)),
		p95Ms: r(q(0.95)),
		maxMs: r(f[f.length - 1] ?? 0),
		over20: f.filter((x) => x > 20).length,
		over33: f.filter((x) => x > 33).length,
		longTasks: raw.long.length,
		longTaskMaxMs: r(Math.max(0, ...raw.long))
	};
}

/** Runs `gesture` with the frame and long-task collectors on, one input per animation frame. */
async function measure(
	page: Page,
	gesture: () => Promise<void>
): Promise<Stats & { drawsDuring: number }> {
	const before = await draws(page);
	await startCollector(page);
	await gesture();
	await frame(page);
	const stats = await stopCollector(page);
	return { ...stats, drawsDuring: (await draws(page)) - before };
}

async function hostBox(page: Page) {
	const box = await host(page).boundingBox();
	if (!box) throw new Error('no canvas host box');
	return box;
}

async function wheelSteps(page: Page, steps: number) {
	const box = await hostBox(page);
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	for (let i = 0; i < steps; i++) {
		await page.mouse.wheel(0, i < steps / 2 ? -120 : 120);
		await frame(page);
	}
}

async function dragSteps(page: Page, from: { x: number; y: number }, dx: number, steps: number) {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	for (let i = 1; i <= steps; i++) {
		await page.mouse.move(from.x + (dx * i) / steps, from.y);
		await frame(page);
	}
	await page.mouse.up();
}

async function snapshot(page: Page) {
	return page.evaluate(async () => {
		const w = window as unknown as { gc?: () => void };
		w.gc?.();
		await new Promise((r) => {
			setTimeout(r, 150);
		});
		w.gc?.();
		const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
		return {
			heapMB: mem ? Math.round((mem.usedJSHeapSize / 1048576) * 100) / 100 : null,
			domNodes: document.getElementsByTagName('*').length,
			canvases: document.querySelectorAll('canvas').length
		};
	});
}

async function glRenderer(page: Page): Promise<string> {
	return page.evaluate(() => {
		const gl = document.createElement('canvas').getContext('webgl');
		const ext = gl?.getExtension('WEBGL_debug_renderer_info');
		return gl && ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown';
	});
}

async function report(testInfo: TestInfo, name: string, data: Record<string, unknown>) {
	const body = JSON.stringify({ test: name, ...data });
	// oxlint-disable-next-line no-console -- the measurements are read from the CI log
	console.log('[brain-perf]', body);
	await testInfo.attach(`brain-perf-${name}`, { body, contentType: 'application/json' });
}

function assertLoose(label: string, s: Stats) {
	expect(s.p95Ms, `${label} p95 frame time`).toBeLessThanOrEqual(P95_BUDGET_MS);
	expect(s.longTaskMaxMs, `${label} longest long task`).toBeLessThanOrEqual(LONG_TASK_BUDGET_MS);
}

function graphRequests(page: Page) {
	const seen: string[] = [];
	page.on('request', (r) => {
		if (new URL(r.url()).pathname === GRAPH_PATH) seen.push(r.url());
	});
	return seen;
}

async function openList(page: Page) {
	await page.getByRole('button', { name: 'List', exact: true }).click();
}

async function selectFirstRow(page: Page) {
	await openList(page);
	const list = page.getByRole('region', { name: 'Notes and memories' });
	await list.getByRole('button').nth(1).click();
	await expect(
		page
			.getByRole('region', { name: 'Selection' })
			.getByRole('list', { name: 'Selected' })
			.getByRole('listitem')
	).toHaveCount(1);
	// Close the list so it does not sit over the canvas.
	await page.getByRole('button', { name: 'Close list' }).click();
}

/* ------------------------------------------------------------------ 2D --- */

for (const dpr of [1, 2]) {
	test.describe(`2D at DPR ${dpr}`, () => {
		test.use({ deviceScaleFactor: dpr });

		test(`@perf 2D pan, zoom and idle at DPR ${dpr}`, async ({ page, api }, testInfo) => {
			const t0 = await open(page, api, '/brain');
			expect(await canvasKind(page)).toBe('2d');
			const settled = await settle(page, t0);
			const afterSettle = await snapshot(page);

			const zoom = await measure(page, () => wheelSteps(page, 60));
			await settle(page, Date.now(), 500);
			const box = await hostBox(page);
			const from = { x: box.x + 90, y: box.y + box.height - 80 };
			const pan = await measure(page, () => dragSteps(page, from, 600, 60));
			const afterGestures = await snapshot(page);

			await settle(page, Date.now(), 1_000);
			await page.waitForTimeout(3_000);
			const idleA = await draws(page);
			await page.waitForTimeout(2_000);
			const idleB = await draws(page);

			await report(testInfo, `2d-dpr${dpr}`, {
				dpr,
				...settled,
				zoom,
				pan,
				afterSettle,
				afterGestures,
				idle: { before: idleA, after: idleB }
			});
			assertLoose('zoom', zoom);
			assertLoose('pan', pan);
			expect(idleB).toBe(idleA);
		});
	});
}

/* ------------------------------------------------ DPR cap mitigation ---- */

/**
 * What an "interaction renders at lower resolution" change would buy: on a
 * DPR 2 screen, make the renderer see devicePixelRatio 1 (it re-reads it on
 * resize) and drive the same zoom gesture. Nothing in src/ changes.
 */
test.describe('2D DPR 2 with the ratio capped to 1', () => {
	test.use({ deviceScaleFactor: 2 });

	test('@perf 2D zoom and pan at DPR 2 rendered at DPR 1', async ({ page, api }, testInfo) => {
		await page.addInitScript(() => {
			const real = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
			Object.defineProperty(window, 'devicePixelRatio', {
				configurable: true,
				get() {
					const cap = (window as unknown as { __dprCap?: number }).__dprCap;
					return cap ?? (real?.get ? Number(real.get.call(window)) : 1);
				}
			});
		});
		const t0 = await open(page, api, '/brain');
		await settle(page, t0);
		await page.evaluate(() => ((window as unknown as { __dprCap: number }).__dprCap = 1));
		await page.setViewportSize({ width: 1441, height: 900 });
		await settle(page, Date.now(), 1_000);
		const canvasPx = await page.evaluate(() => {
			const c = document.querySelector('[data-testid="brain-canvas"] canvas') as HTMLCanvasElement;
			return { width: c.width, height: c.height, cssWidth: c.clientWidth };
		});
		const zoom = await measure(page, () => wheelSteps(page, 60));
		await settle(page, Date.now(), 500);
		const box = await hostBox(page);
		const pan = await measure(page, () =>
			dragSteps(page, { x: box.x + 90, y: box.y + box.height - 80 }, 600, 60)
		);
		await report(testInfo, '2d-dpr2-capped-to-1', { canvasPx, zoom, pan });
	});
});

/* ------------------------------------------------------- CPU profile ---- */

/** Top self-time functions of the 2D zoom and pan at DPR 2 (the run that has missed budget). */
test.describe('2D CPU profile', () => {
	test.use({ deviceScaleFactor: 2 });

	test('@perf 2D zoom and pan CPU profile at DPR 2', async ({ page, api }, testInfo) => {
		const t0 = await open(page, api, '/brain');
		await settle(page, t0);
		const cdp = await page.context().newCDPSession(page);
		await cdp.send('Profiler.enable');
		await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
		await cdp.send('Profiler.start');
		await wheelSteps(page, 60);
		const box = await hostBox(page);
		await dragSteps(page, { x: box.x + 90, y: box.y + box.height - 80 }, 600, 60);
		const { profile } = await cdp.send('Profiler.stop');
		const byId = new Map(profile.nodes.map((n) => [n.id, n]));
		const self = new Map<string, number>();
		profile.samples?.forEach((id, i) => {
			const n = byId.get(id);
			if (!n) return;
			const cf = n.callFrame;
			const key = `${cf.functionName || '(anonymous)'} ${cf.url.split('/').pop()}:${cf.lineNumber + 1}`;
			self.set(key, (self.get(key) ?? 0) + (profile.timeDeltas?.[i] ?? 0));
		});
		const total = [...self.values()].reduce((a, b) => a + b, 0);
		const top5 = [...self.entries()]
			.sort((a, b) => b[1] - a[1])
			.slice(0, 5)
			.map(([fn, us]) => ({
				fn,
				ms: Math.round(us / 100) / 10,
				pct: Math.round((us / total) * 1000) / 10
			}));
		await report(testInfo, 'cpu-profile-2d-dpr2', { totalMs: Math.round(total / 1000), top5 });
	});
});

/* ------------------------------------------------------------------ 3D --- */

test('@perf 3D orbit, zoom, idle and auto-rotate', async ({ page, api }, testInfo) => {
	const t0 = await open(page, api, '/brain?view=3d');
	await expect.poll(() => canvasKind(page)).toBe('webgl');
	const renderer = await glRenderer(page);
	const loadMs = Date.now() - t0;
	await page.waitForTimeout(1_500);
	const afterSettle = await snapshot(page);

	// Auto-rotate is on while nothing is selected, after its idle delay.
	await page.waitForTimeout(5_000);
	const rotA = await draws(page);
	await page.waitForTimeout(5_000);
	const autoRotateDraws5s = (await draws(page)) - rotA;

	const box = await hostBox(page);
	const from = { x: box.x + box.width / 2 - 300, y: box.y + box.height / 2 };
	const orbit = await measure(page, () => dragSteps(page, from, 600, 60));
	const zoom = await measure(page, () => wheelSteps(page, 30));
	const afterGestures = await snapshot(page);

	await selectFirstRow(page);
	await page.waitForTimeout(3_000);
	const idleA = await draws(page);
	await page.waitForTimeout(2_000);
	const idleB = await draws(page);

	await report(testInfo, '3d', {
		webglRenderer: renderer,
		softwareWebGL: /swiftshader|llvmpipe|software/i.test(renderer),
		loadMs,
		orbit,
		zoom,
		afterSettle,
		afterGestures,
		autoRotateDraws5s,
		idleSelected: { before: idleA, after: idleB }
	});
	assertLoose('orbit', orbit);
	assertLoose('zoom', zoom);
	expect(idleB).toBe(idleA);
});

/* ------------------------------------------------------- switch memory --- */

test('@perf 2D to 3D round trips do not leak', async ({ page, api }, testInfo) => {
	await open(page, api, '/brain');
	await settle(page, Date.now(), 1_000);
	const baseline = await snapshot(page);
	const rounds: Awaited<ReturnType<typeof snapshot>>[] = [];
	for (let i = 0; i < 5; i++) {
		await switchView(page, '3D');
		await expect.poll(() => canvasKind(page)).toBe('webgl');
		await page.waitForTimeout(1_000);
		await switchView(page, '2D');
		await expect.poll(() => canvasKind(page)).toBe('2d');
		await settle(page, Date.now(), 1_000);
		rounds.push(await snapshot(page));
	}
	const hostCanvases = await page.locator('[data-testid="brain-canvas"] canvas').count();
	const gcAvailable = await page.evaluate(
		() => typeof (window as unknown as { gc?: unknown }).gc === 'function'
	);
	await report(testInfo, 'switch-memory', { gcAvailable, baseline, rounds, hostCanvases });
	expect(hostCanvases).toBe(1);
	const first = rounds[0].heapMB;
	const last = rounds[4].heapMB;
	if (first !== null && last !== null) expect(last).toBeLessThanOrEqual(first * 1.5);
});

/* --------------------------------------------------------- filter cost --- */

/** Clicks `handle` inside the page and times the click to the last change of `data-draws`. */
async function timedToggle(page: Page, label: string) {
	const sw = await page.getByRole('switch', { name: label }).elementHandle();
	if (!sw) throw new Error(`no ${label} switch`);
	return page.evaluate(
		async ([el]) => {
			const hostEl = document.querySelector('[data-testid="brain-canvas"]') as HTMLElement;
			const read = () => Number(hostEl.dataset.draws ?? 0);
			const start = read();
			const t0 = performance.now();
			(el as HTMLElement).click();
			let last = start;
			let lastChange = t0;
			while (performance.now() - lastChange < 400) {
				await new Promise((r) => {
					requestAnimationFrame(() => r(0));
				});
				const now = read();
				if (now !== last) {
					last = now;
					lastChange = performance.now();
				}
			}
			return { toStableMs: Math.round((lastChange - t0) * 10) / 10, draws: last - start };
		},
		[sw]
	);
}

for (const view of ['2d', '3d'] as const) {
	test(`@perf filter toggle cost in ${view.toUpperCase()}`, async ({ page, api }, testInfo) => {
		const seen = graphRequests(page);
		const t0 = await open(page, api, view === '3d' ? '/brain?view=3d' : '/brain');
		if (view === '3d') {
			await expect.poll(() => canvasKind(page)).toBe('webgl');
			// A selection stops auto-rotate, so the draw count can settle.
			await selectFirstRow(page);
			await page.waitForTimeout(1_000);
		} else {
			await settle(page, t0, 1_000);
		}
		await page.getByRole('button', { name: /^Filters/ }).click();
		await expect(page.getByRole('dialog', { name: 'Filters' })).toBeVisible();
		await page.waitForTimeout(500);
		const requestsBefore = seen.length;
		const off = await timedToggle(page, 'Tags');
		const on = await timedToggle(page, 'Tags');
		await page.waitForTimeout(1_200);
		await report(testInfo, `filter-${view}`, {
			off,
			on,
			graphRequestsAfterLoad: seen.length - requestsBefore
		});
		expect(seen.length).toBe(requestsBefore);
	});
}

/* -------------------------------------------------------------- bundle --- */

test('@perf JS downloaded for /brain in 2D and extra for 3D', async ({ page, api }, testInfo) => {
	const pending: Promise<{ url: string; gzip: number; raw: number }>[] = [];
	page.on('response', (res) => {
		const url = new URL(res.url());
		if (!url.pathname.endsWith('.js')) return;
		pending.push(
			res.body().then(
				(b) => ({ url: url.pathname, raw: b.length, gzip: gzipSync(b, { level: 9 }).length }),
				() => ({ url: url.pathname, raw: 0, gzip: 0 })
			)
		);
	});
	await open(page, api, '/brain?view=2d');
	await page.waitForTimeout(1_500);
	const twoD = await Promise.all(pending);
	const seen = new Set(twoD.map((c) => c.url));
	await switchView(page, '3D');
	await expect.poll(() => canvasKind(page)).toBe('webgl');
	await page.waitForTimeout(1_000);
	const extra = (await Promise.all(pending)).filter((c) => !seen.has(c.url));
	const sum = (xs: { gzip: number }[]) => xs.reduce((n, c) => n + c.gzip, 0);
	const top = (xs: { url: string; gzip: number; raw: number }[]) =>
		[...xs].sort((a, b) => b.gzip - a.gzip).slice(0, 3);
	await report(testInfo, 'bundle', {
		twoD: { files: twoD.length, gzipKB: Math.round(sum(twoD) / 10.24) / 100, top3: top(twoD) },
		extraFor3D: {
			files: extra.length,
			gzipKB: Math.round(sum(extra) / 10.24) / 100,
			top3: top(extra)
		}
	});
	expect(extra.length).toBeGreaterThan(0);
});
