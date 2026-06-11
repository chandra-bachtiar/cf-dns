/**
 * Cloudflare DNS API client (v4)
 * Docs: https://developers.cloudflare.com/api/operations/dns-records-for-a-zone-list-dns-records
 *
 * Mode:
 *   - If CLOUDFLARE_ZONE_ID is set  → single-zone mode (pin)
 *   - If empty                      → all-zones mode (auto-discover)
 */

const API_BASE = "https://api.cloudflare.com/client/v4";

export type DnsRecordType = "A" | "AAAA" | "CNAME" | "TXT" | "MX" | "NS" | "SRV" | "CAA" | "PTR";

export interface DnsRecord {
	id: string;
	zone_id: string;
	zone_name: string;
	name: string;
	type: DnsRecordType;
	content: string;
	ttl: number;
	proxied: boolean;
	proxiable: boolean;
	comment?: string;
	created_on: string;
	modified_on: string;
}

export interface Zone {
	id: string;
	name: string;
	status: string;
}

interface ApiResponse<T> {
	success: boolean;
	errors: Array<{ code: number; message: string }>;
	messages: string[];
	result: T;
	result_info?: { page: number; per_page: number; total_pages: number; count: number; total_count: number };
}

export class CloudflareClient {
	private token: string;
	private zoneId: string | null; // null = all-zones mode
	private zoneCache: Zone[] | null = null;

	constructor(zoneIdOverride?: string) {
		const token = process.env.CLOUDFLARE_API_TOKEN;
		if (!token) throw new Error("CLOUDFLARE_API_TOKEN not set (check .env)");
		this.token = token;
		// precedence: CLI flag > env var
		if (zoneIdOverride) {
			this.zoneId = zoneIdOverride;
		} else {
			const envZone = process.env.CLOUDFLARE_ZONE_ID?.trim();
			this.zoneId = envZone ? envZone : null;
		}
	}

	get mode(): "single-zone" | "all-zones" {
		return this.zoneId ? "single-zone" : "all-zones";
	}

	private async req<T>(path: string, init?: RequestInit): Promise<ApiResponse<T>> {
		const res = await fetch(`${API_BASE}${path}`, {
			...init,
			headers: {
				Authorization: `Bearer ${this.token}`,
				"Content-Type": "application/json",
				...init?.headers,
			},
		});
		const json = (await res.json()) as ApiResponse<T>;
		if (!json.success) {
			const err = json.errors.map((e) => `[${e.code}] ${e.message}`).join("; ");
			throw new Error(`Cloudflare API error: ${err}`);
		}
		return json;
	}

	async listZones(force = false): Promise<Zone[]> {
		if (this.zoneCache && !force) return this.zoneCache;
		const res = await this.req<Zone[]>("/zones?per_page=50");
		this.zoneCache = res.result;
		return res.result;
	}

	async resolveZone(ref: string): Promise<Zone> {
		// ref can be a zone ID or zone name
		const zones = await this.listZones();
		const found = zones.find((z) => z.id === ref || z.name === ref);
		if (!found) throw new Error(`Zone not found: ${ref}`);
		return found;
	}

	private requireZone(): string {
		if (!this.zoneId) {
			throw new Error(
				"This command requires a specific zone. Set CLOUDFLARE_ZONE_ID in .env, pass --zone <id|name>, or pick the zone interactively.",
			);
		}
		return this.zoneId;
	}

	async listRecords(opts: { type?: DnsRecordType; name?: string; perPage?: number } = {}): Promise<{
		records: DnsRecord[];
		total: number;
	}> {
		const params = new URLSearchParams({ per_page: String(opts.perPage ?? 100) });
		if (opts.type) params.set("type", opts.type);
		if (opts.name) params.set("name", opts.name);

		// resolve zoneId if set
		let resolvedZoneId: string | null = null;
		if (this.zoneId) {
			resolvedZoneId = /^[a-f0-9]{32}$/i.test(this.zoneId) ? this.zoneId : (await this.resolveZone(this.zoneId)).id;
		}

		if (resolvedZoneId) {
			const res = await this.req<DnsRecord[]>(`/zones/${resolvedZoneId}/dns_records?${params}`);
			return { records: res.result, total: res.result_info?.total_count ?? res.result.length };
		}

		// all-zones mode: aggregate from every zone
		const zones = await this.listZones();
		const all: DnsRecord[] = [];
		for (const z of zones) {
			try {
				const res = await this.req<DnsRecord[]>(`/zones/${z.id}/dns_records?${params}`);
				all.push(...res.result);
			} catch (e) {
				// skip zones we don't have access to
			}
		}
		return { records: all, total: all.length };
	}

	async findRecord(name: string, type: DnsRecordType, zoneId?: string): Promise<DnsRecord | null> {
		// Strategy: fetch records in target zone(s), match client-side.
		// This handles short names (e.g. "myapp" → "myapp.example.com") correctly
		// since CF's name filter expects exact FQDN.

		const matchOne = (r: DnsRecord) => {
			if (r.type !== type) return false;
			// exact match
			if (r.name === name) return true;
			// short name match: "myapp" matches "myapp.example.com"
			if (r.name.startsWith(`${name}.`)) return true;
			return false;
		};

		// resolve zoneId to actual ID (handles both name and ID)
		let resolvedZoneId: string | null = null;
		if (zoneId || this.zoneId) {
			resolvedZoneId = await this.resolveZoneToId(zoneId ?? this.zoneId!);
		}

		// explicit zone: search that zone
		if (resolvedZoneId) {
			const { records } = await this._listInZone(resolvedZoneId, {});
			return records.find(matchOne) ?? null;
		}

		// all-zones mode: search across all zones
		const zones = await this.listZones();
		for (const z of zones) {
			const { records } = await this._listInZone(z.id, {});
			const hit = records.find(matchOne);
			if (hit) return hit;
		}
		return null;
	}

	private async resolveZoneToId(ref: string): Promise<string> {
		// if it looks like a hex ID (32 chars), use as-is
		if (/^[a-f0-9]{32}$/i.test(ref)) return ref;
		// otherwise resolve name → ID
		const z = await this.resolveZone(ref);
		return z.id;
	}

	private async _listInZone(zoneId: string, opts: { name?: string; type?: DnsRecordType }): Promise<{ records: DnsRecord[] }> {
		const params = new URLSearchParams({ per_page: "100" });
		if (opts.type) params.set("type", opts.type);
		if (opts.name) params.set("name", opts.name);
		try {
			const res = await this.req<DnsRecord[]>(`/zones/${zoneId}/dns_records?${params}`);
			// CF API sometimes omits zone_id/zone_name — inject from context
			const zones = await this.listZones();
			const zoneName = zones.find((z) => z.id === zoneId)?.name ?? "";
			const records = res.result.map((r) => ({
				...r,
				zone_id: r.zone_id || zoneId,
				zone_name: r.zone_name || zoneName,
			}));
			return { records };
		} catch {
			return { records: [] };
		}
	}

	async addRecord(opts: {
		type: DnsRecordType;
		name: string;
		content: string;
		ttl?: number;
		proxied?: boolean;
		comment?: string;
		zoneId?: string; // required in all-zones mode
	}): Promise<DnsRecord> {
		const zid = opts.zoneId ?? this.requireZone();
		const res = await this.req<DnsRecord>(`/zones/${zid}/dns_records`, {
			method: "POST",
			body: JSON.stringify({
				type: opts.type,
				name: opts.name,
				content: opts.content,
				ttl: opts.ttl ?? 1,
				proxied: opts.proxied ?? false,
				comment: opts.comment,
			}),
		});
		return res.result;
	}

	async updateRecord(
		id: string,
		zoneId: string,
		opts: { type?: DnsRecordType; name?: string; content?: string; ttl?: number; proxied?: boolean; comment?: string },
	): Promise<DnsRecord> {
		const res = await this.req<DnsRecord>(`/zones/${zoneId}/dns_records/${id}`, {
			method: "PATCH",
			body: JSON.stringify(opts),
		});
		return res.result;
	}

	async deleteRecord(id: string, zoneId: string): Promise<{ id: string }> {
		const res = await this.req<{ id: string }>(`/zones/${zoneId}/dns_records/${id}`, { method: "DELETE" });
		return res.result;
	}
}

export function getClient(zoneIdOverride?: string): CloudflareClient {
	return new CloudflareClient(zoneIdOverride);
}
