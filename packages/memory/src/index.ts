import type { Backend, BackendFactory } from "@snapshot-db/types";

export const createBackend: BackendFactory = (): Backend => {
	const store = new Map<string, Uint8Array>();

	const put = async (hash: string, data: Uint8Array): Promise<void> => {
		store.set(hash, data);
	};

	const get = async (hash: string): Promise<Uint8Array | null> => {
		return store.get(hash) ?? null;
	};

	const has = async (hash: string): Promise<boolean> => {
		return store.has(hash);
	};

	return { put, get, has };
};
