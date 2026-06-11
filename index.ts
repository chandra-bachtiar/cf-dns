#!/usr/bin/env bun
/**
 * cf-dns — Cloudflare DNS CLI
 * https://github.com/chandra-bachtiar/cf-dns
 *
 * Usage:
 *   cf-dns list [--type A] [--name foo] [--zone <id|name>] [--json]
 *   cf-dns get <name> <type> [--zone <id|name>] [--json]
 *   cf-dns add <name> <type> <content> [--ttl 1] [--proxied] [--comment "..."] [--zone <id|name>]
 *   cf-dns update <name> <type> <content> [--ttl 1] [--proxied] [--comment "..."] [--zone <id|name>]
 *   cf-dns delete <name> <type> --yes [--zone <id|name>]
 *   cf-dns zones
 *   cf-dns help
 *
 * Modes:
 *   - CLOUDFLARE_ZONE_ID set   → single-zone mode (pin to that zone)
 *   - CLOUDFLARE_ZONE_ID empty → all-zones mode (operate across every zone in account)
 *   - --zone <id|name>         → override per-command
 */

import * as list from "./src/cli/list.ts";
import * as add from "./src/cli/add.ts";
import * as update from "./src/cli/update.ts";
import * as remove from "./src/cli/delete.ts";
import { loadEnv } from "./src/util.ts";
import { c } from "./src/cli/format.ts";
import { getClient } from "./src/cf.ts";

await loadEnv();

const HELP = `
${c("bold", "cf-dns")} — Cloudflare DNS CLI

${c("dim", "USAGE")}
  cf-dns ${c("cyan", "list")} [--type A] [--name foo] [--zone <id|name>] [--json]
  cf-dns ${c("cyan", "get")} <name> <type> [--zone <id|name>] [--json]
  cf-dns ${c("cyan", "add")} <name> <type> <content> [--ttl 1] [--proxied] [--comment "..."] [--zone <id|name>]
  cf-dns ${c("cyan", "update")} <name> <type> <content> [--ttl 1] [--proxied] [--comment "..."] [--zone <id|name>]
  cf-dns ${c("cyan", "delete")} <name> <type> --yes [--zone <id|name>]
  cf-dns ${c("cyan", "zones")}
  cf-dns ${c("cyan", "help")}

${c("dim", "EXAMPLES")}
  cf-dns list                                    # list all records across all zones
  cf-dns list --type A --zone example.com
  cf-dns get myapp A
  cf-dns add myapp A 1.2.3.4
  cf-dns add www CNAME my-app.example.com --proxied
  cf-dns update myapp A 5.6.7.8
  cf-dns delete myapp A --yes

${c("dim", "ZONE MODES")}
  single-zone  set CLOUDFLARE_ZONE_ID in .env (or pass --zone <id|name>)
  all-zones    leave CLOUDFLARE_ZONE_ID empty → ops span every zone in account

${c("dim", "ENV (.env)")}
  CLOUDFLARE_API_TOKEN  required
  CLOUDFLARE_ZONE_ID    optional (empty = all zones)
`;

async function main() {
	const [, , cmd, ...rest] = Bun.argv;

	if (!cmd || cmd === "help" || cmd === "-h" || cmd === "--help") {
		console.log(HELP);
		return;
	}

	const args = parseArgs(rest);

	try {
		switch (cmd) {
			case "list":
			case "ls":
				await list.list({
					type: args.type as string | undefined,
					name: args.name as string | undefined,
					zone: args.zone as string | undefined,
					json: Boolean(args.json),
				});
				break;

			case "get":
			case "show": {
				const name = rest[0];
				const type = rest[1];
				if (!name || !type) throw new Error("usage: cf-dns get <name> <type>");
				await list.get(name, type, {
					zone: args.zone as string | undefined,
					json: Boolean(args.json),
				});
				break;
			}

			case "add":
			case "create": {
				const name = rest[0];
				const type = rest[1];
				const content = rest[2];
				if (!name || !type || !content) throw new Error("usage: cf-dns add <name> <type> <content>");
				await add.add({
					name,
					type,
					content,
					ttl: args.ttl ? Number(args.ttl) : undefined,
					proxied: args.proxied !== undefined ? Boolean(args.proxied) : undefined,
					comment: args.comment as string | undefined,
					zone: args.zone as string | undefined,
					json: Boolean(args.json),
				});
				break;
			}

			case "update":
			case "set": {
				const name = rest[0];
				const type = rest[1];
				const content = rest[2];
				if (!name || !type || !content) throw new Error("usage: cf-dns update <name> <type> <content>");
				await update.update({
					name,
					type,
					content,
					ttl: args.ttl ? Number(args.ttl) : undefined,
					proxied: args.proxied !== undefined ? Boolean(args.proxied) : undefined,
					comment: args.comment as string | undefined,
					zone: args.zone as string | undefined,
					json: Boolean(args.json),
				});
				break;
			}

			case "delete":
			case "rm":
			case "del": {
				const name = rest[0];
				const type = rest[1];
				if (!name || !type) throw new Error("usage: cf-dns delete <name> <type> --yes");
				await remove.remove({
					name,
					type,
					zone: args.zone as string | undefined,
					yes: Boolean(args.yes),
				});
				break;
			}

			case "zones": {
				const cf = getClient();
				const zones = await cf.listZones();
				const mode = cf.mode === "all-zones" ? "(all-zone mode active)" : "(pinned zone)";
				console.log(`\n📡 ${zones.length} zone(s) ${mode}:\n`);
				for (const z of zones) {
					console.log(`${c("dim", z.id)}  ${c("bold", z.name.padEnd(30))}  ${c("dim", z.status)}`);
				}
				console.log();
				break;
			}

			default:
				console.error(`Unknown command: ${cmd}\n`);
				console.log(HELP);
				process.exit(1);
		}
	} catch (err) {
		console.error(c("red", `✗ ${(err as Error).message}`));
		process.exit(1);
	}
}

function parseArgs(rest: string[]): Record<string, string | boolean> {
	const out: Record<string, string | boolean> = {};
	for (let i = 0; i < rest.length; i++) {
		const a = rest[i];
		if (!a) continue;
		if (a.startsWith("--")) {
			const key = a.slice(2);
			const next = rest[i + 1];
			if (next && !next.startsWith("--")) {
				out[key] = next;
				i++;
			} else {
				out[key] = true;
			}
		}
	}
	return out;
}

main();
