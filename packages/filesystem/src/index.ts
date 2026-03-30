import { readFile, writeFile, access, mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { Backend, BackendFactory } from "@snapshot-db/types";

export const createBackend: BackendFactory = (basePath: string): Backend => {
	const ensureDirPromise = (async () => {
		await mkdir(basePath, { recursive: true });
	})();

	const put = async (hash: string, data: Uint8Array): Promise<void> => {
		await ensureDirPromise;
		await writeFile(join(basePath, hash), data);
	};

	const get = async (hash: string): Promise<Uint8Array | null> => {
		await ensureDirPromise;
		try {
			const buffer = await readFile(join(basePath, hash));
			return new Uint8Array(
				buffer.buffer,
				buffer.byteOffset,
				buffer.byteLength,
			);
		} catch {
			return null;
		}
	};

	const has = async (hash: string): Promise<boolean> => {
		await ensureDirPromise;
		try {
			await access(join(basePath, hash));
			return true;
		} catch {
			return false;
		}
	};

	return { put, get, has };
};
