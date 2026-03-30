import type { Backend } from "@snapshot-db/types";
import type { DataPath, StoreState } from "./types";
import { createPathProxy } from "./proxy";

let storeCounter = 0;

const storeRegistry = new Map<string, StoreState>();

export async function createStore<T>(backend: Backend): Promise<DataPath<T>> {
	const storeId = `store_${++storeCounter}`;

	const state: StoreState = {
		backend,
		rootHash: null,
		storeId,
	};

	storeRegistry.set(storeId, state);

	return createPathProxy<DataPath<T>>(storeId);
}

export function getStoreState(storeId: string): StoreState {
	const state = storeRegistry.get(storeId);
	if (!state) {
		throw new Error(`Store not found: ${storeId}`);
	}
	return state;
}
