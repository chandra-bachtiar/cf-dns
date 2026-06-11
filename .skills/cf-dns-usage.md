# cf-dns CLI — Usage Guide

Tiny Cloudflare DNS CLI written in Bun/TypeScript. Zero runtime deps, talks directly to Cloudflare REST API v4.

## When to use

- You manage DNS records on Cloudflare
- You want a fast terminal workflow (no UI, no wrangler)
- You need to script DNS operations (cron, deploy scripts)
- You want all-zones ops in one command

## When NOT to use

- Your DNS is on a different provider (Namecheap, Route53, etc.) — use their CLI
- You need bulk import from BIND zone files — convert with `zone2cf` first
- You want DNS-over-HTTPS lookups (use `dig`/`dog`)

## Install

```bash
# Prereqs: Bun runtime
curl -fsSL https://bun.sh/install | bash
export PATH="$HOME/.bun/bin:$PATH"

# Clone & install
git clone git@github.com:chandra-bachtiar/cf-dns.git ~/projects/cf-dns
cd ~/projects/cf-dns

# Setup env
cp .env.example .env
nano .env
# Fill in CLOUDFLARE_API_TOKEN (required)
# Leave CLOUDFLARE_ZONE_ID empty for all-zones mode, or set to pin to one zone

chmod 600 .env

# Symlink to global bin
ln -sf $(pwd)/index.ts ~/.bun/bin/cf-dns
chmod +x index.ts

# Verify
cf-dns zones
```

## Get a Cloudflare API token

1. Go to: https://dash.cloudflare.com/profile/api-tokens
2. Click "Create Token"
3. Use template "Edit zone DNS"
4. Permissions: `Zone → DNS → Edit` (and `Read`)
5. Zone Resources: `Include → All zones` (or specific zones)
6. Copy the token, paste into `.env` as `CLOUDFLARE_API_TOKEN=...`

**Never commit your `.env` to git** — it's in `.gitignore` and should be `chmod 600`.

## Quick reference

```bash
# Discovery
cf-dns zones                                              # list zones in account
cf-dns list                                               # all records, all zones
cf-dns list --type A                                      # filter by type
cf-dns list --name foo                                    # filter by name substring
cf-dns list --zone example.com                              # pin to one zone

# Read
cf-dns get <name> <type>                                  # find single record
cf-dns get <name> <type> --zone <id|name>                 # with zone pin
cf-dns get <name> <type> --json                           # raw JSON output

# Write
cf-dns add <name> <type> <content>                        # create
cf-dns add <name> <type> <content> --zone <id|name>       # in specific zone
cf-dns add <name> <type> <content> --proxied              # orange cloud
cf-dns add <name> <type> <content> --ttl 300              # custom TTL
cf-dns add <name> <type> <content> --comment "note"       # with comment
cf-dns update <name> <type> <new-content>                 # modify in place
cf-dns delete <name> <type> --yes                         # remove (with confirm)

# JSON output (pipe to jq)
cf-dns list --json | jq '.[].name'
cf-dns get foo A --json | jq '.content'
```

## Common patterns

### Point a new subdomain to this server

```bash
# Get this server's public IP
IP=$(curl -s ifconfig.me)
echo "Server IP: $IP"

# Add A record
cf-dns add myapp A $IP --zone example.com

# Verify
cf-dns get myapp A
dig +short myapp.example.com
```

### Set up a CNAME for a sub-app

```bash
# Add CNAME
cf-dns add www CNAME my-app.example.com --zone example.com --proxied

# Verify
cf-dns get www CNAME
```

### Migrate an IP across all zones

```bash
# Find all A records with the old IP
cf-dns list --json | jq -r '.[] | select(.content == "1.2.3.4") | .name'

# Update each one (script-friendly)
for name in $(cf-dns list --json | jq -r '.[] | select(.content == "1.2.3.4") | .name' | sort -u); do
    cf-dns update "$name" A 5.6.7.8
done
```

### Bulk-add from a list

```bash
# records.txt: name<TAB>type<TAB>content (one per line)
while IFS=$'\t' read -r name type content; do
    cf-dns add "$name" "$type" "$content" --zone example.com
done < records.txt
```

### Verify DNS propagation

```bash
# Local resolver
dig +short myapp.example.com

# Google
dig +short myapp.example.com @8.8.8.8

# Cloudflare
dig +short myapp.example.com @1.1.1.1

# All in one
for ns in 8.8.8.8 1.1.1.1 9.9.9.9; do
    echo "@$ns: $(dig +short myapp.example.com @$ns)"
done
```

## Zone modes

The tool has two operating modes, selected by the `CLOUDFLARE_ZONE_ID` env var:

| `CLOUDFLARE_ZONE_ID` | Mode | Behavior |
|---|---|---|
| empty / unset | All-zones | Operates across every zone in the account |
| set to an ID | Single-zone | Pinned to that zone, no auto-discovery |

The `--zone` flag overrides per command — useful in all-zones mode to target one zone.

## Output

- Colored by default: zone names bold, types colored by category, content cyan
- IDs dimmed
- `--json` for raw output (pipe to `jq`)
- Errors to stderr, exit code 1 on failure
