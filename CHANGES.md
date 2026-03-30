# Changes needed to reach target project

## 1. Monorepo setup

### Convert to pnpm monorepo (same structure as universal-lock)

- Update root `package.json` to be private workspace root (no library output)
- Update `pnpm-workspace.yaml` with `packages: ["packages/*"]`
- Root scripts: `build`, `clean`, `format`, `lint`, `test`, `prepare`
- Root devDeps only: eslint, prettier, husky, lint-staged, vitest, tsup, typescript, etc.
- No runtime deps at root level

### Packages to create

| Package               | npm name                  | Purpose                                                       |
| --------------------- | ------------------------- | ------------------------------------------------------------- |
| `packages/types`      | `@snapshot-db/types`      | Backend type, BackendFactory type                             |
| `packages/core`       | `snapshot-db`             | Core library (decompose, recompose, proxy, operations, store) |
| `packages/memory`     | `@snapshot-db/memory`     | In-memory backend                                             |
| `packages/filesystem` | `@snapshot-db/filesystem` | Filesystem backend                                            |

### Each package gets

- Own `package.json` (name, version, exports, files, scripts: build/clean)
- Own `tsup.config.ts` (ESM + CJS + IIFE, dts, sourcemap, target es2020)
- Source in `src/index.ts`
- Shared root `tsconfig.json`

---

## 2. Tooling — migrate to universal-lock stack

### Replace webpack with tsup

- Remove `webpack.config.ts`
- Remove devDeps: `webpack`, `webpack-cli`, `ts-loader`
- Add devDep: `tsup` (at root)
- Each package gets its own `tsup.config.ts`

### Replace Jest with Vitest

- Remove `jest.config.json`
- Remove devDeps: `jest`, `ts-jest`, `@types/jest`
- Add devDeps: `vitest`, `@vitest/coverage-v8` (at root)
- Root script: `"test": "vitest run --coverage"`

### Add ESLint

- Add devDeps: `eslint`, `@eslint/js`, `typescript-eslint`, `jiti` (at root)
- Create `eslint.config.ts` at root (matching universal-lock config)
- Root script: `"lint": "eslint packages/*/src"`
- Update lint-staged to include eslint

### Update TypeScript config

- Change `target` from `es2017` to `es2020`
- Change `module` from `commonjs` to `es2020`
- Change `moduleResolution` to `bundler`
- Add `esModuleInterop: true`
- Remove `outDir` (tsup handles output)

### Update pre-commit hook

- Update `.husky/pre-commit` to match universal-lock pattern (lint-staged)

### Remove unused devDeps

- Remove: `tsx`, `webpack`, `webpack-cli`, `ts-loader`, `jest`, `ts-jest`, `@types/jest`

---

## 3. Dependencies

### `packages/core` runtime deps

- `object-hash` — SHA3-256 hashing
- `universal-lock` — write locking

### `packages/core` devDeps

- `@snapshot-db/types` — `workspace:*`

### `packages/memory` devDeps

- `@snapshot-db/types` — `workspace:*`

### `packages/filesystem` devDeps

- `@snapshot-db/types` — `workspace:*`

### `packages/types` — no deps

### move type-fest to devDep

- Currently used for `JsonValue`, `JsonObject`, `JsonArray`, `JsonPrimitive` types
- Keep as devDep if only used for types

---

## 4. Source code — `packages/types`

### Create `packages/types/src/index.ts`

- `Backend` type: `{ put(hash, data), get(hash), has(hash) }`
- `BackendFactory` type: `(...args: any[]) => Backend`
- Follow universal-lock pattern: factory function returns plain object with methods

---

## 5. Source code — `packages/core`

### Rename and restructure `src/lib.ts` → `packages/core/src/fragment.ts`

- Current `indexJsonValue` → rename to `decompose` (matches README terminology)
- Current `indexJsonObject` / `indexJsonArray` / `indexJsonPrimitive` → internal helpers for decompose
- Add `recompose` function (resolve `$r` references back to full JSON)
- Add `resolvePath` function (follow `$r` chain for a given path segments array)
- Add `setAtPath` function (structural sharing mutation — recreate fragments along path)
- Add `removeAtPath` function (structural sharing deletion)
- Current split logic only splits objects and arrays; needs update for:
    - Small primitive arrays should be inlined (not split)
    - Configurable `splitThreshold` for large primitive arrays (default 1024 bytes)
    - Canonical JSON with sorted keys for deterministic hashing (verify current behavior)

### Move `src/types.ts` → `packages/core/src/types.ts`

- Keep `Reference` (`{ $r: string }`) and `Value` (`{ $v: JsonPrimitive }`)
- Keep `Result`, `MappedObject`, `MappedArray`, `Mapped`
- Add `DataPath<T>` type (branded path type for proxy navigation)
- Add `StoreState` type (internal store tracking)

### Move `src/util.ts` → `packages/core/src/util.ts`

- Keep type guards (`isJsonObject`, `isJsonArray`, `isJsonPrimitive`)
- Keep `mapObject`

### Create `packages/core/src/hash.ts`

- Wrap `object-hash` with SHA3-256 config
- Canonical JSON serialization with sorted keys
- Encode/decode helpers (JSON string ↔ Uint8Array)

### Create `packages/core/src/proxy.ts`

- `createPathProxy<T>()` — returns a Proxy that accumulates path segments on property access
- `isPathProxy(value)` — type guard to detect proxies
- `getMeta(proxy)` — extract store ID and segments from a proxy
- Proxy metadata: `__storeid`, `__segments`, `__kind` (data vs index)

### Create `packages/core/src/operations.ts`

- `get(path)` — resolve path through fragments, recompose result
- `set(path, value)` — decompose value, apply structural sharing, update root
- `remove(path)` — remove at path with structural sharing, update root
- Write lock acquisition via `universal-lock` before mutations
- Store registry (`Map<storeId, StoreState>`) for tracking root hashes per store

### Create `packages/core/src/store.ts`

- `createStore<T>(backend, options?)` — initialize store, return `DataPath<T>` proxy
- Internal store state management (backend reference, current root hash, lock)

### Create `packages/core/src/index.ts`

- Public API re-exports: `createStore`, `get`, `set`, `remove`
- Re-export `Backend`, `BackendFactory` types from `@snapshot-db/types`

---

## 6. Source code — `packages/memory`

### Create `packages/memory/src/index.ts`

- `createBackend: BackendFactory` — factory function returning a `Backend`
- Closes over a `Map<string, Uint8Array>` for private state
- Usage: `const backend = createBackend()`

---

## 7. Source code — `packages/filesystem`

### Create `packages/filesystem/src/index.ts`

- `createBackend: BackendFactory` — factory function returning a `Backend`
- Closes over `basePath` parameter for private state
- Store fragments as files: `{basePath}/{hash}`
- Use `node:fs/promises` for async file operations
- Usage: `const backend = createBackend("/path/to/data")`

---

## 8. Tests

### Replace placeholder test with real test suite (in root `tests/` or per-package)

- Fragment decompose/recompose roundtrip
- Path resolution through nested `$r` references
- Structural sharing on mutations (set changes only path-to-root fragments)
- Structural sharing on removal
- Split rules: objects split, primitives inline, small primitive arrays inline
- Canonical JSON sorting produces deterministic hashes
- `createStore` returns a typed proxy
- Proxy path accumulation (`data.a.b.c` → segments `["a", "b", "c"]`)
- `get` reads values at paths
- `get` recomposes full subtrees
- `set` writes and returns new root hash
- `remove` deletes and returns new root hash
- Write locking serializes concurrent mutations
- Memory backend put/get/has
- Filesystem backend put/get/has
- Deduplication: identical content produces same hash, stored once

### Move `src/employees-10-level_1MB.json` to test fixtures

- Demo data file, useful for integration tests

---

## 9. File structure — target

```
snapshot-db/
├── package.json              — private workspace root
├── pnpm-workspace.yaml
├── tsconfig.json
├── eslint.config.ts
├── .prettierrc.json
├── .editorconfig
├── .husky/pre-commit
├── packages/
│   ├── types/
│   │   ├── package.json      — @snapshot-db/types
│   │   ├── tsup.config.ts
│   │   └── src/
│   │       └── index.ts      — Backend, BackendFactory types
│   ├── core/
│   │   ├── package.json      — snapshot-db
│   │   ├── tsup.config.ts
│   │   └── src/
│   │       ├── index.ts      — public API re-exports
│   │       ├── types.ts      — internal type definitions
│   │       ├── hash.ts       — SHA3-256 hashing, canonical JSON
│   │       ├── util.ts       — type guards, helpers
│   │       ├── proxy.ts      — path proxy builder
│   │       ├── fragment.ts   — decompose, recompose, path resolution, mutations
│   │       ├── operations.ts — get, set, remove, write locking
│   │       └── store.ts      — createStore, store registry
│   ├── memory/
│   │   ├── package.json      — @snapshot-db/memory
│   │   ├── tsup.config.ts
│   │   └── src/
│   │       └── index.ts      — createBackend factory
│   └── filesystem/
│       ├── package.json      — @snapshot-db/filesystem
│       ├── tsup.config.ts
│       └── src/
│           └── index.ts      — createBackend factory
└── tests/
    └── basic.test.ts         — test suite
```

---

## 10. Files to delete

- `webpack.config.ts`
- `jest.config.json`
- `src/` (moved to `packages/core/src/`)
