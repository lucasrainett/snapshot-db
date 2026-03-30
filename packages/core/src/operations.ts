import type { JsonValue } from "type-fest";
import { lockFactory } from "universal-lock";
import { createBackend as createMemoryLockBackend } from "@universal-lock/memory";
import { getMeta, isPathProxy } from "./proxy";
import { getStoreState } from "./store";
import {
	decompose,
	recompose,
	resolvePath,
	setAtPath,
	removeAtPath,
	storeFragments,
} from "./fragment";
const lock = lockFactory(createMemoryLockBackend());

export async function get<T>(path: unknown): Promise<T> {
	if (!isPathProxy(path)) {
		throw new Error(
			"Expected a path proxy. Use createStore() to create one.",
		);
	}

	const { storeId, segments } = getMeta(path);
	const state = getStoreState(storeId);

	if (state.rootHash === null) {
		throw new Error("Store is empty. Use set() to add data first.");
	}

	const ref =
		segments.length === 0
			? { $r: state.rootHash }
			: await resolvePath(state.rootHash, segments, state.backend);

	return (await recompose(ref, state.backend)) as T;
}

export async function set<T>(path: unknown, value: T): Promise<string> {
	if (!isPathProxy(path)) {
		throw new Error(
			"Expected a path proxy. Use createStore() to create one.",
		);
	}

	if (isPathProxy(value)) {
		throw new Error(
			"Cannot assign an unresolved path proxy. Did you forget to await get()?",
		);
	}

	const { storeId, segments } = getMeta(path);
	const state = getStoreState(storeId);

	const release = await lock.acquire(`store_${storeId}`);
	try {
		let newRootHash: string;
		let fragments: Record<string, unknown>;

		if (state.rootHash === null || segments.length === 0) {
			const [ref, newFragments] = decompose(
				value as unknown as JsonValue,
			);
			if (!("$r" in ref)) {
				throw new Error("Cannot set root to inline primitive");
			}
			newRootHash = ref.$r;
			fragments = newFragments;
		} else {
			const [hash, newFragments] = await setAtPath(
				state.rootHash,
				segments,
				value as unknown as JsonValue,
				state.backend,
			);
			newRootHash = hash;
			fragments = newFragments;
		}

		await storeFragments(fragments as Record<string, any>, state.backend);
		state.rootHash = newRootHash;

		return newRootHash;
	} finally {
		await release();
	}
}

export async function remove(path: unknown): Promise<string> {
	if (!isPathProxy(path)) {
		throw new Error(
			"Expected a path proxy. Use createStore() to create one.",
		);
	}

	const { storeId, segments } = getMeta(path);
	const state = getStoreState(storeId);

	if (state.rootHash === null) {
		throw new Error("Store is empty. Nothing to remove.");
	}

	if (segments.length === 0) {
		throw new Error("Cannot remove root. Use set() to replace it.");
	}

	const release = await lock.acquire(`store_${storeId}`);
	try {
		const [newRootHash, fragments] = await removeAtPath(
			state.rootHash,
			segments,
			state.backend,
		);

		await storeFragments(fragments, state.backend);
		state.rootHash = newRootHash;

		return newRootHash;
	} finally {
		await release();
	}
}
