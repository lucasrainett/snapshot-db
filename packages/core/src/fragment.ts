import type {
	JsonArray,
	JsonObject,
	JsonPrimitive,
	JsonValue,
} from "type-fest";
import { isJsonArray, isJsonObject, isJsonPrimitive, mapObject } from "./util";
import type {
	Mapped,
	MappedArray,
	MappedObject,
	PathSegment,
	Reference,
	Result,
	Value,
} from "./types";
import { computeHash } from "./hash";
import type { Backend } from "@snapshot-db/types";
import { encode, decode } from "./hash";

// --- Decompose ---

export function decompose(data: JsonValue): [Result, Record<string, Mapped>] {
	if (isJsonObject(data)) {
		return decomposeObject(data);
	} else if (isJsonArray(data)) {
		return decomposeArray(data);
	} else if (isJsonPrimitive(data)) {
		return decomposePrimitive(data);
	} else {
		throw new Error("unsupported data type " + typeof data);
	}
}

function decomposeObject(
	data: JsonObject,
): [Reference, Record<string, Mapped>] {
	const indexResult = mapObject(data as Record<string, JsonValue>, decompose);

	const mapped: MappedObject = mapObject(indexResult, ([r]) => r);
	const id = computeHash(mapped);
	const operations = Object.values(indexResult).reduce(
		(final, [, r]) => ({ ...final, ...r }),
		{ [id]: mapped } as Record<string, Mapped>,
	);

	return [{ $r: id }, operations];
}

function decomposeArray(data: JsonArray): [Result, Record<string, Mapped>] {
	if (isPrimitiveArray(data)) {
		return decomposePrimitiveArray(data);
	}

	const indexResult = data.map(decompose);

	const mapped: MappedArray = indexResult.map(([r]) => r);
	const id = computeHash(mapped);

	const operations = indexResult.reduce(
		(final, [, r]) => ({ ...final, ...r }),
		{ [id]: mapped } as Record<string, Mapped>,
	);

	return [{ $r: id }, operations];
}

function decomposePrimitiveArray(
	data: JsonArray,
): [Reference | Value, Record<string, Mapped>] {
	const byteSize = encode(JSON.stringify(data)).length;
	if (byteSize > 1024) {
		const mapped: MappedArray = data.map((v) => ({
			$v: v as JsonPrimitive,
		}));
		const id = computeHash(mapped);
		return [{ $r: id }, { [id]: mapped }];
	}
	return [{ $v: data as unknown as JsonPrimitive }, {}];
}

function decomposePrimitive(
	value: JsonPrimitive,
): [Result, Record<string, Mapped>] {
	if (typeof value === "string" && value.length > 64) {
		const id = computeHash(value);
		return [{ $r: id }, { [id]: value } as Record<string, Mapped>];
	}
	return [{ $v: value }, {} as Record<string, Mapped>];
}

function isPrimitiveArray(data: JsonArray): boolean {
	return data.every((v) => v === null || typeof v !== "object");
}

// --- Recompose ---

export async function recompose(
	ref: Result,
	backend: Backend,
): Promise<JsonValue> {
	if ("$v" in ref) {
		return ref.$v;
	}

	const data = await backend.get(ref.$r);
	if (data === null) {
		throw new Error(`Fragment not found: ${ref.$r}`);
	}

	const mapped: Mapped = JSON.parse(decode(data));

	if (typeof mapped === "string") {
		return mapped;
	}

	if (Array.isArray(mapped)) {
		const results = await Promise.all(
			mapped.map((item) => recompose(item, backend)),
		);
		return results;
	}

	const result: Record<string, JsonValue> = {};
	for (const [key, value] of Object.entries(mapped)) {
		result[key] = await recompose(value, backend);
	}
	return result;
}

// --- Path Resolution ---

export async function resolvePath(
	rootHash: string,
	segments: PathSegment[],
	backend: Backend,
): Promise<Result> {
	let currentHash = rootHash;

	for (const segment of segments) {
		const data = await backend.get(currentHash);
		if (data === null) {
			throw new Error(`Fragment not found: ${currentHash}`);
		}

		const mapped: Mapped = JSON.parse(decode(data));

		if (typeof mapped === "string") {
			throw new Error(
				`Cannot navigate into primitive at segment: ${segment}`,
			);
		}

		let entry: Result;
		if (Array.isArray(mapped)) {
			const index =
				typeof segment === "number" ? segment : parseInt(segment);
			if (index < 0 || index >= mapped.length) {
				throw new Error(`Index out of bounds: ${segment}`);
			}
			entry = mapped[index];
		} else {
			const key = String(segment);
			if (!(key in mapped)) {
				throw new Error(`Key not found: ${segment}`);
			}
			entry = mapped[key];
		}

		if ("$v" in entry) {
			// Inline value — this should be the last segment
			return entry;
		}

		currentHash = entry.$r;
	}

	return { $r: currentHash };
}

// --- Structural Sharing Mutations ---

export async function setAtPath(
	rootHash: string,
	segments: PathSegment[],
	value: JsonValue,
	backend: Backend,
): Promise<[string, Record<string, Mapped>]> {
	const [newRef, newFragments] = decompose(value);

	if (segments.length === 0) {
		if (!("$r" in newRef)) {
			throw new Error("Cannot set root to inline primitive");
		}
		return [newRef.$r, newFragments];
	}

	return rebuildPath(rootHash, segments, 0, newRef, newFragments, backend);
}

export async function removeAtPath(
	rootHash: string,
	segments: PathSegment[],
	backend: Backend,
): Promise<[string, Record<string, Mapped>]> {
	if (segments.length === 0) {
		throw new Error("Cannot remove root");
	}

	return rebuildPathForRemoval(rootHash, segments, 0, backend);
}

async function rebuildPath(
	currentHash: string,
	segments: PathSegment[],
	depth: number,
	newRef: Result,
	newFragments: Record<string, Mapped>,
	backend: Backend,
): Promise<[string, Record<string, Mapped>]> {
	const data = await backend.get(currentHash);
	if (data === null) {
		throw new Error(`Fragment not found: ${currentHash}`);
	}

	const mapped: Mapped = JSON.parse(decode(data));
	const segment = segments[depth];
	const isLast = depth === segments.length - 1;

	if (typeof mapped === "string") {
		throw new Error(
			`Cannot navigate into primitive at segment: ${segment}`,
		);
	}

	let updated: Mapped;

	if (Array.isArray(mapped)) {
		const index = typeof segment === "number" ? segment : parseInt(segment);
		const copy = [...mapped];

		if (isLast) {
			copy[index] = newRef;
		} else {
			const child = mapped[index];
			if (!("$r" in child)) {
				throw new Error(
					`Cannot navigate into inline value at segment: ${segment}`,
				);
			}
			const [childHash, childFragments] = await rebuildPath(
				child.$r,
				segments,
				depth + 1,
				newRef,
				newFragments,
				backend,
			);
			Object.assign(newFragments, childFragments);
			copy[index] = { $r: childHash };
		}

		updated = copy;
	} else {
		const key = String(segment);
		const copy = { ...mapped };

		if (isLast) {
			copy[key] = newRef;
		} else {
			const child = mapped[key];
			if (!("$r" in child)) {
				throw new Error(
					`Cannot navigate into inline value at segment: ${segment}`,
				);
			}
			const [childHash, childFragments] = await rebuildPath(
				child.$r,
				segments,
				depth + 1,
				newRef,
				newFragments,
				backend,
			);
			Object.assign(newFragments, childFragments);
			copy[key] = { $r: childHash };
		}

		updated = copy;
	}

	const newHash = computeHash(updated);
	newFragments[newHash] = updated;
	return [newHash, newFragments];
}

async function rebuildPathForRemoval(
	currentHash: string,
	segments: PathSegment[],
	depth: number,
	backend: Backend,
): Promise<[string, Record<string, Mapped>]> {
	const data = await backend.get(currentHash);
	if (data === null) {
		throw new Error(`Fragment not found: ${currentHash}`);
	}

	const mapped: Mapped = JSON.parse(decode(data));
	const segment = segments[depth];
	const isLast = depth === segments.length - 1;

	if (typeof mapped === "string") {
		throw new Error(
			`Cannot navigate into primitive at segment: ${segment}`,
		);
	}

	const newFragments: Record<string, Mapped> = {};
	let updated: Mapped;

	if (Array.isArray(mapped)) {
		const index = typeof segment === "number" ? segment : parseInt(segment);

		if (isLast) {
			const copy = [...mapped];
			copy.splice(index, 1);
			updated = copy;
		} else {
			const child = mapped[index];
			if (!("$r" in child)) {
				throw new Error(
					`Cannot navigate into inline value at segment: ${segment}`,
				);
			}
			const [childHash, childFragments] = await rebuildPathForRemoval(
				child.$r,
				segments,
				depth + 1,
				backend,
			);
			Object.assign(newFragments, childFragments);
			const copy = [...mapped];
			copy[index] = { $r: childHash };
			updated = copy;
		}
	} else {
		const key = String(segment);

		if (isLast) {
			const copy = { ...mapped };
			delete copy[key];
			updated = copy;
		} else {
			const child = mapped[key];
			if (!("$r" in child)) {
				throw new Error(
					`Cannot navigate into inline value at segment: ${segment}`,
				);
			}
			const [childHash, childFragments] = await rebuildPathForRemoval(
				child.$r,
				segments,
				depth + 1,
				backend,
			);
			Object.assign(newFragments, childFragments);
			const copy = { ...mapped };
			copy[key] = { $r: childHash };
			updated = copy;
		}
	}

	const newHash = computeHash(updated);
	newFragments[newHash] = updated;
	return [newHash, newFragments];
}

// --- Store fragments to backend ---

export async function storeFragments(
	fragments: Record<string, Mapped>,
	backend: Backend,
): Promise<void> {
	const entries = Object.entries(fragments);
	await Promise.all(
		entries.map(([hash, data]) =>
			backend.put(hash, encode(JSON.stringify(data))),
		),
	);
}
