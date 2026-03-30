import type { PathSegment } from "./types";

const PROXY_BRAND = Symbol("DataPathProxy");

type ProxyMeta = {
	storeId: string;
	segments: PathSegment[];
};

export function createPathProxy<T>(
	storeId: string,
	segments: PathSegment[] = [],
): T {
	const meta: ProxyMeta = { storeId, segments };

	return new Proxy(Object.create(null), {
		get(_target, prop) {
			if (prop === PROXY_BRAND) {
				return meta;
			}

			const segment: PathSegment =
				typeof prop === "string" && /^\d+$/.test(prop)
					? parseInt(prop)
					: String(prop);

			return createPathProxy<unknown>(storeId, [...segments, segment]);
		},

		set() {
			throw new Error(
				"Cannot directly assign to path proxy. Use set() instead.",
			);
		},
	}) as T;
}

export function isPathProxy(value: unknown): boolean {
	if (value === null || value === undefined || typeof value !== "object") {
		return false;
	}
	try {
		return (value as Record<symbol, unknown>)[PROXY_BRAND] !== undefined;
	} catch {
		return false;
	}
}

export function getMeta(proxy: unknown): ProxyMeta {
	if (!isPathProxy(proxy)) {
		throw new Error("Value is not a path proxy");
	}
	return (proxy as Record<symbol, ProxyMeta>)[PROXY_BRAND];
}
