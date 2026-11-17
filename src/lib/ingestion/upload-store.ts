export type PendingIngestionUpload = {
	key: string;
	batchID: string;
	itemID: string;
	chunkSize: number;
	file: File;
};

const databaseName = 'luminavault-ingestion';
const storeName = 'pending-uploads';

function database(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(databaseName, 1);
		request.addEventListener('upgradeneeded', () => {
			request.result.createObjectStore(storeName, { keyPath: 'key' });
		});
		request.addEventListener('success', () => resolve(request.result));
		request.addEventListener('error', () =>
			reject(request.error ?? new Error('The upload store could not be read.'))
		);
	});
}

export async function savePendingUpload(upload: PendingIngestionUpload): Promise<void> {
	const db = await database();
	await new Promise<void>((resolve, reject) => {
		const transaction = db.transaction(storeName, 'readwrite');
		transaction.objectStore(storeName).put(upload);
		transaction.addEventListener('complete', () => resolve());
		transaction.addEventListener('error', () =>
			reject(transaction.error ?? new Error('The upload store could not be written.'))
		);
	});
	db.close();
}

export async function pendingUploads(): Promise<PendingIngestionUpload[]> {
	const db = await database();
	const uploads = await new Promise<PendingIngestionUpload[]>((resolve, reject) => {
		const request = db.transaction(storeName).objectStore(storeName).getAll();
		request.addEventListener('success', () => resolve(request.result as PendingIngestionUpload[]));
		request.addEventListener('error', () =>
			reject(request.error ?? new Error('The upload store could not be read.'))
		);
	});
	db.close();
	return uploads;
}

export async function removePendingUpload(key: string): Promise<void> {
	const db = await database();
	await new Promise<void>((resolve, reject) => {
		const transaction = db.transaction(storeName, 'readwrite');
		transaction.objectStore(storeName).delete(key);
		transaction.addEventListener('complete', () => resolve());
		transaction.addEventListener('error', () =>
			reject(transaction.error ?? new Error('The upload store could not be written.'))
		);
	});
	db.close();
}
