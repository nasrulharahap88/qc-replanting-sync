import { eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { staffUsers } from "../../../db/schema";
import { adminCredentialsMatch, createSession, hashPassword, sessionCookie } from "../../../lib/app-auth";

export async function POST(request: Request) {
  const body = (await request.json()) as { username?: string; password?: string };
  if (!body.username || !body.password) {
    return Response.json({ error: "Username atau password salah." }, { status: 401 });
  }
  let user: { userId: string; email: string; displayName: string };
  if (adminCredentialsMatch(body.username, body.password)) {
    user = { userId: "admin", email: "", displayName: "Admin" };
  } else {
    const [staff] = await getDb().select().from(staffUsers).where(eq(staffUsers.userId, body.username.trim())).limit(1);
    if (!staff?.active || !staff.passwordHash || staff.passwordHash !== await hashPassword(body.password)) {
      return Response.json({ error: "Username atau password salah atau akun nonaktif." }, { status: 401 });
    }
    user = { userId: staff.userId, email: staff.email, displayName: staff.displayName };
  }
  return new Response(JSON.stringify({ ok: true, user }), { headers: { "content-type": "application/json", "set-cookie": sessionCookie(await createSession(user)) } });
}

export async function DELETE() {
  return new Response(null, { status: 204, headers: { "set-cookie": "qc_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0" } });
}
