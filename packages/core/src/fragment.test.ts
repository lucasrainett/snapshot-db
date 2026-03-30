import { describe, it, expect } from "vitest";
import type { Backend } from "@snapshot-db/types";

const createBackend = (): Backend => {
	const store = new Map<string, Uint8Array>();
	return {
		put: async (hash, data) => {
			store.set(hash, data);
		},
		get: async (hash) => store.get(hash) ?? null,
		has: async (hash) => store.has(hash),
	};
};
import {
	decompose,
	recompose,
	resolvePath,
	setAtPath,
	removeAtPath,
	storeFragments,
} from "./fragment";
import { computeHash } from "./hash";

describe("fragment", () => {
	it("decompose/recompose roundtrip for objects", async () => {
		const backend = createBackend();
		const original = { name: "Alice", age: 30, active: true };
		const [ref, fragments] = decompose(original);

		await storeFragments(fragments, backend);

		const result = await recompose(ref, backend);
		expect(result).toEqual(original);
	});

	it("decompose/recompose roundtrip for nested objects", async () => {
		const backend = createBackend();
		const original = {
			user: { name: "Bob", address: { city: "NYC", zip: "10001" } },
			status: "active",
		};
		const [ref, fragments] = decompose(original);

		await storeFragments(fragments, backend);

		const result = await recompose(ref, backend);
		expect(result).toEqual(original);
	});

	it("decompose/recompose roundtrip for arrays", async () => {
		const backend = createBackend();
		const original = [
			{ id: 1, name: "Alice" },
			{ id: 2, name: "Bob" },
		];
		const [ref, fragments] = decompose(original);

		await storeFragments(fragments, backend);

		const result = await recompose(ref, backend);
		expect(result).toEqual(original);
	});

	it("splits objects into separate fragments", () => {
		const data = { client: { name: "Acme" }, total: 500 };
		const [ref, fragments] = decompose(data);

		expect("$r" in ref).toBe(true);
		expect(Object.keys(fragments).length).toBeGreaterThanOrEqual(2);
	});

	it("inlines primitives", () => {
		const data = { name: "Alice", age: 30, active: true, empty: null };
		const [ref, fragments] = decompose(data);

		expect("$r" in ref).toBe(true);
		const rootHash = (ref as { $r: string }).$r;
		const root = fragments[rootHash] as Record<string, { $v: unknown }>;

		expect(root["name"]).toEqual({ $v: "Alice" });
		expect(root["age"]).toEqual({ $v: 30 });
		expect(root["active"]).toEqual({ $v: true });
		expect(root["empty"]).toEqual({ $v: null });
	});

	it("inlines small primitive arrays", () => {
		const data = { tags: ["urgent", "q1"], count: 5 };
		const [ref, fragments] = decompose(data);

		const rootHash = (ref as { $r: string }).$r;
		const root = fragments[rootHash] as Record<string, unknown>;

		expect(root["tags"]).toEqual({ $v: ["urgent", "q1"] });
	});

	it("hashes long strings as references", () => {
		const longString = "a".repeat(100);
		const data = { description: longString };
		const [ref, fragments] = decompose(data);

		const rootHash = (ref as { $r: string }).$r;
		const root = fragments[rootHash] as Record<string, unknown>;

		expect(root["description"]).toHaveProperty("$r");
	});

	it("canonical JSON sorting produces deterministic hashes", () => {
		const data1 = { z: 1, a: 2, m: 3 };
		const data2 = { a: 2, m: 3, z: 1 };

		const [ref1] = decompose(data1);
		const [ref2] = decompose(data2);

		expect(ref1).toEqual(ref2);
	});

	it("resolves path through nested references", async () => {
		const backend = createBackend();
		const data = {
			user: { name: "Alice", address: { city: "NYC" } },
		};
		const [ref, fragments] = decompose(data);
		await storeFragments(fragments, backend);

		const rootHash = (ref as { $r: string }).$r;
		const result = await resolvePath(
			rootHash,
			["user", "address", "city"],
			backend,
		);

		expect(result).toEqual({ $v: "NYC" });
	});

	it("structural sharing on set — only path-to-root fragments change", async () => {
		const backend = createBackend();
		const data = {
			a: { x: 1 },
			b: { y: 2 },
		};
		const [ref, fragments] = decompose(data);
		await storeFragments(fragments, backend);
		const rootHash = (ref as { $r: string }).$r;

		const rootFragment = fragments[rootHash] as Record<
			string,
			{ $r: string }
		>;
		const bHashBefore = rootFragment["b"].$r;

		const [newRootHash, newFragments] = await setAtPath(
			rootHash,
			["a", "x"],
			99,
			backend,
		);
		await storeFragments(newFragments, backend);

		expect(newRootHash).not.toBe(rootHash);

		const newRootData = await backend.get(newRootHash);
		const newRoot = JSON.parse(
			new TextDecoder().decode(newRootData!),
		) as Record<string, { $r: string }>;
		expect(newRoot["b"].$r).toBe(bHashBefore);
	});

	it("structural sharing on remove", async () => {
		const backend = createBackend();
		const data = {
			a: { x: 1 },
			b: { y: 2 },
		};
		const [ref, fragments] = decompose(data);
		await storeFragments(fragments, backend);
		const rootHash = (ref as { $r: string }).$r;

		const [newRootHash, newFragments] = await removeAtPath(
			rootHash,
			["a"],
			backend,
		);
		await storeFragments(newFragments, backend);

		expect(newRootHash).not.toBe(rootHash);

		const result = await recompose({ $r: newRootHash }, backend);
		expect(result).toEqual({ b: { y: 2 } });
	});

	it("deduplication — identical content produces same hash", () => {
		const data1 = { name: "Alice", age: 30 };
		const data2 = { name: "Alice", age: 30 };

		const [ref1] = decompose(data1);
		const [ref2] = decompose(data2);

		expect(ref1).toEqual(ref2);
	});

	it("deduplication — identical nested objects stored once", async () => {
		const backend = createBackend();
		const data = {
			a: { name: "same" },
			b: { name: "same" },
		};
		const [, fragments] = decompose(data);
		await storeFragments(fragments, backend);

		const hash = computeHash({ name: { $v: "same" } });
		expect(await backend.has(hash)).toBe(true);
	});
});
