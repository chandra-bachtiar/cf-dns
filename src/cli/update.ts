import { getClient, type DnsRecordType } from "../cf.ts";
import { printRecord, c } from "./format.ts";

export async function update(opts: {
	name: string;
	type: string;
	content?: string;
	ttl?: number;
	proxied?: boolean;
	comment?: string;
	json?: boolean;
	zone?: string;
}) {
	const cf = getClient(opts.zone);

	// find all matching records (across all zones if no zone pinned)
	const matches: Array<{ record: NonNullable<Awaited<ReturnType<typeof cf.findRecord>>>; zoneId: string }> = [];

	if (opts.zone || process.env.CLOUDFLARE_ZONE_ID?.trim()) {
		// explicit zone — findRecord handles resolution
		const r = await cf.findRecord(opts.name, opts.type as DnsRecordType, opts.zone);
		if (r) matches.push({ record: r, zoneId: r.zone_id });
	} else {
		// all-zones mode: iterate zones
		const zones = await cf.listZones();
		for (const z of zones) {
			const r = await cf.findRecord(opts.name, opts.type as DnsRecordType, z.id);
			if (r) matches.push({ record: r, zoneId: r.zone_id });
		}
	}

	if (matches.length === 0) {
		console.error(c("red", `✗ No ${opts.type} record found for "${opts.name}"`));
		console.error(`  Use 'add' to create it.`);
		process.exit(1);
	}

	// update all matches
	for (const { record: existing, zoneId } of matches) {
		const r = await cf.updateRecord(existing.id, zoneId, {
			type: opts.type as DnsRecordType,
			name: opts.name,
			content: opts.content,
			ttl: opts.ttl,
			proxied: opts.proxied,
			comment: opts.comment,
		});
		console.log(c("green", `✓ Updated ${opts.type} record in zone ${existing.zone_name}`));
		printRecord(r, opts.json);
	}
}
