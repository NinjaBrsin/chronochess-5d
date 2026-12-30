const DISCOVERED_SET_KEY = "chronochess_discovered_hashes_v1";
const HASH_MAP_KEY = "chronochess_hash_map_v1";
const MAX_LOCAL_ENTRIES = 500;

const DISCOVERY_API_URL = (
  process.env.NEXT_PUBLIC_DISCOVERY_API_URL ?? ""
).replace(/\/$/, "");

export interface DiscoveryResult {
  isNew: boolean;
  scope: "global" | "local";
  hash: string;
}

export function isGlobalDiscoveryEnabled(): boolean {
  return DISCOVERY_API_URL.length > 0;
}

function readLocalSet(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(DISCOVERED_SET_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalSet(items: string[]) {
  if (typeof window === "undefined") return;
  try {
    const trimmed = items.slice(-MAX_LOCAL_ENTRIES);
    window.localStorage.setItem(DISCOVERED_SET_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

function readLocalHashMap(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(HASH_MAP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveLocalHashMapping(hash: string, code: string) {
  if (typeof window === "undefined" || !hash) return;
  try {
    const map = readLocalHashMap();
    map[hash] = code;
    const keys = Object.keys(map);
    if (keys.length > MAX_LOCAL_ENTRIES) {
      for (const k of keys.slice(0, keys.length - MAX_LOCAL_ENTRIES)) {
        delete map[k];
      }
    }
    window.localStorage.setItem(HASH_MAP_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function recordLocally(hash: string, code: string): DiscoveryResult {
  saveLocalHashMapping(hash, code);
  const existing = readLocalSet();
  if (existing.includes(hash)) {
    return { isNew: false, scope: "local", hash };
  }
  existing.push(hash);
  writeLocalSet(existing);
  return { isNew: true, scope: "local", hash };
}

export async function checkAndRegisterDiscovery(
  hash: string,
  code: string
): Promise<DiscoveryResult> {
  if (!hash || !code) {
    return { isNew: false, scope: "local", hash };
  }

  saveLocalHashMapping(hash, code);

  if (DISCOVERY_API_URL) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(`${DISCOVERY_API_URL}/discover`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hash, code }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (res.ok) {
        const data = (await res.json()) as { isNew?: boolean };
        const existing = readLocalSet();
        if (!existing.includes(hash)) {
          existing.push(hash);
          writeLocalSet(existing);
        }
        return {
          isNew: Boolean(data.isNew),
          scope: "global",
          hash,
        };
      }
    } catch {
      // Fall back gracefully to local discovery tracking
    }
  }

  return recordLocally(hash, code);
}

export async function lookupCodeByHash(hash: string): Promise<string | null> {
  const clean = hash.replace(/^#/, "").trim();
  if (!/^[0-9a-zA-Z]{8,16}$/.test(clean)) {
    return null;
  }

  const localMap = readLocalHashMap();
  if (localMap[clean]) {
    return localMap[clean];
  }

  if (DISCOVERY_API_URL) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(`${DISCOVERY_API_URL}/lookup/${clean}`, {
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as { code?: string };
        if (data.code) {
          saveLocalHashMapping(clean, data.code);
          return data.code;
        }
      }
    } catch {
      // Ignore network failure
    }
  }

  return null;
}

export interface ParsedShareInput {
  replayCode: string;
  resolvedFromHash?: string;
}

export async function resolveShareInput(
  rawInput: string
): Promise<ParsedShareInput> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error("Enter a replay code, #hash, or share link.");
  }

  // 1. Try parsing as URL or query string (?g=... or ?h=...)
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.includes("?g=") ||
    trimmed.includes("?h=")
  ) {
    try {
      const url = trimmed.startsWith("http")
        ? new URL(trimmed)
        : new URL(trimmed, "https://example.invalid");
      const g = url.searchParams.get("g");
      if (g !== null) {
        return { replayCode: g.trim() };
      }
      const h = url.searchParams.get("h");
      if (h) {
        const found = await lookupCodeByHash(h);
        if (!found) {
          throw new Error(`Hash #${h} was not found in discovery storage.`);
        }
        return { replayCode: found, resolvedFromHash: h.replace(/^#/, "") };
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes("not found")) {
        throw err;
      }
    }
  }

  // 2. Explicit #hash prefix
  if (trimmed.startsWith("#")) {
    const hash = trimmed.slice(1).trim();
    const found = await lookupCodeByHash(hash);
    if (!found) {
      throw new Error(
        `Hash #${hash} not found. Use the full replay code (?g=...) or connect the global Discovery Worker.`
      );
    }
    return { replayCode: found, resolvedFromHash: hash };
  }

  // 3. Unprefixed 10-char string could be a hash or a 5-move replay code
  if (trimmed.length === 10 && /^[0-9a-zA-Z]{10}$/.test(trimmed)) {
    const found = await lookupCodeByHash(trimmed);
    if (found) {
      return { replayCode: found, resolvedFromHash: trimmed };
    }
  }

  if (!/^[0-9a-zA-Z]+$/.test(trimmed)) {
    throw new Error("Invalid characters. Expected alphanumeric replay code, #hash, or URL.");
  }

  return { replayCode: trimmed };
}
