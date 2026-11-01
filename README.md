# TimeCraft TS Shared

Canonical TypeScript domain contracts for the TimeCraft platform: Zod schemas
for domain models, WebSocket envelopes, task-ledger and offline-sync
contracts, authentication and pairing payloads, and the shared SQLite DDL.
Consumed as `@timecraft/shared`.

The package is **source-direct** (no build step) and intended for sibling
checkouts inside the TimeCraft workspace; it is not published to a registry.

## Quick start

```bash
pnpm install      # workspace install
pnpm typecheck    # strict tsc --noEmit
pnpm test         # vitest suites (SQL artifact tests need python3)
```

## Using the package

Declare `"@timecraft/shared": "workspace:*"` in the consuming package and add
`../timecraft-ts-shared` to its `pnpm-workspace.yaml` so the sibling checkout
resolves. Import from the barrel only — `src/` internals are not part of the
contract:

```ts
import { EnvelopeSchema, TASK_ENDPOINTS, todayLocalDate } from "@timecraft/shared";
```

## Documentation

- [Component docs](./docs/README.md) — scope, consumer rules, and workflows
- [API reference](./docs/api-reference.md) — exported schemas, types, and helpers

## License

Licensed under the [GNU Affero General Public License v3.0](./LICENSE).

## Contributing

Code contributions are not currently accepted; suggestions, bug reports, and
comments are welcome. See [CONTRIBUTING.md](./CONTRIBUTING.md) for feedback
channels and maintainer working agreements.
