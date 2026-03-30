import { describe, it, expect } from "vitest";
import { createPathProxy, isPathProxy, getMeta } from "./proxy";

describe("proxy", () => {
	it("createPathProxy returns a proxy", () => {
		const proxy = createPathProxy("test-store");
		expect(isPathProxy(proxy)).toBe(true);
	});

	it("accumulates path segments", () => {
		const proxy = createPathProxy<{ a: { b: { c: string } } }>(
			"test-store",
		);
		const deep = proxy.a.b.c;

		const meta = getMeta(deep);
		expect(meta.storeId).toBe("test-store");
		expect(meta.segments).toEqual(["a", "b", "c"]);
	});

	it("handles numeric indices", () => {
		const proxy = createPathProxy<{ items: string[] }>("test-store");
		const item = proxy.items[3];

		const meta = getMeta(item);
		expect(meta.segments).toEqual(["items", 3]);
	});

	it("throws on direct assignment", () => {
		const proxy = createPathProxy<{ name: string }>("test-store");
		expect(() => {
			(proxy as any).name = "test";
		}).toThrow("Cannot directly assign to path proxy. Use set() instead.");
	});

	it("isPathProxy returns false for non-proxies", () => {
		expect(isPathProxy(null)).toBe(false);
		expect(isPathProxy(undefined)).toBe(false);
		expect(isPathProxy(42)).toBe(false);
		expect(isPathProxy("string")).toBe(false);
		expect(isPathProxy({})).toBe(false);
	});
});
