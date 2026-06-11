# cf-dns — Architecture & Internals

Deep dive into how cf-dns works under the hood.

## Why Bun?

Bun is the runtime of choice for this project because:

1. **Zero-dep TypeScript** — runs `.ts` files directly, no build step
2. **Fast startup** — critical for a CLI tool (Node startup is ~80ms, Bun is ~20ms)
3. **Native `fetch`** — Cloudflare API calls work without axios/node-fetch
4. **Native `Bun.argv`** — no need for `process.argv` parsing library
5. **Built-in `Bun.file().text()`** — for the `.env` loader
6. **Permission system** — could be used to lock down the token file access

If Bun isn't available, the project can be ported to Node 18+ with minimal changes (replace `Bun.argv` with `process.argv.slice(2)`, `Bun.file` with `fs.readFileSync`).

## Cloudflare API integration

cf-dns uses Cloudflare API v4 directly: `https://api.cloudflare.com/client/v4/`

### Authentication

```http
GET /zones HTTP/1.1
Host: api.cloudflare.com
Authorization: Bearer <CLOUDFLARE_API_TOKEN>
Content-Type: application/json
```

The token must have `Zone:DNS:Edit` and `Zone:DNS:Read` permissions scoped to the relevant zones.

### Response shape

```json
{
  "result": [...],
  "result_info": {
    "page": 1,
    "per_page": 100,
    "total_pages": 1,
    "count": 5,
    "total_count": 5
  },
  "success": true,
  "errors": [],
  "messages": []
}
```

The `req<T>` helper in `cf.ts` returns the full `ApiResponse<T>`, but throws on `success: false`. Callers access `res.result` to get the typed payload.

### Pagination

Currently hardcoded to `per_page=100`. Cloudflare's max is 100 per page. For most personal accounts this is sufficient, but for accounts with hundreds of records per zone, pagination would be needed.

## Zone resolution strategy

The CLI accepts zone identifiers in two forms:
- **Zone ID**: 32-character hex string (e.g., `f9fe6d587be0b782b498ce651e30088e`)
- **Zone name**: human-readable name (e.g., `example.com`)

When a user passes `--zone example.com`, the client must resolve it to an ID before making API calls.

The `resolveZoneToId()` helper in `cf.ts`:

```ts
private async resolveZoneToId(ref: string): Promise<string> {
    if (/^[a-f0-9]{32}$/i.test(ref)) return ref;
    const z = await this.resolveZone(ref);
    return z.id;
}
```

This pattern is used at every entry point (`findRecord`, `listRecords`, etc.) to normalize zone references.

## Name matching strategy

Cloudflare's `name` filter expects exact FQDN match:
- `name=foo` → only matches `foo` (no FQDN)
- `name=foo.example.com` → matches `foo.example.com`

But users naturally type short names. So `findRecord` does client-side matching:

```ts
const matchOne = (r: DnsRecord) => {
    if (r.type !== type) return false;
    if (r.name === name) return true;              // exact
    if (r.name.startsWith(`${name}.`)) return true; // short → FQDN
    return false;
};
```

This means each `findRecord` call fetches the entire zone's records and filters locally. Trade-off: more API calls (one per zone), but simpler UX. For accounts with <100 records per zone, this is fine.

## Mode detection

The client has two operating modes, selected by the `CLOUDFLARE_ZONE_ID` env var:

```ts
get mode(): "single-zone" | "all-zones" {
    return this.zoneId ? "single-zone" : "all-zones";
}
```

In single-zone mode, list/find operations target only that zone. In all-zones mode, they iterate every zone the token has access to.

## Caching

The client maintains a zone cache (`this.zoneCache`) populated by the first `listZones()` call. Subsequent calls return the cached array. This avoids re-fetching the zone list on every command.

To force a refresh, use `listZones(force = true)`. Currently no CLI flag exposes this — add `--refresh` if needed.

## Error handling

Three layers:

1. **API errors**: thrown by `req<T>()` when `success: false`. Include the CF error code and message.
2. **Network errors**: bubble up from `fetch()`.
3. **CLI errors**: caught in `index.ts` main(), printed with `console.error` and `process.exit(1)`.

Example error output:
```
✗ Cloudflare API error: [7003] Could not route to /client/v4/zones/undefined/dns_records/...
```

## Output formatting

`format.ts` provides:

- `c(color, text)`: ANSI color wrap
- `formatRecord(r, json)`: single record (table-style or JSON)
- `printRecords(records, json)`: array of records
- `printRecord(r, json)`: single record with newline

Type colors (TYPE_COLORS map):
- A/AAAA: green
- CNAME: blue
- TXT: yellow
- MX: magenta
- NS/SRV: cyan
- CAA: yellow
- PTR: gray

Zone name is bold, content is cyan, IDs are dimmed. Proxied records get a `⚡proxied` suffix in magenta.

## Why no dependencies?

- **No commander/yargs**: `parseArgs()` in `index.ts` is 15 lines and handles all our needs
- **No chalk/kleur**: ANSI codes are 5 lines in `format.ts`
- **No axios/got/node-fetch**: Bun has native `fetch`
- **No dotenv**: Custom `loadEnv()` in `util.ts` is 25 lines
- **No zod/io-ts**: TypeScript types are sufficient at runtime
- **No winston/pino**: `console.log` for stdout, `console.error` for stderr

Adding any dep would more than double the install size (current `node_modules` is just `@types/bun` + `typescript` for development).

## Performance

- Cold start: ~50ms (Bun runtime + module load)
- `zones` call: ~200ms (1 API call)
- `list` (all-zones, 2 zones, ~10 records each): ~500ms
- `findRecord` (all-zones): ~400ms (1 zone list + N record lists)

Acceptable for a CLI tool. Could be optimized with concurrent API calls (`Promise.all`) but not necessary at current scale.

## Security considerations

- **Token in `.env`**: file should be `chmod 600` and never committed
- **HTTPS only**: all API calls go to `https://api.cloudflare.com`
- **No token logging**: the token is never printed to stdout/stderr
- **No token in argv**: passed via env var, not command-line argument
- **Confirmation flag for delete**: prevents accidental destruction
- **Symlink to `~/.bun/bin/`**: only writable by user, not world-executable

## Future architectural improvements

1. **Concurrent zone fetches** in all-zones mode (use `Promise.all` for parallel API calls)
2. **Pagination support** for zones with >100 records
3. **Output caching** for repeated commands within a session
4. **Structured logging** (JSON mode for log aggregation)
5. **Plugin system** for custom record types or provider-specific behavior
6. **Migrations framework** for declarative DNS-as-code
