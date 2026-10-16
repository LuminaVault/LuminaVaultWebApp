/**
 * "Share recap": a picture of the numbers, never of the vault.
 *
 * The card carries the four totals, the stacked daily bars, the date range
 * and the wordmark — and deliberately nothing else. Highlights, memory
 * titles, kinds and Space names are what someone's vault is *about*; a share
 * card goes to people the user does not control, so none of it is drawn,
 * whatever the response holds. `buildShareSvg` is the single place that
 * decides what is on the card, and its test asserts the omissions.
 *
 * The card is an SVG string rasterized through `Image` → canvas → PNG, so it
 * needs no canvas drawing code and no dependency. Colours are literal hex,
 * not theme tokens: CSS variables do not reach an SVG loaded as an image,
 * and the posted card should look the same whatever theme it was made in.
 */

import {
	SERIES,
	formatRange,
	plural,
	rangeTitle,
	stackedBars,
	type MeRecap,
	type SeriesKey
} from './recap';

/** The dark card. Same hues as the dark theme's recap tokens. */
const CARD_COLORS: Record<SeriesKey, string> = {
	captures: '#67e8f9',
	learned: '#34d399',
	asked: '#fbbf24',
	reviewed: '#c4b5fd'
};

export const SHARE_CARD_SIZE = 540;

function escapeXml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

/** Only the numbers, the bars, the range and the name. See the header. */
export function buildShareSvg(recap: MeRecap, locale?: string): string {
	const size = SHARE_CARD_SIZE;
	const pad = 40;
	const font = `font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif"`;
	const range = escapeXml(formatRange(recap.start, recap.end, locale));
	const title = escapeXml(rangeTitle(recap.range));

	const tileWidth = (size - pad * 2 - 12 * 3) / 4;
	const tiles = SERIES.map((series, index) => {
		const x = pad + index * (tileWidth + 12);
		return `<g transform="translate(${x.toFixed(1)} 150)"><rect width="${tileWidth.toFixed(1)}" height="92" rx="14" fill="#ffffff" fill-opacity="0.06"/><circle cx="16" cy="20" r="5" fill="${CARD_COLORS[series.key]}"/><text x="28" y="25" ${font} font-size="13" fill="#ffffff" fill-opacity="0.72">${series.label}</text><text x="14" y="72" ${font} font-size="34" font-weight="700" fill="#ffffff">${recap.totals[series.key]}</text></g>`;
	}).join('');

	const chartTop = 280;
	const chartHeight = 150;
	const chartWidth = size - pad * 2;
	const bars = stackedBars(
		recap.daily,
		chartWidth,
		chartHeight,
		recap.daily.length > 10 ? 0.3 : 0.35
	)
		.map((bar) => {
			const segments = bar.segments
				.map(
					(segment) =>
						`<rect x="${bar.x.toFixed(2)}" y="${segment.y.toFixed(2)}" width="${bar.width.toFixed(2)}" height="${segment.height.toFixed(2)}" fill="${CARD_COLORS[segment.key]}"/>`
				)
				.join('');
			// An empty day keeps a faint baseline tick so the gap reads as a day.
			const baseline =
				bar.total === 0
					? `<rect x="${bar.x.toFixed(2)}" y="${(chartHeight - 2).toFixed(2)}" width="${bar.width.toFixed(2)}" height="2" fill="#ffffff" fill-opacity="0.18"/>`
					: '';
			return baseline + segments;
		})
		.join('');

	const footer = escapeXml(
		`${plural(recap.totals.activeDays, 'active day', 'active days')} · ${recap.totals.streakDays}-day streak`
	);

	return [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`,
		`<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0c1a3a"/><stop offset="1" stop-color="#070d1e"/></linearGradient></defs>`,
		`<rect width="${size}" height="${size}" rx="28" fill="url(#bg)"/>`,
		`<text x="${pad}" y="72" ${font} font-size="15" font-weight="600" letter-spacing="2" fill="#67e8f9">${title.toUpperCase()}</text>`,
		`<text x="${pad}" y="112" ${font} font-size="28" font-weight="700" fill="#ffffff">${range}</text>`,
		tiles,
		`<g transform="translate(${pad} ${chartTop})">${bars}</g>`,
		`<text x="${pad}" y="${chartTop + chartHeight + 40}" ${font} font-size="15" fill="#ffffff" fill-opacity="0.72">${footer}</text>`,
		`<text x="${size - pad}" y="${size - 32}" text-anchor="end" ${font} font-size="17" font-weight="700" fill="#ffffff">LuminaVault</text>`,
		`</svg>`
	].join('');
}

/** Draws the SVG at `scale`× and hands back a PNG. */
export async function rasterizeSvg(svg: string, scale = 2): Promise<Blob> {
	// A `data:` URL, not a `blob:` one: the app's CSP allows `img-src data:`
	// and blocks `blob:` images, which fails as a plain image error.
	const image = new Image();
	image.decoding = 'async';
	await new Promise<void>((resolve, reject) => {
		image.onload = () => resolve();
		image.onerror = () => reject(new Error('Could not draw the recap card.'));
		image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
	});
	const canvas = document.createElement('canvas');
	canvas.width = SHARE_CARD_SIZE * scale;
	canvas.height = SHARE_CARD_SIZE * scale;
	const context = canvas.getContext('2d');
	if (!context) throw new Error('Could not draw the recap card.');
	context.drawImage(image, 0, 0, canvas.width, canvas.height);
	return await new Promise<Blob>((resolve, reject) => {
		canvas.toBlob(
			(blob) => (blob ? resolve(blob) : reject(new Error('Could not draw the recap card.'))),
			'image/png'
		);
	});
}

export function shareFilename(recap: Pick<MeRecap, 'range' | 'end'>): string {
	return `luminavault-recap-${recap.range}-${recap.end}.png`;
}

/**
 * - `shared`: the system share sheet took it.
 * - `cancelled`: the user closed the share sheet. Not an error; say nothing.
 * - `downloaded`: no file sharing here, so the PNG was saved; `copied` says
 *   whether the text also made it to the clipboard.
 */
export type ShareOutcome =
	| { kind: 'shared' }
	| { kind: 'cancelled' }
	| { kind: 'downloaded'; copied: boolean };

export async function shareRecap(recap: MeRecap, scale = 2): Promise<ShareOutcome> {
	const blob = await rasterizeSvg(buildShareSvg(recap), scale);
	const file = new File([blob], shareFilename(recap), { type: 'image/png' });

	if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
		try {
			await navigator.share({ files: [file], text: recap.shareText });
			return { kind: 'shared' };
		} catch (cause) {
			if (cause instanceof DOMException && cause.name === 'AbortError') {
				return { kind: 'cancelled' };
			}
			// Anything else — a permissions refusal, a share target that
			// failed — falls through to the download, which always works.
		}
	}

	downloadBlob(blob, file.name);
	try {
		await navigator.clipboard.writeText(recap.shareText);
		return { kind: 'downloaded', copied: true };
	} catch {
		// No clipboard permission (or no clipboard): the image still saved.
		return { kind: 'downloaded', copied: false };
	}
}

/** Same shape as `downloadVaultExport`: the anchor and URL are released in `finally`. */
function downloadBlob(blob: Blob, filename: string): void {
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement('a');
	try {
		anchor.href = url;
		anchor.download = filename;
		anchor.rel = 'noopener';
		document.body.appendChild(anchor);
		anchor.click();
	} finally {
		anchor.remove();
		// Revoked on the next tick: some browsers start the download only
		// after the click handler returns.
		setTimeout(() => URL.revokeObjectURL(url), 0);
	}
}
