import "server-only";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import { supabaseRequest, supabaseReady } from "@/lib/server/supabase";

const COOKIE = "zemi_staff_session";
const MAX_AGE = 2 * 60 * 60;
type Session = { access: string; refresh: string; expires: number };
const secureCookie = process.env.NODE_ENV === "production";

function authClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || /YOUR_PROJECT|REPLACE_WITH|YOUR_SUPABASE/i.test(url) || /REPLACE_WITH|YOUR_SUPABASE/i.test(key)) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
}

export async function staffLogin(loginId: string, password: string) {
  if (!supabaseReady() || !process.env.STAFF_LOGIN_ID || !process.env.STAFF_AUTH_EMAIL) return false;
  if (loginId !== process.env.STAFF_LOGIN_ID || !password || password.length > 256) return false;
  const client = authClient();
  if (!client) return false;
  const { data, error } = await client.auth.signInWithPassword({ email: process.env.STAFF_AUTH_EMAIL, password });
  if (error || !data.session || !await isStaff(data.user.id)) return false;
  const jar = await cookies();
  jar.set(COOKIE, JSON.stringify({ access: data.session.access_token, refresh: data.session.refresh_token, expires: Date.now() + MAX_AGE * 1000 } satisfies Session), { httpOnly: true, secure: secureCookie, sameSite: "strict", path: "/", maxAge: MAX_AGE });
  return true;
}

export async function staffLogout() {
  const staff = await requireStaff();
  if (staff) await supabaseRequest("/rest/v1/rpc/release_order_lease", { method: "POST", body: JSON.stringify({ p_staff_id: staff.userId }) }).catch(() => undefined);
  const jar = await cookies();
  jar.delete(COOKIE);
}

async function isStaff(userId: string) {
  const response = await supabaseRequest(`/rest/v1/staff_members?user_id=eq.${encodeURIComponent(userId)}&is_active=eq.true&select=user_id&limit=1`);
  if (!response.ok) return false;
  return (await response.json() as unknown[]).length === 1;
}

export async function requireStaff() {
  if (!supabaseReady()) return null;
  const client = authClient();
  if (!client) return null;
  const jar = await cookies();
  const raw = jar.get(COOKIE)?.value;
  if (!raw) return null;
  let session: Session;
  try { session = JSON.parse(raw) as Session; } catch { jar.delete(COOKIE); return null; }
  if (!session.access || !session.refresh || session.expires <= Date.now()) { jar.delete(COOKIE); return null; }
  let access = session.access;
  let { data, error } = await client.auth.getUser(access);
  if (error?.status === 401) {
    const refreshed = await client.auth.refreshSession({ refresh_token: session.refresh });
    if (refreshed.error || !refreshed.data.session) { jar.delete(COOKIE); return null; }
    session = { ...session, access: refreshed.data.session.access_token, refresh: refreshed.data.session.refresh_token };
    access = session.access;
    jar.set(COOKIE, JSON.stringify(session), { httpOnly: true, secure: secureCookie, sameSite: "strict", path: "/", maxAge: Math.max(1, Math.floor((session.expires - Date.now()) / 1000)) });
    data = { user: refreshed.data.user };
    error = null;
  }
  if (error) return null;
  const user = data.user;
  if (!user?.id || !await isStaff(user.id)) return null;
  return { userId: user.id, access };
}

export function hashSecret(value: string) { return createHash("sha256").update(value).digest("hex"); }
