import { describe, it, expect, afterEach } from "vitest";
import { createBackend } from "./index";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtemp, rm } from "node:fs/promises";

describe("filesystem backend", () => {
	let tempDir: string;

	afterEach(async () => {
		if (tempDir) {
			await rm(tempDir, { recursive: true });
		}
	});

	it("put/get roundtrip", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "snapshot-db-test-"));
		const backend = createBackend(tempDir);
		const data = new TextEncoder().encode("hello");

		await backend.put("hash1", data);
		const result = await backend.get("hash1");

		expect(result).toEqual(data);
	});

	it("get returns null for missing key", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "snapshot-db-test-"));
		const backend = createBackend(tempDir);

		const result = await backend.get("nonexistent");
		expect(result).toBeNull();
	});

	it("has returns true for existing key", async () => {
		tempDir = await mkdtemp(join(tmpdir(), "snapshot-db-test-"));
		const backend = createBackend(tempDir);
		await backend.put("hash1", new TextEncoder().encode("data"));

		expect(await backend.has("hash1")).toBe(true);
		expect(await backend.has("hash2")).toBe(false);
	});
});
