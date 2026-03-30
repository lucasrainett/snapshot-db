export type Backend = {
	put(hash: string, data: Uint8Array): Promise<void>;
	get(hash: string): Promise<Uint8Array | null>;
	has(hash: string): Promise<boolean>;
};

export type BackendFactory = (...args: any[]) => Backend;
