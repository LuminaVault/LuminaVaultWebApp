import type { components } from '#lib/types/generated/api.js';

export type MemoryGraphResponse = components['schemas']['MemoryGraphResponse'];
export type MemoryGraphNode = components['schemas']['MemoryGraphNodeDTO'];
export type MemoryGraphEdge = components['schemas']['MemoryGraphEdgeDTO'];
export type MemoryEdgeKind = components['schemas']['MemoryEdgeKindDTO'];
/**
 * The spec's VaultFileDTO is stale: the Go server also sends `spaceId` and
 * `updatedAt` (see `fileDTO` in the Go vault module), and the editor (E5.2)
 * needs `spaceId` to save a note back to its own folder.
 */
export type VaultFile = components['schemas']['VaultFileDTO'] & {
	spaceId?: string | null;
	updatedAt?: string | null;
};
export type VaultUploadResponse = components['schemas']['VaultUploadResponse'];
export type VaultLinks = components['schemas']['VaultLinksResponse'];
export type VaultTrashItem = components['schemas']['VaultTrashItem'];
export type VaultTrashList = components['schemas']['VaultTrashListResponse'];
export type VaultTemplatesSeed = components['schemas']['VaultTemplatesSeedResponse'];
export type VaultFromTemplateRequest = components['schemas']['VaultFromTemplateRequest'];
export type VaultListResponse = components['schemas']['VaultListResponse'];
export type CapturedLink = components['schemas']['CaptureSafariResponse'];
export type Memory = components['schemas']['MemoryDTO'];
export type MemoryListResponse = components['schemas']['MemoryListResponse'];
export type MemorySearchResponse = components['schemas']['MemorySearchResponse'];
export type MemoryLineageResponse = components['schemas']['MemoryLineageResponse'];
export type MemoryProvenanceResponse = components['schemas']['MemoryProvenanceResponse'];
export type MeTodayResponse = components['schemas']['MeTodayResponse'];
export type SkillOutput = components['schemas']['SkillOutputDTO'];
export type SkillOutputListResponse = components['schemas']['SkillOutputListResponse'];
export type Task = components['schemas']['TaskDTO'];
export type TaskListResponse = components['schemas']['TaskListResponse'];
export type Project = components['schemas']['ProjectDTO'];
export type ProjectListResponse = components['schemas']['ProjectListResponse'];
export type Reminder = components['schemas']['ReminderDTO'];
export type ReminderListResponse = components['schemas']['ReminderListResponse'];
export type Todo = components['schemas']['TodoDTO'];
export type TodoListResponse = components['schemas']['TodoListResponse'];
export type Session = components['schemas']['SessionDTO'];
export type SessionListResponse = components['schemas']['SessionListResponse'];
export type Insight = components['schemas']['InsightDTO'];
export type InsightListResponse = components['schemas']['InsightListResponse'];
export type AnalyticsOverviewResponse = components['schemas']['AnalyticsOverviewResponse'];
export type ModelEffectivenessResponse = components['schemas']['ModelEffectivenessResponse'];
export type TeamAnalyticsResponse = components['schemas']['TeamAnalyticsResponse'];
export type Skill = components['schemas']['SkillDTO'];
export type SkillListResponse = components['schemas']['SkillListResponse'];
export type Memo = components['schemas']['MemoSummaryDTO'];
export type MemoListResponse = components['schemas']['MemoListResponse'];
export type SoulResponse = components['schemas']['SoulResponse'];
export type Achievement = components['schemas']['AchievementDTO'];
export type AchievementsListResponse = components['schemas']['AchievementsListResponse'];
export type AchievementsRecentResponse = components['schemas']['AchievementsRecentResponse'];
export type HealthEvent = components['schemas']['HealthEventDTO'];
export type HealthListResponse = components['schemas']['HealthListResponse'];
export type HealthDailyResponse = components['schemas']['HealthDailyResponse'];
export type PluginCatalogListResponse = components['schemas']['PluginCatalogListResponse'];
export type PluginInstallsListResponse = components['schemas']['PluginInstallsListResponse'];
export type AppleConsentResponse = components['schemas']['AppleConsentResponse'];
export type APNSCategoryPrefsResponse = components['schemas']['APNSCategoryPrefsResponse'];
export type ImportCreateResponse = components['schemas']['ImportCreateResponse'];
export type ImportStatusResponse = components['schemas']['ImportStatusResponse'];
export type ImportApproveResponse = components['schemas']['ImportApproveResponse'];
export type IngestionBatch = components['schemas']['IngestionBatchDTO'];
export type IngestionBatchList = components['schemas']['IngestionBatchListDTO'];
export type IngestionItem = components['schemas']['IngestionItemDTO'];
