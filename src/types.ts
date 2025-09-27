import { JsonPrimitive } from "type-fest";

export type Reference = { $r: string };
export type Value = { $v: JsonPrimitive };
export type Result = Reference | Value;

export type MappedObject = Record<string, Result>;
export type MappedArray = Result[];

export type Mapped = MappedArray | MappedObject | string;
