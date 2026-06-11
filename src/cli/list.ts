import { getClient, type DnsRecordType } from "../cf.ts";
import { printRecords, printRecord, c } from "./format.ts";

export async function list(opts: { type?: string; name?: string; json?: boolean; zone?: string }) {
	const cf = getClient(opts.zone);
	const { records, total } = await cf.listRecords({
		type: opts.type as DnsRecordType | undefined,
		name: opts.name,
	});
	const mode = cf.mode === "all-zones" ? "(all zones)" : `(zone ${opts.zone ?? process.env.CLOUDFLARE_ZONE_ID})`;
	console.log(`\n📋 ${total} record(s) ${mode}:\n`);
	printRecords(records, opts.json);
	console.log();
}

export async function get(name: string, type: string, opts: { json?: boolean; zone?: string } = {}) {
	const cf = getClient(opts.zone);
	const r = await cf.findRecord(name, type as DnsRecordType);
	if (!r) {
		console.error(c("red", `✗ No ${type} record found for "${name}"${opts.zone ? ` in zone ${opts.zone}` : ""}`));
		process.exit(1);
	}
	printRecord(r, opts.json);
}
