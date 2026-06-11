import { getClient, getClient as _gc, type DnsRecordType } from "../cf.ts";
import { printRecord, c } from "./format.ts";

export async function add(opts: {
	name: string;
	type: string;
	content: string;
	ttl?: number;
	proxied?: boolean;
	comment?: string;
	json?: boolean;
	zone?: string;
}) {
	const cf = getClient(opts.zone);

	// determine target zone(s)
	let targetZoneIds: string[];
	if (opts.zone) {
		const z = await cf.resolveZone(opts.zone);
		targetZoneIds = [z.id];
	} else if (process.env.CLOUDFLARE_ZONE_ID?.trim()) {
		targetZoneIds = [process.env.CLOUDFLARE_ZONE_ID.trim()];
	} else {
		// all-zones mode: create in every zone
		const zones = await cf.listZones();
		targetZoneIds = zones.map((z) => z.id);
	}

	// check existing in each target zone
	for (const zid of targetZoneIds) {
		const existing = await cf.findRecord(opts.name, opts.type as DnsRecordType, zid);
		if (existing) {
			console.error(
				c(
					"yellow",
					`⚠ ${opts.type} record for "${opts.name}" already exists in zone ${existing.zone_name} (id=${existing.id})`,
				),
			);
			console.error(`  Use 'update' instead, or delete first.`);
			process.exit(1);
		}
	}

	// create in each target zone
	const created: Array<{ zoneId: string; record: Awaited<ReturnType<typeof cf.addRecord>> }> = [];
	for (const zid of targetZoneIds) {
		const r = await cf.addRecord({
			type: opts.type as DnsRecordType,
			name: opts.name,
			content: opts.content,
			ttl: opts.ttl,
			proxied: opts.proxied,
			comment: opts.comment,
			zoneId: zid,
		});
		created.push({ zoneId: zid, record: r });
	}

	console.log(c("green", `✓ Added ${opts.type} record in ${created.length} zone(s)`));
	for (const { record: r } of created) {
		printRecord(r, opts.json);
	}
}
