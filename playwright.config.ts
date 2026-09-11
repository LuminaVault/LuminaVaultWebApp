import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
	testDir: 'e2e',
	testMatch: '**/*.e2e.{ts,js}',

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
		screenshot: 'only-on-failure'
	},

	fullyParallel: true,
	forbidOnly: Boolean(process.env.CI),
	// Retries hide flakes rather than fixing them; this suite is deterministic
	// because the API is mocked and the assertions are all web-first.
	retries: 0,
	workers: process.env.CI ? 2 : undefined,
	reporter: process.env.CI ? [['github'], ['list']] : 'list',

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
