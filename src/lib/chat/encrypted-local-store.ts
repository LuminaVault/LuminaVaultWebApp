const DATABASE = 'luminavault-private';
const VERSION = 1;

export class EncryptedLocalStore {
	private dbPromise = openDatabase();

	async put(key: string, value: unknown): Promise<void> {
		const db = await this.dbPromise;
		const cryptoKey = await this.key(db);
		const iv = crypto.getRandomValues(new Uint8Array(12));
		const plaintext = new TextEncoder().encode(JSON.stringify(value));
		const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cryptoKey, plaintext);
		await request(
			db
				.transaction('records', 'readwrite')
				.objectStore('records')
				.put({ key, iv: iv.buffer, ciphertext })
		);
	}

	async get<T>(key: string): Promise<T | null> {
		const db = await this.dbPromise;
		const record = (await request(db.transaction('records').objectStore('records').get(key))) as
			| { iv: ArrayBuffer; ciphertext: ArrayBuffer }
			| undefined;
		if (!record) return null;
		const plaintext = await crypto.subtle.decrypt(
			{ name: 'AES-GCM', iv: record.iv },
			await this.key(db),
			record.ciphertext
		);
		return JSON.parse(new TextDecoder().decode(plaintext)) as T;
	}

	async clear(): Promise<void> {
		const db = await this.dbPromise;
		await request(db.transaction('records', 'readwrite').objectStore('records').clear());
	}

	private async key(db: IDBDatabase): Promise<CryptoKey> {
		const store = db.transaction('keys', 'readwrite').objectStore('keys');
		const existing = (await request(store.get('cache'))) as CryptoKey | undefined;
		if (existing) return existing;
		const generated = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
			'encrypt',
			'decrypt'
		]);
		await request(store.put(generated, 'cache'));
		return generated;
	}
}

function openDatabase(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const pending = indexedDB.open(DATABASE, VERSION);
		pending.addEventListener('upgradeneeded', () => {
			const db = pending.result;
			if (!db.objectStoreNames.contains('records'))
				db.createObjectStore('records', { keyPath: 'key' });
			if (!db.objectStoreNames.contains('keys')) db.createObjectStore('keys');
		});
		pending.addEventListener('success', () => resolve(pending.result));
		pending.addEventListener('error', () =>
			reject(pending.error ?? new Error('The private store request failed.'))
		);
	});
}

function request<T = unknown>(pending: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		pending.addEventListener('success', () => resolve(pending.result));
		pending.addEventListener('error', () =>
			reject(pending.error ?? new Error('The private store request failed.'))
		);
	});
}
