import { adminCredentialsMatch, createSession, sessionCookie } from "../../../lib/app-auth";

export async function POST(request: Request) {
  const body = (await request.json()) as { username?: string; password?: string };
  if (!body.username || !body.password || !adminCredentialsMatch(body.username, body.password)) {
    return Response.json({ error: "Username atau password salah." }, { status: 401 });
  }
  const user = { userId: "admin", email: "", displayName: "Admin" };
  return new Response(JSON.stringify({ ok: true, user }), { headers: { "content-type": "application/json", "set-cookie": sessionCookie(await createSession(user)) } });
}
