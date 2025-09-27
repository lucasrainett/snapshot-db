import { indexJsonValue } from "./lib";

//https://sample.json-format.com/
import data from "./employees-10-level_1MB.json";

const [ref, operations] = indexJsonValue(data);

console.log(ref);
console.log(operations);
console.log(Object.keys(operations).length);
