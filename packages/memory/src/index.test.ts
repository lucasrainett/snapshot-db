import { describe, it, expect } from "vitest";
import { createBackend } from "./index";

describe("memory backend", () => {
	it("put/get roundtrip", async () => {
		const backend = createBackend();
		const data = new TextEncoder().encode("hello");

		await backend.put("hash1", data);
		const result = await backend.get("hash1");

		expect(result).toEqual(data);
	});

	it("get returns null for missing key", async () => {
		const backend = createBackend();
		const result = await backend.get("nonexistent");
		expect(result).toBeNull();
	});

	it("has returns true for existing key", async () => {
		const backend = createBackend();
		await backend.put("hash1", new TextEncoder().encode("data"));

		expect(await backend.has("hash1")).toBe(true);
		expect(await backend.has("hash2")).toBe(false);
	});
});
