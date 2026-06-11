# cf-dns

Tiny **Cloudflare DNS CLI** written in Bun/TypeScript. Manage your zone records from the terminal — no wrangler, no Terraform, no Python venv.

## Features

- `list` / `get` — inspect records
- `add` / `update` / `delete` — manage records
- `zones` — list all zones in your account
- `--zone <id|name>` — pin to a specific zone per command
- **All-zones mode**: leave `CLOUDFLARE_ZONE_ID` empty → operate across every zone in your account
- **Single-zone mode**: set `CLOUDFLARE_ZONE_ID` → pin to one zone (faster, no zone auto-discovery)
- `--json` output for piping
- `--proxied` flag for orange-cloud toggle
- Zero deps (just Bun + Cloudflare REST API v4)

## Setup

```bash
# 1. install Bun (if not already)
curl -fsSL https://bun.sh/install | bash

# 2. clone / copy project
cd ~/projects/cf-dns

# 3. create your .env
cp .env.example .env
nano .env
# fill in:
#   CLOUDFLARE_API_TOKEN=***   CLOUDFLARE_ZONE_ID=...    # (zone_id is OPTIONAL — leave empty for all-zones mode)
#   CLOUDFLARE_ZONE_ID=...

# 4. symlink to global bin (optional, for `cf-dns` command)
ln -sf $(pwd)/index.ts ~/.bun/bin/cf-dns
chmod +x index.ts
```

### Get credentials

1. **API token**: <https://dash.cloudflare.com/profile/api-tokens> → Create Token → template `Edit zone DNS` (scoped to your zone)
2. **Zone ID**: Cloudflare Dashboard → your domain → Overview → right sidebar → `API` → `Zone ID`

## Usage

```bash
# list all records in zone (or all zones if ZONE_ID empty)
cf-dns list

# filter
cf-dns list --type A
cf-dns list --name myapp
cf-dns list --zone example.com          # pin to one zone in all-zones mode
cf-dns list --zone 0123456789abcdef      # pin by zone ID

# inspect single record
cf-dns get myapp A
cf-dns get myapp A --json
cf-dns get myapp A --zone anotherdomain.com

# create
cf-dns add myapp A 1.2.3.4
cf-dns add www CNAME my-app.example.com --proxied
cf-dns add _dmarc TXT "v=DMARC1; p=reject" --comment "DMARC policy"
cf-dns add blog A 1.2.3.4 --zone otherdomain.com

# update (in place)
cf-dns update myapp A 5.6.7.8
cf-dns update www CNAME other-host.example.com --proxied=false

# delete (with confirmation flag)
cf-dns delete myapp A --yes
cf-dns delete myapp A --yes --zone specific.domain

# list all zones in account
cf-dns zones

# raw json output (for piping into jq)
cf-dns list --json | jq '.[].name'
```

## Tips

- `--ttl 1` = automatic (Cloudflare chooses)
- `--proxied` = route through Cloudflare (orange cloud, hides real IP, enables WAF/CDN)
- Records are matched by **name + type** — to update, you don't need the record ID
- Want a hermes skill so you can call this from Telegram? See `~/.hermes/skills/cloudflare-dns/` (TBD)

## File layout

```
cf-dns/
├── index.ts              ← CLI entry, arg parsing, dispatch
├── src/
│   ├── cf.ts             ← Cloudflare API client (typed)
│   ├── util.ts           ← .env loader
│   └── cli/
│       ├── format.ts     ← colored output
│       ├── list.ts       ← list / get
│       ├── add.ts        ← add
│       ├── update.ts     ← update
│       └── delete.ts     ← delete
├── .env.example          ← template
├── package.json
├── tsconfig.json
└── README.md
```

## License

MIT
