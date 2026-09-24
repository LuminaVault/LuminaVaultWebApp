import type { Component } from 'svelte';
import type { LucideProps } from '@lucide/svelte';
import type { SpaceIconChoice } from '#lib/spaces/constants.js';
import {
	Book,
	Briefcase,
	Camera,
	Folder,
	Globe,
	Heart,
	Lightbulb,
	Music,
	Sparkles,
	TrendingUp
} from '@lucide/svelte';

type LucideIcon = Component<LucideProps>;

const ICON_MAP: Record<string, LucideIcon> = {
	folder: Folder,
	'folder.fill': Folder,
	sparkles: Sparkles,
	'wand.and.stars': Sparkles,
	'trending-up': TrendingUp,
	'chart.line.uptrend.xyaxis': TrendingUp,
	heart: Heart,
	'heart.fill': Heart,
	briefcase: Briefcase,
	'briefcase.fill': Briefcase,
	lightbulb: Lightbulb,
	'lightbulb.fill': Lightbulb,
	book: Book,
	'book.fill': Book,
	music: Music,
	'music.note': Music,
	camera: Camera,
	'camera.fill': Camera,
	globe: Globe
};

export function resolveSpaceIcon(raw: string | undefined | null): LucideIcon {
	if (!raw) return Folder;
	return ICON_MAP[raw] ?? Folder;
}

export function isSpaceIconChoice(value: string): value is SpaceIconChoice {
	return [
		'folder',
		'sparkles',
		'trending-up',
		'heart',
		'briefcase',
		'lightbulb',
		'book',
		'music',
		'camera',
		'globe'
	].includes(value);
}

export function parseSpaceColor(hex: string | undefined | null): string | undefined {
	if (!hex) return undefined;
	const trimmed = hex.trim();
	if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
	return undefined;
}
