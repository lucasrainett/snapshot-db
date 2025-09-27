import { JsonArray, JsonObject, JsonPrimitive, JsonValue } from "type-fest";
import {
	isJsonArray,
	isJsonObject,
	isJsonPrimitive,
	mapObject,
} from "./util";
import type {
	Mapped,
	MappedArray,
	MappedObject,
	Reference,
	Result,
	Value,
} from "./types";
import hash from "object-hash";


export const indexJsonValue = <T extends JsonValue>(
	data: T,
): [Result, Record<string, Mapped>] => {
	if (isJsonObject(data)) {
		return indexJsonObject(data);
	} else if (isJsonArray(data)) {
		return indexJsonArray(data);
	} else if (isJsonPrimitive(data)) {
		return indexJsonPrimitive(data);
	} else {
		throw new Error("unsupported data type " + typeof data);
	}
};

const indexJsonObject = <T extends JsonObject>(
	data: T,
): [Reference, Record<string, Mapped>] => {
	const indexResult = mapObject(data, indexJsonValue);

	const mapped: MappedObject = mapObject(indexResult, ([r]) => r);
	const id = hash(mapped, {algorithm: "sha3-256", encoding: "hex"});
	const operations = Object.values(indexResult).reduce(
		(final, [_, r]) => ({ ...final, ...r }),
		{ [id]: mapped } as Record<string, Mapped>,
	);

	return [
		{ $r: id },
		operations
	];
};

const indexJsonArray = <T extends JsonArray>(
	data: T,
): [Reference, Record<string, Mapped>] => {
	const indexResult = data.map(indexJsonValue);

	const mapped: MappedArray = indexResult.map(([r]) => r);
	const id = hash(mapped, {algorithm: "sha3-256", encoding: "hex"});

	let operations = indexResult.reduce((final, [_, r]) => ({ ...final, ...r }), {
		[id]: mapped,
	} as Record<string, Mapped>);

	return [
		{ $r: id },
		operations,
	];
};

const indexJsonPrimitive = <T extends JsonPrimitive>(
	value: T,
): [Result, Record<string, Mapped>] => {
	if(typeof value === "string" && value.length > 64) {
		const id = hash(value, {algorithm: "sha3-256", encoding: "hex"});
		return [{ $r: id }, {[id]: value} as Record<string, Mapped>];
	}
	return [{ $v: value }, {} as Record<string, Mapped>];
};

