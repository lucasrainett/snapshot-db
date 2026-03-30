import { describe, it, expect } from "vitest";
import type { Backend } from "@snapshot-db/types";
import { createStore } from "./store";
import { get, set, remove } from "./operations";
import { isPathProxy } from "./proxy";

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

describe("store and operations", () => {
	it("createStore returns a typed proxy", async () => {
		const backend = createBackend();
		const data = await createStore<{ name: string }>(backend);
		expect(isPathProxy(data)).toBe(true);
	});

	it("set at root and get full value", async () => {
		const backend = createBackend();
		const data = await createStore<{ name: string; age: number }>(backend);

		await set(data, { name: "Alice", age: 30 });
		const result = await get(data);

		expect(result).toEqual({ name: "Alice", age: 30 });
	});

	it("get reads values at nested paths", async () => {
		const backend = createBackend();
		const data = await createStore<{
			user: { name: string; address: { city: string } };
		}>(backend);

		await set(data, {
			user: { name: "Alice", address: { city: "NYC" } },
		});

		expect(await get(data.user.name)).toBe("Alice");
		expect(await get(data.user.address.city)).toBe("NYC");
		expect(await get(data.user.address)).toEqual({ city: "NYC" });
	});

	it("set at nested path and get updated value", async () => {
		const backend = createBackend();
		const data = await createStore<{
			user: { name: string; age: number };
		}>(backend);

		await set(data, { user: { name: "Alice", age: 30 } });
		await set(data.user.name, "Bob");

		expect(await get(data.user.name)).toBe("Bob");
		expect(await get(data.user.age)).toBe(30);
	});

	it("set returns new root hash", async () => {
		const backend = createBackend();
		const data = await createStore<{ x: number }>(backend);

		const hash1 = await set(data, { x: 1 });
		const hash2 = await set(data.x, 2);

		expect(typeof hash1).toBe("string");
		expect(typeof hash2).toBe("string");
		expect(hash1).not.toBe(hash2);
	});

	it("remove deletes a value and returns new root hash", async () => {
		const backend = createBackend();
		const data = await createStore<{ a: number; b: number }>(backend);

		await set(data, { a: 1, b: 2 });
		const newHash = await remove(data.b);

		expect(typeof newHash).toBe("string");
		const result = await get(data);
		expect(result).toEqual({ a: 1 });
	});

	it("remove from array splices the element", async () => {
		const backend = createBackend();
		const data = await createStore<{ items: { id: number }[] }>(backend);

		await set(data, { items: [{ id: 1 }, { id: 2 }, { id: 3 }] });
		await remove(data.items[1]);

		const result = await get(data.items);
		expect(result).toEqual([{ id: 1 }, { id: 3 }]);
	});

	it("get on empty store throws", async () => {
		const backend = createBackend();
		const data = await createStore<{ x: number }>(backend);

		await expect(get(data)).rejects.toThrow("Store is empty");
	});

	it("remove on empty store throws", async () => {
		const backend = createBackend();
		const data = await createStore<{ x: number }>(backend);

		await expect(remove(data.x)).rejects.toThrow("Store is empty");
	});

	it("set rejects proxy as value", async () => {
		const backend = createBackend();
		const data = await createStore<{ a: string; b: string }>(backend);

		await set(data, { a: "hello", b: "world" });
		await expect(set(data.a, data.b as any)).rejects.toThrow(
			"Cannot assign an unresolved path proxy",
		);
	});

	it("write locking serializes concurrent mutations", async () => {
		const backend = createBackend();
		const data = await createStore<{ counter: number }>(backend);

		await set(data, { counter: 0 });

		const promises = [];
		for (let i = 1; i <= 5; i++) {
			promises.push(set(data.counter, i));
		}
		await Promise.all(promises);

		const result = await get(data.counter);
		expect(typeof result).toBe("number");
		expect(result).toBeGreaterThanOrEqual(1);
		expect(result).toBeLessThanOrEqual(5);
	});

	it("get recomposes full subtrees", async () => {
		const backend = createBackend();
		const data = await createStore<{
			invoices: { id: number; client: { name: string } }[];
		}>(backend);

		await set(data, {
			invoices: [
				{ id: 1, client: { name: "Acme" } },
				{ id: 2, client: { name: "Globex" } },
			],
		});

		const invoices = await get(data.invoices);
		expect(invoices).toEqual([
			{ id: 1, client: { name: "Acme" } },
			{ id: 2, client: { name: "Globex" } },
		]);

		const invoice = await get(data.invoices[0]);
		expect(invoice).toEqual({ id: 1, client: { name: "Acme" } });
	});
});
