import { JsonObject, JsonValue, JsonArray, JsonPrimitive } from "type-fest";

export function isJsonObject(value: JsonValue): value is JsonObject {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isJsonArray(value: JsonValue): value is JsonArray {
	return Array.isArray(value);
}

export function isJsonPrimitive(value: JsonValue): value is JsonPrimitive {
	if (value === null) {
		return true;
	}
	if (typeof value === "number") {
		return Number.isFinite(value);
	}
	return typeof value === "string" || typeof value === "boolean";
}

export function mapObject<const T extends Record<PropertyKey, unknown>, U>(
	obj: T,
	mapper: (value: T[keyof T], key: keyof T, index: number) => U,
): { [K in keyof T]: U } {
	const result = {} as { [K in keyof T]: U };
	let i = 0;

	for (const key in obj) {
		if (Object.prototype.hasOwnProperty.call(obj, key)) {
			// Cast key to keyof T so TypeScript knows it’s a valid key
			const k = key as keyof T;
			result[k] = mapper(obj[k], k, i);
			i++;
		}
	}

	return result;
}
