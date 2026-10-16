import { memoriesTotal, periodName, personaFor, type PeriodRecap } from './period-recap.js';

/**
 * The 9:16 image a viewer can post. Numbers, the period and the persona only:
 * never a tag, a title, a Space name or the model's themes, so the image is
 * as safe to post as `shareText`.
 */
export const SHARE_WIDTH = 1080;
export const SHARE_HEIGHT = 1920;

export interface ShareStat {
	value: string;
	label: string;
}

export interface ShareCardModel {
	eyebrow: string;
	title: string;
	stats: ShareStat[];
	persona: string;
	footer: string;
}

const number = new Intl.NumberFormat('en-US');

export function shareCardModel(recap: PeriodRecap): ShareCardModel {
	const stats: ShareStat[] = [{ value: number.format(memoriesTotal(recap)), label: 'memories' }];
	if (recap.chats && recap.chats.messagesSent > 0) {
		stats.push({ value: number.format(recap.chats.messagesSent), label: 'questions asked' });
	}
	if (recap.streak && recap.streak.longestDays > 0) {
		stats.push({ value: `${recap.streak.longestDays}`, label: 'day streak' });
		stats.push({ value: number.format(recap.streak.activeDays), label: 'active days' });
	}
	if (recap.skills && recap.skills.runs > 0) {
		stats.push({ value: number.format(recap.skills.runs), label: 'agent runs' });
	}
	if (recap.achievements && recap.achievements.unlocked > 0) {
		stats.push({ value: `${recap.achievements.unlocked}`, label: 'badges' });
	}
	const span = recap.period === 'month' ? 'month' : 'year';
	return {
		eyebrow: recap.isComplete ? `My ${span} in review` : `My ${span} so far`,
		title: periodName(recap),
		stats: stats.slice(0, 6),
		persona: personaFor(recap.rhythm?.persona).title,
		footer: 'luminavault.fyi'
	};
}

interface Palette {
	background: string;
	primary: string;
	accent: string;
	secondary: string;
	text: string;
	muted: string;
	display: string;
	body: string;
}

function readPalette(): Palette {
	const style = getComputedStyle(document.documentElement);
	const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
	return {
		background: read('--lv-background-base', '#070d1e'),
		primary: read('--lv-primary', '#00d4ff'),
		accent: read('--lv-accent', '#f59e0b'),
		secondary: read('--lv-secondary', '#7c3aed'),
		text: read('--lv-text-primary', '#f8fafc'),
		muted: read('--lv-text-secondary', '#94a3b8'),
		display: read('--lv-font-display', 'system-ui, sans-serif'),
		body: read('--lv-font-body', 'system-ui, sans-serif')
	};
}

/** Two columns, top-left first. */
export function statSlot(index: number): { x: number; y: number } {
	const column = index % 2;
	const row = Math.floor(index / 2);
	return { x: 120 + column * 440, y: 820 + row * 280 };
}

export function drawShareCard(
	ctx: CanvasRenderingContext2D,
	recap: PeriodRecap,
	palette: Palette = readPalette()
): void {
	const model = shareCardModel(recap);
	const w = SHARE_WIDTH;
	const h = SHARE_HEIGHT;

	ctx.fillStyle = palette.background;
	ctx.fillRect(0, 0, w, h);
	const glow = (x: number, y: number, r: number, color: string) => {
		const g = ctx.createRadialGradient(x, y, 0, x, y, r);
		g.addColorStop(0, color);
		g.addColorStop(1, 'transparent');
		ctx.globalAlpha = 0.45;
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, w, h);
		ctx.globalAlpha = 1;
	};
	glow(200, 260, 760, palette.primary);
	glow(960, 1500, 820, palette.secondary);
	glow(860, 420, 420, palette.accent);

	ctx.textBaseline = 'alphabetic';
	ctx.fillStyle = palette.muted;
	ctx.font = `600 44px ${palette.body}`;
	ctx.fillText(model.eyebrow.toUpperCase(), 120, 380);

	ctx.fillStyle = palette.text;
	ctx.font = `800 ${model.title.length > 6 ? 136 : 220}px ${palette.display}`;
	ctx.fillText(model.title, 112, 600);

	model.stats.forEach((stat, i) => {
		const { x, y } = statSlot(i);
		ctx.fillStyle = i === 0 ? palette.primary : palette.text;
		ctx.font = `800 128px ${palette.display}`;
		ctx.fillText(stat.value, x, y);
		ctx.fillStyle = palette.muted;
		ctx.font = `500 40px ${palette.body}`;
		ctx.fillText(stat.label, x, y + 64);
	});

	ctx.fillStyle = palette.accent;
	ctx.font = `700 56px ${palette.display}`;
	ctx.fillText(model.persona, 120, 1660);

	ctx.fillStyle = palette.muted;
	ctx.font = `500 40px ${palette.body}`;
	ctx.fillText(model.footer, 120, 1790);
}

export async function renderShareCard(recap: PeriodRecap): Promise<Blob> {
	await document.fonts?.ready;
	const canvas = document.createElement('canvas');
	canvas.width = SHARE_WIDTH;
	canvas.height = SHARE_HEIGHT;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Canvas is not available.');
	drawShareCard(ctx, recap);
	return new Promise((resolve, reject) => {
		canvas.toBlob(
			(blob) => (blob ? resolve(blob) : reject(new Error('Could not render the image.'))),
			'image/png'
		);
	});
}

export function shareFileName(recap: PeriodRecap): string {
	const key =
		recap.period === 'month' && recap.month
			? `${recap.year}-${String(recap.month).padStart(2, '0')}`
			: `${recap.year}`;
	return `luminavault-recap-${key}.png`;
}

/**
 * The native share sheet where the browser can share files, a download
 * otherwise. `cancelled` when the viewer closed the sheet.
 */
export async function shareRecap(recap: PeriodRecap): Promise<'share' | 'download' | 'cancelled'> {
	const blob = await renderShareCard(recap);
	const file = new File([blob], shareFileName(recap), { type: 'image/png' });
	if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
		try {
			await navigator.share({ files: [file], text: recap.shareText });
			return 'share';
		} catch (error) {
			if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
			throw error;
		}
	}
	const url = URL.createObjectURL(blob);
	try {
		const link = document.createElement('a');
		link.href = url;
		link.download = file.name;
		document.body.appendChild(link);
		link.click();
		link.remove();
	} finally {
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}
	return 'download';
}
