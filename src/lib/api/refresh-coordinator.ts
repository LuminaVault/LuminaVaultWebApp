/** Single-flight token refresh — port of iOS TokenRefreshCoordinator. */
export class TokenRefreshCoordinator {
	private inFlight: Promise<string> | null = null;

	refresh(operation: () => Promise<string>): Promise<string> {
		if (this.inFlight) return this.inFlight;

		const task = operation();
		this.inFlight = task;

		return task.finally(() => {
			this.inFlight = null;
		});
	}
}
