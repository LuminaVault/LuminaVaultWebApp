/** Pseudo-category for "show all" — iOS `allCategoriesSlug`. */
export const ALL_CATEGORIES_SLUG = '__all__';

export const SPACE_ICON_CHOICES = [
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
] as const;

export type SpaceIconChoice = (typeof SPACE_ICON_CHOICES)[number];

/** What a screen reader says for each icon. The stored name is never shown. */
export const SPACE_ICON_LABELS: Record<SpaceIconChoice, string> = {
	folder: 'Folder',
	sparkles: 'Sparkles',
	'trending-up': 'Chart',
	heart: 'Heart',
	briefcase: 'Briefcase',
	lightbulb: 'Lightbulb',
	book: 'Book',
	music: 'Music',
	camera: 'Camera',
	globe: 'Globe'
};

export const DELETE_SPACE_MESSAGE =
	'Notes stored under this space stay on disk in a `_deleted_…` folder.';
