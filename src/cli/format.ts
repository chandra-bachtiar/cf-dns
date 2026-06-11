import type { DnsRecord } from "../cf.ts";

const COLORS = {
	reset: "\x1b[0m",
	bold: "\x1b[1m",
	dim: "\x1b[2m",
	red: "\x1b[31m",
	green: "\x1b[32m",
	yellow: "\x1b[33m",
	blue: "\x1b[34m",
	magenta: "\x1b[35m",
	cyan: "\x1b[36m",
	gray: "\x1b[90m",
};

const c = (color: keyof typeof COLORS, text: string) => `${COLORS[color]}${text}${COLORS.reset}`;

const TYPE_COLORS: Record<string, keyof typeof COLORS> = {
	A: "green",
	AAAA: "green",
	CNAME: "blue",
	TXT: "yellow",
	MX: "magenta",
	NS: "cyan",
	SRV: "cyan",
	CAA: "yellow",
	PTR: "gray",
};

export function formatRecord(r: DnsRecord, json = false): string {
	if (json) {
		return JSON.stringify(r, null, 2);
	}
	const tcol = TYPE_COLORS[r.type] ?? "reset";
	const proxied = r.proxied ? c("magenta", " ⚡proxied") : "";
	return [
		c("dim", r.id.slice(0, 8)),
		c(tcol, r.type.padEnd(6)),
		c("bold", r.name),
		"→",
		c("cyan", r.content),
		c("dim", `ttl=${r.ttl}`),
		proxied,
	].join("  ");
}

export function printRecords(records: DnsRecord[], json = false) {
	if (json) {
		console.log(JSON.stringify(records, null, 2));
		return;
	}
	if (records.length === 0) {
		console.log(c("dim", "(no records)"));
		return;
	}
	for (const r of records) console.log(formatRecord(r));
}

export function printRecord(r: DnsRecord, json = false) {
	console.log(json ? JSON.stringify(r, null, 2) : formatRecord(r, false));
}

export { c };
