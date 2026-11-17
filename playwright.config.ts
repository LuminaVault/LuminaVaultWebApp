import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
	testDir: 'e2e',
	testMatch: '**/*.e2e.{ts,js}',
	// Measurements (e2e/brain-perf.e2e.ts) are slow and machine-dependent: they
	// run only when asked for with PERF=1, never by default or in CI.
	grepInvert: process.env.PERF ? undefined : /@perf/,

	// A cold `vite build` for this app takes ~280s on a developer laptop, and
	// `wrangler dev` still has to boot the worker afterwards. The 60s default
	// meant `npm run test:e2e` could never pass from a clean tree.
	//
	// `PW_NO_BUILD=1` skips the build for a caller that has already made one —
	// CI builds once for the deploy artifact and would otherwise pay for a
	// second identical build here.
	webServer: {
		command: process.env.PW_NO_BUILD ? 'npm run preview' : 'npm run build && npm run preview',
		port: PORT,
		timeout: 600_000,
		// Locally, reuse whatever is already serving 4173 so iterating on a spec
		// does not pay for a rebuild each time. CI always starts its own.
		reuseExistingServer: !process.env.CI,
		stdout: 'pipe',
		stderr: 'pipe'
	},

	use: {
		baseURL: BASE_URL,
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure',
		// SvelteKit auto-registers the service worker, so left at Playwright's
		// default ('allow') every page here would acquire a controlling worker
		// mid-test. Requests made *inside* a service worker are invisible to
		// page.route() — which is how e2e/fixtures/api-mock.ts intercepts
		// everything and asserts `unmatched` is empty at the end of every test.
		// This suite doesn't test the service worker; block it so a run here
		// succeeds or fails for reasons about the code under test, not about
		// whether a worker raced the mock. Do not remove this to "test the real
		// thing" — that belongs in a dedicated service-worker spec, not here.
		serviceWorkers: 'block'
	},

	fullyParallel: true,
	forbidOnly: Boolean(process.env.CI),
	// Retries hide flakes rather than fixing them; this suite is deterministic
	// because the API is mocked and the assertions are all web-first.
	retries: 0,
	workers: process.env.CI ? 2 : undefined,
	// The timings reporter writes nothing unless E2E_TIMINGS_OUT is set; CI
	// sets it so the next run can fill its shards by time (tools/ci).
	reporter: process.env.CI
		? [['github'], ['list'], ['./tools/ci/e2e-timings-reporter.ts']]
		: [['list'], ['./tools/ci/e2e-timings-reporter.ts']],

	expect: { timeout: 10_000 },

	projects: [
		{
			name: 'desktop',
			use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } },
			testIgnore: '**/settings-mobile.e2e.ts'
		},
		{
			// 375px is the width the settings layout switches to the sheet picker
			// at, and the width the orphaned sub-routes were unreachable from.
			name: 'mobile',
			use: {
				...devices['Desktop Chrome'],
				viewport: { width: 375, height: 812 },
				hasTouch: true,
				isMobile: true
			},
			testMatch: '**/settings-mobile.e2e.ts'
		}
	]
});
