# SnapshotDB

A TypeScript library that implements a content-addressable JSON storage engine with Merkle tree structural sharing. It decomposes arbitrary JSON structures into immutable, hash-named fragments and provides typed proxy-based navigation with a minimal API surface.

SnapshotDB is an **append-only audit database** where data is never deleted, every mutation produces a new root hash representing a complete snapshot of state, and historical states are always recoverable. It follows the same architectural principles as Git (content-addressable blobs + structural sharing) but applied to JSON data with a developer-friendly typed API.

## Core Value Proposition

An improvement over Firebase's developer experience, Git's data model, optional storage backends, full TypeScript type safety, and an immutable audit trail.

## Target Use Cases

- Audit databases requiring tamper-evident, versioned data storage
- Systems needing full state reconstruction at any historical point
- Optional backend data storage (cloud, local, browser)

---

## How It Works

SnapshotDB decomposes JSON into a Merkle tree of content-addressed fragments. Every object and array becomes its own fragment, named by the SHA3-256 hash of its content (via `object-hash`). Identical data produces identical hashes -- automatic deduplication. When you change one field, only the fragments along the path from that field to the root are recreated. Everything else is shared.

```mermaid
graph TD
    subgraph "Root v1"
        R1["root<br/><small>sha3-aaa</small>"]
        INV1["invoices[]<br/><small>sha3-bbb</small>"]
        S1["settings<br/><small>sha3-ccc</small>"]
        I0["invoice 0<br/><small>sha3-ddd</small>"]
        I1["invoice 1<br/><small>sha3-eee</small>"]
        C0["client<br/><small>sha3-fff</small>"]
        C1["client<br/><small>sha3-ggg</small>"]
    end

    R1 --> INV1
    R1 --> S1
    INV1 --> I0
    INV1 --> I1
    I0 --> C0
    I1 --> C1

    style R1 fill:#4a9eff,color:#fff
    style INV1 fill:#4a9eff,color:#fff
    style S1 fill:#4a9eff,color:#fff
    style I0 fill:#4a9eff,color:#fff
    style I1 fill:#4a9eff,color:#fff
    style C0 fill:#4a9eff,color:#fff
    style C1 fill:#4a9eff,color:#fff
```

When `invoice 0`'s client name changes, only three new fragments are created -- the rest are shared with the previous version:

```mermaid
graph TD
    subgraph "Root v2 — after changing invoice 0 client name"
        R2["root v2<br/><small>sha3-hhh</small>"]
        INV2["invoices[] v2<br/><small>sha3-iii</small>"]
        I0v2["invoice 0 v2<br/><small>sha3-jjj</small>"]
        C0v2["client v2<br/><small>sha3-kkk</small>"]
    end

    subgraph "Shared fragments — unchanged"
        S1s["settings<br/><small>sha3-ccc</small>"]
        I1s["invoice 1<br/><small>sha3-eee</small>"]
        C1s["client<br/><small>sha3-ggg</small>"]
    end

    R2 --> INV2
    R2 --> S1s
    INV2 --> I0v2
    INV2 --> I1s
    I0v2 --> C0v2
    I1s --> C1s

    style R2 fill:#e85d04,color:#fff
    style INV2 fill:#e85d04,color:#fff
    style I0v2 fill:#e85d04,color:#fff
    style C0v2 fill:#e85d04,color:#fff
    style S1s fill:#4a9eff,color:#fff
    style I1s fill:#4a9eff,color:#fff
    style C1s fill:#4a9eff,color:#fff
```

Both root hashes remain valid forever. You can reconstruct the complete state at any point in time.

---

## Quick Start

```typescript
import { createStore, get, set, remove } from "snapshot-db";
import { createBackend } from "@snapshot-db/memory";

// Define your schema
interface Client {
	id: number;
	name: string;
	country: string;
}

interface Invoice {
	id: number;
	status: string;
	amount: number;
	client: Client;
	tags: string[];
}

interface Data {
	invoices: Invoice[];
	settings: { currency: string; taxRate: number };
}

// Create a store
const backend = createBackend();
const data = await createStore<Data>(backend);

// Read — navigate with full autocomplete, resolve with get()
const name = await get(data.invoices[0].client.name); // "Acme Corp"
const invoice = await get(data.invoices[1]); // full Invoice object
const currency = await get(data.settings.currency); // "USD"

// Write — returns new root hash
await set(data.invoices[0].client.name, "New Corp");
await set(data.settings.currency, "EUR");

// Delete
await remove(data.invoices[1]);
```

---

## API

### Path Proxies -- Zero I/O Navigation

Property access builds a path. No data is fetched until you call `get`, `set`, or `remove`:

```typescript
// These are instant — just building path metadata:
data.invoices; // path: ["invoices"]
data.invoices[34]; // path: ["invoices", 34]
data.invoices[34].client; // path: ["invoices", 34, "client"]
data.invoices[34].client.name; // path: ["invoices", 34, "client", "name"]

// I/O only happens here:
const name = await get(data.invoices[34].client.name);
```

TypeScript knows the type at every level. `data.invoices[34].client.name` is typed as `DataPath<string>`, and `await get(...)` returns `string`. Full autocomplete, full type checking.

### CRUD Operations

```typescript
createStore<T>(backend, options?)     // create or open a store
get(path)                            // read a value
set(path, value)                     // write a value, returns new root hash
remove(path)                         // delete a value, returns new root hash
```

### Write Locking

All mutations acquire a per-store lock (via `universal-lock`) to prevent concurrent writes from producing inconsistent state. Concurrent writes are serialized automatically.

---

## Fragment Storage Format

Objects and arrays containing nested structures are split into separate fragments. Primitives and small primitive arrays are inlined:

```mermaid
graph TD
    subgraph "Original JSON"
        OBJ["
            {
              id: 34,
              total: 500,
              status: 'done',
              tags: ['urgent', 'q1'],
              client: { name: 'Acme', country: 'Brazil' }
            }
        "]
    end

    subgraph "Fragment 1 — Invoice"
        F1["
            {
              'client': { '$r': 'sha3-fff...' },
              'id': 34,
              'status': 'done',
              'tags': ['urgent','q1'],
              'total': 500
            }
        "]
    end

    subgraph "Fragment 2 — Client"
        F2["
            {
              'country': 'Brazil',
              'name': 'Acme'
            }
        "]
    end

    OBJ -->|decompose| F1
    OBJ -->|decompose| F2
    F1 -->|"$r"| F2

    style OBJ fill:#4a9eff,color:#fff
    style F1 fill:#e85d04,color:#fff
    style F2 fill:#e85d04,color:#fff
```

**Split rules:**

- Objects -- always a separate fragment
- Arrays of objects -- separate fragment, each element is a `$r`
- Primitives (string, number, boolean, null) -- inlined in parent
- Small primitive arrays (e.g. `["urgent", "q1"]`) -- inlined in parent
- Large primitive arrays -- split based on configurable byte threshold (`splitThreshold`, default 1024 bytes)

**Keys are sorted** for deterministic hashing. `{ total: 500, id: 34 }` and `{ id: 34, total: 500 }` produce the same canonical JSON and the same hash.

### Root Hash as Audit Trail

The entire state history collapses to a list of root hashes: `[rootHash_v1, rootHash_v2, ...]`. Each root hash is a fully reconstructable pointer to the complete state at that moment. Any fragment reachable from any root in the list is live data.

Tamper evidence is inherent: if anyone modifies a fragment, every root hash that depends on it becomes unverifiable.

---

## Pluggable Backends

Backends are factory functions that return a `Backend` object with three methods:

```typescript
type Backend = {
	put(hash: string, data: Uint8Array): Promise<void>;
	get(hash: string): Promise<Uint8Array | null>;
	has(hash: string): Promise<boolean>;
};
```

```typescript
import { createBackend } from "@snapshot-db/memory";
const backend = createBackend();

import { createBackend } from "@snapshot-db/filesystem";
const backend = createBackend("/path/to/data");
```

```mermaid
graph TD
    subgraph "snapshot-db core"
        CORE["Decompose / Recompose<br/>Path Resolution<br/>Structural Sharing"]
    end

    subgraph "Backend interface"
        CS["put() / get() / has()"]
    end

    subgraph "Backend packages"
        MEM["@snapshot-db/memory<br/><small>Map&lt;string, Uint8Array&gt;</small>"]
        FS["@snapshot-db/filesystem<br/><small>{basePath}/{hash}</small>"]
        ANY["Your backend<br/><small>implement 3 methods</small>"]
    end

    CORE --> CS
    CS --> MEM
    CS --> FS
    CS --> ANY

    style CORE fill:#4a9eff,color:#fff
    style CS fill:#e85d04,color:#fff
    style MEM fill:#2d6a4f,color:#fff
    style FS fill:#2d6a4f,color:#fff
    style ANY fill:#6c757d,color:#fff
```

**Available backends:**

| Package                   | Description                 |
| ------------------------- | --------------------------- |
| `@snapshot-db/memory`     | In-memory `Map` for testing |
| `@snapshot-db/filesystem` | Hash-named files on disk    |

---

## Architecture Overview

```mermaid
graph TB
    subgraph "User Code"
        TS["TypeScript Interface<br/><small>interface Data { invoices: Invoice[] }</small>"]
        API["API calls<br/><small>get() / set() / remove()</small>"]
    end

    subgraph "Path Proxy Layer"
        PP["Proxy Builder<br/><small>data.invoices[34].client.name<br/>→ segments: ['invoices', 34, 'client', 'name']</small>"]
    end

    subgraph "Operations Layer"
        RES["Path Resolver<br/><small>follow $r chain through fragments</small>"]
        MUT["Mutation Engine<br/><small>structural sharing on write</small>"]
        LOCK["Write Lock<br/><small>serializes concurrent mutations</small>"]
    end

    subgraph "Fragment Layer"
        DEC["Decompose<br/><small>JSON → hash-named fragments</small>"]
        REC["Recompose<br/><small>fragments → JSON</small>"]
        HASH["SHA3-256<br/><small>canonical JSON hashing</small>"]
    end

    subgraph "Storage Layer"
        CS["Backend interface<br/><small>put() / get() / has()</small>"]
        BE["Backend packages<br/><small>@snapshot-db/memory<br/>@snapshot-db/filesystem</small>"]
    end

    TS --> PP --> API
    API --> RES
    API --> MUT
    MUT --> LOCK
    RES --> REC
    MUT --> DEC
    DEC --> HASH
    REC --> CS
    DEC --> CS
    CS --> BE

    style TS fill:#6c757d,color:#fff
    style PP fill:#4a9eff,color:#fff
    style RES fill:#7b2cbf,color:#fff
    style MUT fill:#e85d04,color:#fff
    style HASH fill:#d00000,color:#fff
    style CS fill:#e85d04,color:#fff
```

---

## Comparison with Existing Systems

```mermaid
graph LR
    subgraph "snapshot-db combines"
        GIT["Git<br/><small>content-addressing<br/>structural sharing<br/>Merkle trees</small>"]
        FB["Firebase<br/><small>get/set/remove API<br/>real-time feel<br/>path navigation</small>"]
        IM["Immutable.js<br/><small>persistent data<br/>structural sharing<br/>in-memory efficiency</small>"]
        DAT["Datomic<br/><small>immutable history<br/>time-travel queries<br/>append-only</small>"]
    end

    GIT --> HS["snapshot-db"]
    FB --> HS
    IM --> HS
    DAT --> HS

    style HS fill:#4a9eff,color:#fff
    style GIT fill:#e85d04,color:#fff
    style FB fill:#2d6a4f,color:#fff
    style IM fill:#7b2cbf,color:#fff
    style DAT fill:#d00000,color:#fff
```

| Feature            | snapshot-db        | Git         | Firebase     | Datomic     | IPFS      |
| ------------------ | ------------------ | ----------- | ------------ | ----------- | --------- |
| Content-addressed  | SHA3-256           | SHA3-256    | --           | --          | CID       |
| Structural sharing | yes                | yes         | --           | yes         | yes       |
| Typed navigation   | TypeScript proxies | --          | string paths | --          | --        |
| Pluggable backend  | any                | filesystem  | Google Cloud | proprietary | yes       |
| Time-travel        | any root hash      | any commit  | --           | yes         | any CID   |
| Audit trail        | inherent           | commit log  | --           | inherent    | inherent  |
| Deduplication      | automatic          | automatic   | --           | partial     | automatic |
| JSON-native        | yes                | files/diffs | yes          | datoms      | DAG-CBOR  |

---

## Packages

| Package               | npm name                  | Description                                                   |
| --------------------- | ------------------------- | ------------------------------------------------------------- |
| `packages/types`      | `@snapshot-db/types`      | `Backend` and `BackendFactory` type definitions               |
| `packages/core`       | `snapshot-db`             | Core library (decompose, recompose, proxy, operations, store) |
| `packages/memory`     | `@snapshot-db/memory`     | In-memory backend                                             |
| `packages/filesystem` | `@snapshot-db/filesystem` | Filesystem backend                                            |

## Technology Stack

- **Structure:** pnpm monorepo
- **Language:** TypeScript (strict mode, ES2020 target)
- **Build:** tsup (ESM + CJS + IIFE)
- **Test:** Vitest with v8 coverage
- **Lint:** ESLint + typescript-eslint
- **Format:** Prettier + Husky + lint-staged
- **CI/CD:** GitHub Actions (CI on PRs, auto-publish to npm on merge to master)
- **Runtime deps:** `object-hash`, `universal-lock`

---

## Future Roadmap

The following features are planned but not yet implemented:

### API Extensions

- `apply(path, fn)` -- mutate a value via function
- `batchGet(...paths)` -- parallel resolution of multiple paths
- `transaction(store, fn)` -- atomic batch mutations with rollback
- `getRootHash(path)` / `atRootHash(path, hash)` -- time travel to historical states
- Reopening a store from a saved root hash (`createStore(backend, { rootHash })`)
- Cursor-based pagination with `{ first, after, before, last }`
- Optional `putMany`/`getMany` batch operations on ContentStore for network backends

### Safety Guards

- Proxy assignment detection (throw if proxy passed as value to `set`)
- `AssertJson<T>` compile-time validation for non-serializable types
- Branded `DataPath`/`IndexPath` types to prevent invalid operations

### Index System

Indexes as memoized computations cached by content hash. No registration, no maintenance. Index types include: exact, range, prefix, suffix, exists, count, sum, min, max, distinct, sorted, reverse, compound, unique, temporal, trigram, and fulltext. Indexes compose -- an index of an index narrows the dataset, each step independently cached.

### Additional Backends

- S3 (cloud storage)
- IndexedDB (browser)
- localStorage (small browser datasets)
- Redis (cache layer)
- WatchableStore interface for push-based change notifications

### Compression

- zstd compression with shared dictionaries for efficient small fragment storage
- Folder-based dictionary management
- Schema separation (store field names separately from values)
- Delta compression for arrays

### Streaming Ingestion

- `@streamparser/json` integration for multi-TB JSON files that can't fit in memory

---

## Design Decisions

### Why `get()`/`set()` Instead of Immer?

The Immer pattern (mutation callbacks with proxy recording) has a fundamental problem: `+=` silently corrupts data. `draft.balance += 100` desugars to a synchronous read + write, but reads from a fragmented store are async. The result is `"[object Promise]100"` or `NaN` -- no error, just corrupt data. Explicit functions make every I/O boundary visible.

### Why JSON Index Configs Instead of Functions?

`inv => inv.category` is a black box -- it can't be hashed deterministically, and its implementation might change between library versions. JSON configs like `{ field: "category", type: "exact" }` are data: hashable, storable, versionable, stable forever.

### Why Inline Primitives?

The SHA3-256 hash of a 4-byte string `"done"` is 64 hex characters. Storing it as a separate file means the pointer is 16x larger than the data. Deduplication only pays off on larger values, which are almost always objects or arrays.

---

## License

MIT
