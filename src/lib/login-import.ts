import { normalizeLogin } from "./passwords";

export interface ImportRow {
  client: string;
  login: string;
  password?: string;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** Minimal RFC-4180-ish CSV parser (quotes, commas, newlines). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

/** Turn a 2D table (header row first) into import rows. Accepts the exported credentials sheet as-is. */
export function rowsFromTable(table: unknown[][]): { rows: ImportRow[]; errors: string[] } {
  const errors: string[] = [];
  if (!table.length) return { rows: [], errors: ["The file is empty."] };
  const header = table[0].map((h) => norm(String(h ?? "")));
  const find = (...names: string[]) => header.findIndex((h) => names.some((n) => h === n || h.startsWith(n)));
  const ci = find("client", "business");
  const li = find("loginemail", "loginid", "username", "email");
  const pi = find("password", "initialpassword");
  if (ci < 0 || li < 0) return { rows: [], errors: ['Need columns "Client" and "Login email" (a "Password" column is optional).'] };
  const rows: ImportRow[] = [];
  table.slice(1).forEach((r, i) => {
    const client = String(r[ci] ?? "").trim();
    const login = normalizeLogin(String(r[li] ?? ""));
    const password = pi >= 0 ? String(r[pi] ?? "").trim() : "";
    if (!client && !login) return;
    if (!client || !login) {
      errors.push(`Row ${i + 2}: client and login email are both required.`);
      return;
    }
    rows.push({ client, login, password: password || undefined });
  });
  return { rows, errors };
}

/** Match a client name from a file against known clients (exact, then loose/contains). */
export function matchClient<T extends { id: string; name: string }>(name: string, clients: T[]): T | undefined {
  const n = norm(name);
  return clients.find((c) => norm(c.name) === n) ?? clients.find((c) => norm(c.name).includes(n) || n.includes(norm(c.name)));
}
