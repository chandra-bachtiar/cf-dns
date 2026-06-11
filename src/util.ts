/**
 * Minimal .env loader (Bun-specific: uses import.meta.dir)
 * Bun also has --env-file flag, but this lets cf-dns work without it.
 */

export async function loadEnv() {
	// @ts-expect-error Bun-specific global
	const envPath = `${import.meta.dir}/.env`;

	let raw = "";
	try {
		raw = await Bun.file(envPath).text();
	} catch {
		return; // .env doesn't exist; rely on process env
	}

	for (const line of raw.split("\n")) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith("#")) continue;
		const eq = trimmed.indexOf("=");
		if (eq === -1) continue;
		const key = trimmed.slice(0, eq).trim();
		let val = trimmed.slice(eq + 1).trim();
		const hash = val.indexOf(" #");
		if (hash !== -1) val = val.slice(0, hash).trim();
		if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
			val = val.slice(1, -1);
		}
		if (!process.env[key]) process.env[key] = val;
	}
}
