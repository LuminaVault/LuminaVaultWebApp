export type StructuredAPIErrorCta = 'add_key' | 'switch_to_managed';

export interface StructuredAPIError {
	code: string;
	message: string;
	cta: StructuredAPIErrorCta[];
}

export function parseStructuredAPIError(data: Uint8Array): StructuredAPIError | null {
	if (data.length === 0) return null;
	try {
		const body = JSON.parse(new TextDecoder().decode(data)) as {
			error?: { code?: string; message?: string; cta?: string[] };
			message?: string;
		};
		if (body.error?.code && body.error.message) {
			const cta = (body.error.cta ?? []).filter(
				(token): token is StructuredAPIErrorCta =>
					token === 'add_key' || token === 'switch_to_managed'
			);
			return { code: body.error.code, message: body.error.message, cta };
		}
		if (typeof body.message === 'string' && body.message.length > 0) {
			return { code: 'unknown', message: body.message, cta: [] };
		}
		return null;
	} catch {
		return null;
	}
}

export function structuredErrorMessage(data: Uint8Array, statusCode: number): string {
	return parseStructuredAPIError(data)?.message ?? `Server error (${statusCode}).`;
}
