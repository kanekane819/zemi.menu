import { staffLogin, staffLogout, requireStaff } from "@/lib/server/staff";

export async function GET() {
  return Response.json({ authenticated: Boolean(await requireStaff()) });
}

export async function POST(request: Request) {
  let body: { loginId?: string; password?: string };
  try { body = await request.json() as typeof body; } catch { return Response.json({ error: "入力を確認してください。" }, { status: 400 }); }
  if (typeof body.loginId !== "string" || typeof body.password !== "string" || body.loginId.length > 100 || body.password.length > 256) return Response.json({ error: "ログインIDとパスワードを入力してください。" }, { status: 400 });
  try {
    if (!await staffLogin(body.loginId, body.password)) return Response.json({ error: "ログインに失敗しました。" }, { status: 401 });
    return Response.json({ authenticated: true });
  } catch { return Response.json({ error: "認証サービスに接続できません。" }, { status: 503 }); }
}

export async function DELETE() {
  await staffLogout();
  return Response.json({ authenticated: false });
}
