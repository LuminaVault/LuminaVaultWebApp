/**
 * Installing the web app as a desktop app.
 *
 * Chromium hands the page one `beforeinstallprompt` event, some time after
 * load and never again, and only that event can open the install dialog. So
 * the root layout calls `start()` on every page and the event waits here for
 * Settings. Safari has no such event and is told what to click.
 */

/** Not in lib.dom: Chromium only. */
export interface BeforeInstallPromptEvent extends Event {
	prompt(): Promise<void>;
	readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** What Settings can offer in this browser. */
export type InstallWay = 'button' | 'safari' | 'browser-menu' | 'use-computer' | 'unsupported';

/** Which instructions fit a browser that has not offered a prompt. */
export function installWay(userAgent: string, maxTouchPoints: number): InstallWay {
	// An iPad calls itself a Mac; no Mac has a touch screen.
	const isMac = /Macintosh/.test(userAgent);
	if (/Android|iPhone|iPad|iPod/.test(userAgent) || (isMac && maxTouchPoints > 1)) {
		return 'use-computer';
	}
	if (/Chrom(e|ium)\//.test(userAgent)) return 'browser-menu';
	if (isMac && /Version\/[\d.]+ .*Safari\//.test(userAgent)) return 'safari';
	return 'unsupported';
}

/** Every display mode but a browser tab means the installed app. */
const INSTALLED_MODES = '(display-mode: standalone), (display-mode: window-controls-overlay)';

export class InstallApp {
	#prompt = $state.raw<BeforeInstallPromptEvent | null>(null);
	#runningInstalled = $state(false);
	#justInstalled = $state(false);
	#way = $state<InstallWay>('unsupported');

	/** True inside the installed app, where there is nothing left to offer. */
	get runningInstalled(): boolean {
		return this.#runningInstalled;
	}

	/** True in the tab the user installed from. */
	get justInstalled(): boolean {
		return this.#justInstalled;
	}

	/** Android offers a prompt too, but this section is about a computer. */
	get way(): InstallWay {
		return this.#prompt && this.#way !== 'use-computer' ? 'button' : this.#way;
	}

	/** Starts listening. Call once the page is in a browser; returns the undo. */
	start(target: Window = window): () => void {
		this.#way = installWay(target.navigator.userAgent, target.navigator.maxTouchPoints);
		const mode = target.matchMedia(INSTALLED_MODES);
		const readMode = () => (this.#runningInstalled = mode.matches);
		const keepPrompt = (event: Event) => {
			event.preventDefault();
			this.#prompt = event as BeforeInstallPromptEvent;
		};
		const installed = () => {
			this.#prompt = null;
			this.#justInstalled = true;
		};
		readMode();
		mode.addEventListener('change', readMode);
		target.addEventListener('beforeinstallprompt', keepPrompt);
		target.addEventListener('appinstalled', installed);
		return () => {
			mode.removeEventListener('change', readMode);
			target.removeEventListener('beforeinstallprompt', keepPrompt);
			target.removeEventListener('appinstalled', installed);
		};
	}

	/** Opens the browser's install dialog. The event works once, so it is spent either way. */
	async install(): Promise<void> {
		const prompt = this.#prompt;
		if (!prompt) return;
		this.#prompt = null;
		await prompt.prompt();
		// Chromium sends a new event after a dismissal, when it is ready to ask again.
		await prompt.userChoice;
	}
}

export const installApp = new InstallApp();
