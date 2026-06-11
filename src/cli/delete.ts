import { getClient, type DnsRecordType } from "../cf.ts";
import { c } from "./format.ts";

export async function remove(opts: {
	name: string;
	type: string;
	force?: boolean;
	yes?: boolean;
	zone?: string;
}) {
	const cf = getClient(opts.zone);

	// find all matching records
	type Match = { id: string; name: string; content: string; zone_id: string; zone_name: string };
	const matches: Match[] = [];

	if (opts.zone || process.env.CLOUDFLARE_ZONE_ID?.trim()) {
		// explicit zone — findRecord resolves internally
		const r = await cf.findRecord(opts.name, opts.type as DnsRecordType, opts.zone);
		if (r) {
			matches.push({ id: r.id, name: r.name, content: r.content, zone_id: r.zone_id, zone_name: r.zone_name });
		}
	} else {
		// all-zones mode
		const zones = await cf.listZones();
		for (const z of zones) {
			const r = await cf.findRecord(opts.name, opts.type as DnsRecordType, z.id);
			if (r) {
				matches.push({ id: r.id, name: r.name, content: r.content, zone_id: r.zone_id, zone_name: r.zone_name });
			}
		}
	}

	if (matches.length === 0) {
		console.error(c("red", `✗ No ${opts.type} record found for "${opts.name}"`));
		process.exit(1);
	}

	if (!opts.yes) {
		console.log(c("yellow", `About to delete ${matches.length} record(s):`));
		for (const m of matches) {
			console.log(`  ${m.zone_name}  ${opts.type}  ${m.name} → ${m.content}`);
		}
		console.log(c("yellow", `Pass --yes to confirm.`));
		process.exit(1);
	}

	for (const m of matches) {
		await cf.deleteRecord(m.id, m.zone_id);
	}
	console.log(c("green", `✓ Deleted ${matches.length} record(s)`));
}
