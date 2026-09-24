import type { RequestOptions } from '#lib/api/client.js';
import { hermesMirrorPaths, type HermesMirroredJob } from '#lib/api/hermes-mirror.js';

export interface HermesJobsApi {
	request<T>(path: string, options?: RequestOptions): Promise<T>;
}

export function pauseMirroredJob(api: HermesJobsApi, id: string): Promise<HermesMirroredJob> {
	return api.request<HermesMirroredJob>(
		`${hermesMirrorPaths.jobs()}/${encodeURIComponent(id)}/pause`,
		{
			method: 'POST'
		}
	);
}

export function resumeMirroredJob(api: HermesJobsApi, id: string): Promise<HermesMirroredJob> {
	return api.request<HermesMirroredJob>(
		`${hermesMirrorPaths.jobs()}/${encodeURIComponent(id)}/resume`,
		{
			method: 'POST'
		}
	);
}

export function triggerMirroredJob(api: HermesJobsApi, id: string): Promise<HermesMirroredJob> {
	return api.request<HermesMirroredJob>(
		`${hermesMirrorPaths.jobs()}/${encodeURIComponent(id)}/trigger`,
		{
			method: 'POST'
		}
	);
}

export function deleteMirroredJob(api: HermesJobsApi, id: string): Promise<void> {
	return api.request<void>(`${hermesMirrorPaths.jobs()}/${encodeURIComponent(id)}`, {
		method: 'DELETE'
	});
}
