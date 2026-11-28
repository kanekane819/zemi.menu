import "server-only";

const url = () => process.env.SUPABASE_URL?.replace(/\/$/, "");
const secret = () => process.env.SUPABASE_SECRET_KEY;
const isPlaceholder = (value?: string) => !value || /YOUR_PROJECT|REPLACE_WITH|YOUR_SUPABASE/i.test(value);

export function supabaseReady() {
  return Boolean(url() && secret() && !isPlaceholder(url()) && !isPlaceholder(secret()));
}

export async function supabaseRequest(path: string, init: RequestInit = {}) {
  const base = url();
  const key = secret();
  if (!base || !key) throw new Error("Supabase server settings are missing");
  return fetch(`${base}${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      apikey: key,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
}

export function orderingEnabled() {
  return process.env.ORDERING_ENABLED === "true" && supabaseReady();
}
