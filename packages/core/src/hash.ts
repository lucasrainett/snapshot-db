import objectHash from "object-hash";
import type { Mapped } from "./types";

export function computeHash(data: Mapped): string {
	return objectHash(data as objectHash.NotUndefined, {
		algorithm: "sha3-256",
		encoding: "hex",
	});
}

export function canonicalJson(data: unknown): string {
	return JSON.stringify(data, Object.keys(data as object).sort());
}

export function encode(json: string): Uint8Array {
	return new TextEncoder().encode(json);
}

export function decode(data: Uint8Array): string {
	return new TextDecoder().decode(data);
}
