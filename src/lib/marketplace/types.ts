export type PluginCategory =
	| 'connector'
	| 'skill'
	| 'memory'
	| 'export'
	| 'ui'
	| 'theme'
	| 'capture';
export type PluginPermission =
	| 'memory.read'
	| 'memory.write'
	| 'vault.read'
	| 'vault.write'
	| 'network.fetch'
	| 'output.emit';

export interface MarketplacePublisher {
	id: string;
	handle: string;
	displayName: string;
	bio?: string;
	websiteURL?: string;
	verified: boolean;
	status?: 'pending' | 'approved' | 'rejected';
}

export interface MarketplaceTool {
	name: string;
	description: string;
}

export interface MarketplaceVersion {
	id: string;
	version: string;
	status: 'draft' | 'validating' | 'in_review' | 'approved' | 'rejected' | 'revoked';
	runtimeKind: 'native' | 'declarative' | 'wasm';
	permissions: PluginPermission[];
	networkHosts: string[];
	changelog?: string;
	publishedAt?: string;
	tools?: MarketplaceTool[];
}

export interface PluginConfigField {
	key: string;
	label: string;
	placeholder?: string;
	kind: 'text' | 'secret' | 'url';
	isRequired: boolean;
}

export interface MarketplacePlugin {
	slug: string;
	name: string;
	summary: string;
	description: string;
	category: PluginCategory;
	iconURL?: string;
	screenshots: string[];
	publisher: MarketplacePublisher;
	latestVersion: MarketplaceVersion;
	featured: boolean;
	ratingAverage: number;
	ratingCount: number;
	installCount: number;
	configFields: PluginConfigField[];
}

export interface PluginInstall {
	id: string;
	pluginSlug: string;
	status: 'enabled' | 'disabled';
	hasConfig: boolean;
	marketplaceVersionId?: string;
	grantedPermissions: PluginPermission[];
}

export interface MarketplaceReview {
	id: string;
	rating: number;
	body?: string;
	authorUsername: string;
	verifiedInstall: boolean;
	createdAt?: string;
}

export interface MarketplaceSubmission {
	id: string;
	pluginSlug: string;
	versionId: string;
	status: MarketplaceVersion['status'];
	validationErrors: string[];
	reviewNote?: string;
	submittedAt?: string;
	reviewedAt?: string;
}
