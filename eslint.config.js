// ESLint runs only what oxlint cannot see: the Svelte template and runes rules
// and the Storybook rules. Everything else, type-aware rules included, is
// oxlint: see .oxlintrc.json. eslint-plugin-oxlint turns off any ESLint rule
// that oxlint already covers, so the two never report the same thing twice.
// For more info on the Storybook rules, see
// https://github.com/storybookjs/eslint-plugin-storybook#configuration-flat-config-format
import { configs as storybookConfigs } from 'eslint-plugin-storybook';

import prettier from 'eslint-config-prettier';
import path from 'node:path';
import oxlint from 'eslint-plugin-oxlint';
import svelte from 'eslint-plugin-svelte';
import { defineConfig, includeIgnoreFile } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';

const gitignorePath = path.resolve(import.meta.dirname, '.gitignore');
const svelteFiles = ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'];

export default defineConfig(
	includeIgnoreFile(gitignorePath),
	// Plain TypeScript is oxlint's job. Without this, an oxlint override that
	// names .ts files would pull them into ESLint, which has no parser for them.
	{ ignores: ['**/*.ts', '!**/*.svelte.ts'] },
	svelte.configs.recommended.map((config) => ({ ...config, files: svelteFiles })),
	// `eslint-plugin-storybook` was imported but never applied, so none of its
	// rules ran on the stories in `src/stories` and `src/lib/**/*.stories.*`.
	storybookConfigs['flat/recommended'],
	prettier,
	svelte.configs.prettier.map((config) => ({ ...config, files: svelteFiles })),
	{
		files: svelteFiles,
		languageOptions: {
			globals: { ...globals.browser, ...globals.node },
			// Parse only: no projectService. No Svelte rule needs type
			// information, and building the TS program per file was most of the
			// old lint's two minutes.
			parserOptions: { parser: ts.parser, extraFileExtensions: ['.svelte'] }
		}
	},
	{
		// `svelte/no-navigation-without-resolve` exists to stop in-app navigation
		// skipping `resolve()`, and every internal link in this codebase should
		// keep obeying it. These two components link off-site — the App Store,
		// Google Play, TestFlight — where `resolve()` is wrong. The href is a
		// variable in both, so the rule cannot tell the two apart, and an inline
		// disable comment does not apply inside the `{#if}` that wraps the anchor.
		// `PairingPanel` reuses the same TestFlight link from `brand/copy`, for
		// the person who is told to open an app they have not installed.
		// `NewsTickerStrip` is the same shape: every headline links to the
		// publisher that wrote it, so `resolve()` would be wrong on all of them.
		// So is the artifacts gallery: an artifact's href is whatever the agent
		// produced, an R2 object or an off-site link.
		// Scoping the exemption to these files keeps it honest.
		files: [
			'src/lib/components/landing/AppLinks.svelte',
			'src/lib/components/auth/PairingPanel.svelte',
			'src/lib/components/capture/NewsTickerStrip.svelte',
			'src/routes/(auth)/pair/+page.svelte',
			'src/routes/(app)/artifacts/+page.svelte'
		],
		rules: { 'svelte/no-navigation-without-resolve': ['error', { ignoreLinks: true }] }
	},
	...oxlint.buildFromOxlintConfigFile('./.oxlintrc.json'),
	{
		/*
		 * After the oxlint block on purpose: oxlint enforces this same rule in
		 * plain .ts files, so the plugin above switches it off here, and this
		 * turns it back on for .svelte files, which oxlint does not fully read.
		 *
		 * Motion goes through `$lib/motion`, and nothing else.
		 *
		 * `svelte/transition`'s own transitions consult no preference at all:
		 * `fly` takes `{ x, y, duration }` and animates, full stop. A Svelte
		 * transition is created in script — `element.animate()` with compiled
		 * keyframes — so unlike a CSS animation there is no stylesheet behind it
		 * and `@media (prefers-reduced-motion: reduce)` cannot switch it off.
		 * The gate in `$lib/motion` is the only thing that can, which makes an
		 * import that skips it silently unguarded motion.
		 *
		 * That is not hypothetical: `ChatMessageBubble` and `ChatThread` both
		 * imported `fly` directly, next to a gated `slideInX` from `$lib/motion`
		 * in the same import block. Review did not catch either, and neither
		 * could any test, because both were latent — they sit in first-render
		 * positions where Svelte plays no intro, so they animate nobody today
		 * and would animate everybody after one refactor.
		 *
		 * `prefersReducedMotion` is restricted for the same reason: one gate,
		 * one place, so there is a single thing to get right and a single thing
		 * to test. `Spring` and `Tween` stay importable — they are not motion by
		 * themselves — but both animate whatever they are given, so a caller
		 * must pass `{ instant: shouldReduceMotion() }` / a zero duration.
		 */
		files: svelteFiles,
		rules: {
			'no-restricted-imports': [
				'error',
				{
					paths: [
						{
							name: 'svelte/transition',
							message:
								"Use the gated transitions in '$lib/motion' (flyUp, scaleFade, slideInX). " +
								'svelte/transition ignores prefers-reduced-motion and has no stylesheet fallback.'
						},
						{
							name: 'svelte/motion',
							importNames: ['prefersReducedMotion'],
							message:
								"Use shouldReduceMotion() from '$lib/motion' so the preference is read in one place."
						}
					]
				}
			]
		}
	}
);
