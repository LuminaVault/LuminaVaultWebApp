#!/usr/bin/env node
/**
 * Copy iOS brand assets into static/ for the web app.
 * Run via: npm run copy-assets
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '..');
const clientAssets = path.resolve(
	webRoot,
	'../LuminaVaultClient/LuminaVaultClient/Assets.xcassets/Lumina'
);

const tabSource = path.join(clientAssets, 'Tab');
const mascotSource = path.join(clientAssets, 'Mascot');
const tabDest = path.join(webRoot, 'static/icons/tab');
const brandDest = path.join(webRoot, 'static/brand');

/** @param {string} imagesetDir @param {string} destFile */
function copyBestScale(imagesetDir, destFile) {
	const contentsPath = path.join(imagesetDir, 'Contents.json');
	if (!existsSync(contentsPath)) return;

	const contents = JSON.parse(readFileSync(contentsPath, 'utf8'));
	const images = contents.images ?? [];
	const preferred = ['3x', '2x', '1x'];
	let filename;

	for (const scale of preferred) {
		const match = images.find((img) => img.scale === scale);
		if (match?.filename && existsSync(path.join(imagesetDir, match.filename))) {
			filename = match.filename;
			break;
		}
	}

	if (!filename) return;
	cpSync(path.join(imagesetDir, filename), destFile);
}

mkdirSync(tabDest, { recursive: true });
mkdirSync(brandDest, { recursive: true });

for (const entry of readdirSync(tabSource, { withFileTypes: true })) {
	if (!entry.isDirectory() || !entry.name.endsWith('.imageset')) continue;
	const name = entry.name.replace(/\.imageset$/, '');
	copyBestScale(path.join(tabSource, entry.name), path.join(tabDest, `${name}.png`));
}

for (const entry of readdirSync(mascotSource, { withFileTypes: true })) {
	if (!entry.isDirectory() || !entry.name.endsWith('.imageset')) continue;
	const name = entry.name.replace(/\.imageset$/, '');
	copyBestScale(path.join(mascotSource, entry.name), path.join(brandDest, `${name}.png`));
}

console.log('Copied tab icons → static/icons/tab/');
console.log('Copied mascots → static/brand/');
