# cf-dns — Development Guide

Internal guide for extending and maintaining the cf-dns CLI.

## Architecture

```
index.ts                  ← CLI entry: arg parsing, command dispatch
src/
├── cf.ts                 ← Cloudflare API client (typed wrapper)
├── util.ts               ← .env loader
└── cli/
    ├── format.ts         ← colored output helpers (no API calls)
    ├── list.ts           ← list / get commands
    ├── add.ts            ← add command
    ├── update.ts         ← update command
    └── delete.ts         ← delete command
```

### Data flow

1. `index.ts` parses `Bun.argv` into `{cmd, args, positional}`
2. Dispatches to `src/cli/<cmd>.ts` based on command name
3. CLI module calls `getClient()` to get a `CloudflareClient`
4. Client methods (`listRecords`, `findRecord`, `addRecord`, etc.) call the Cloudflare API
5. Results printed via `format.ts` helpers

### Key design decisions

- **Zero runtime deps.** Uses `Bun.argv` for arg parsing, native `fetch` for HTTP, native `URLSearchParams` for query strings. No commander, no yargs, no chalk, no axios.
- **Type-safe Cloudflare client.** `cf.ts` exports `CloudflareClient` class with typed methods. `ApiResponse<T>` wraps the full response shape so callers can access `result_info` for pagination.
- **Client-side name matching.** CF's API expects exact FQDN, but users want to type short names. We fetch all records in the target zone(s) and match `r.name === name || r.name.startsWith(name + ".")`.
- **Zone resolution.** `--zone` accepts both IDs and names. The client auto-resolves names to IDs by checking the 32-char hex pattern.

## Adding a new command

1. Create `src/cli/<command>.ts`:

```ts
import { getClient, type DnsRecordType } from "../cf.ts";
import { printRecord, c } from "./format.ts";

export async function mycommand(opts: {
    name: string;
    zone?: string;
    json?: boolean;
}) {
    const cf = getClient(opts.zone);
    // ... your logic ...
    printRecord(result, opts.json);
}
```

2. Register the dispatch in `index.ts`:

```ts
import * as mycommand from "./src/cli/mycommand.ts";

// inside main() switch:
case "mycommand": {
    const name = rest[0];
    if (!name) throw new Error("usage: cf-dns mycommand <name>");
    await mycommand.mycommand({
        name,
        zone: args.zone as string | undefined,
        json: Boolean(args.json),
    });
    break;
}
```

3. Add to `HELP` text in `index.ts`.

4. Test:
```bash
cf-dns mycommand foo
cf-dns mycommand foo --json
```

## Adding a new record type

The `DnsRecordType` union in `cf.ts` lists supported types:

```ts
export type DnsRecordType = "A" | "AAAA" | "CNAME" | "TXT" | "MX" | "NS" | "SRV" | "CAA" | "PTR";
```

To add (e.g.) `LOC`:
1. Add to the union
2. Add a color entry in `format.ts`:
   ```ts
   const TYPE_COLORS: Record<string, keyof typeof COLORS> = {
       ...
       LOC: "magenta",
   };
   ```
3. Test: `cf-dns add myloc LOC "..." --zone ...`

## Testing

No formal test suite. Manual smoke test:

```bash
# Quick: zones
cf-dns zones

# Full CRUD cycle
cf-dns add smoketest A 1.1.1.1 --zone example.com
cf-dns get smoketest A
cf-dns update smoketest A 2.2.2.2
cf-dns get smoketest A
cf-dns delete smoketest A --yes
cf-dns list
```

## Code style

- TypeScript strict mode
- Use `as` casts sparingly — prefer type guards
- Async/await throughout, no `.then()` chains
- Error handling: throw with context, catch at CLI boundary
- No `console.log` debug left in code
- No emojis in code (use sparingly in output only)

## Deployment

The tool is meant to be installed as a single CLI binary. Distribution options:

1. **Direct clone + symlink** (current approach):
   - `git clone` to `~/projects/cf-dns/`
   - `ln -sf` to `~/.bun/bin/cf-dns`
   - User manages `.env` themselves

2. **Bun compile** to a native binary:
   ```bash
   bun build --compile --target=bun-linux-x64 --outfile=cf-dns ./index.ts
   ```
   - Produces a self-contained executable
   - Distribute via GitHub releases
   - User still needs to set up `.env`

3. **npm publish** as a global package (future):
   - Add `prepublishOnly` script
   - Add bin field (already in package.json)
   - `npm publish` (or `bun publish`)

## Common pitfalls (when editing)

### Don't forget the `req<T>` type contract

`req<T>` returns `ApiResponse<T>`, NOT `T` directly. To get the result, you MUST access `res.result`:

```ts
const res = await this.req<DnsRecord[]>(...);
return res.result;  // ✓ correct
return res;          // ✗ wrong — leaks the full response shape
```

### `_listInZone` always injects zone_id and zone_name

The CF API sometimes returns records without these fields. We always inject them in `_listInZone` so callers can rely on them being present:

```ts
const records = res.result.map((r) => ({
    ...r,
    zone_id: r.zone_id || zoneId,
    zone_name: r.zone_name || zoneName,
}));
```

If you add new code that fetches records directly, use `_listInZone` instead of calling `this.req` directly.

### The `??` operator in error messages

When printing "not found" errors, distinguish "not found" from "found in zone X":

```ts
console.error(c("red", `✗ No ${type} record found for "${name}"${opts.zone ? ` in zone ${opts.zone}` : ""}`));
```

This pattern should be consistent across all CLI modules.

## Future work

- [ ] Proper test suite (bun test)
- [ ] Pagination for zones with >50 records
- [ ] Bulk import from BIND zone file
- [ ] Export records to BIND zone file
- [ ] Diff two zones
- [ ] Watch mode for live changes
- [ ] Bun-compiled binary release
- [ ] Webhook/queue integration for automated DNS updates
