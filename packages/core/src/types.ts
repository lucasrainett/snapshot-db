import type { JsonPrimitive } from "type-fest";
import type { Backend } from "@snapshot-db/types";

export type Reference = { $r: string };
export type Value = { $v: JsonPrimitive };
export type Result = Reference | Value;

export type MappedObject = Record<string, Result>;
export type MappedArray = Result[];

export type Mapped = MappedArray | MappedObject | string;

export type PathSegment = string | number;

export type DataPath<T> = {
	readonly __brand: "DataPath";
	readonly __type: T;
} & (T extends (infer U)[]
	? { [index: number]: DataPath<U> }
	: T extends object
		? { [K in keyof T]: DataPath<T[K]> }
		: unknown);

export type StoreState = {
	backend: Backend;
	rootHash: string | null;
	storeId: string;
};
