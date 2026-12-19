import { asc, eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { reportRecipients, staffUsers } from "../../../db/schema";
import { getAppUser } from "../../../lib/app-auth";

async function adminUser(request: Request) {
  const current = await getAppUser(request);
  if (!current) return null;
  const [staff] = await getDb().select().from(staffUsers).where(eq(staffUsers.userId, current.userId)).limit(1);
  return staff?.role === "admin" ? staff : null;
}

export async function GET(request: Request) {
  if (!(await adminUser(request))) return Response.json({ error: "Hanya admin yang dapat mengatur penerima report." }, { status: 403 });
  const recipients = await getDb().select().from(reportRecipients).orderBy(asc(reportRecipients.displayName));
  return Response.json({ recipients });
}

export async function POST(request: Request) {
  if (!(await adminUser(request))) return Response.json({ error: "Hanya admin yang dapat mengatur penerima report." }, { status: 403 });
  const body = (await request.json()) as { displayName?: string; email?: string };
  if (!body.displayName?.trim() || !body.email?.trim()) return Response.json({ error: "Nama dan email penerima wajib diisi." }, { status: 400 });
  const now = new Date().toISOString();
  await getDb().insert(reportRecipients).values({ displayName: body.displayName.trim(), email: body.email.trim(), active: true, createdAt: now, updatedAt: now });
  return Response.json({ ok: true });
}

export async function PATCH(request: Request) {
  if (!(await adminUser(request))) return Response.json({ error: "Hanya admin yang dapat mengatur penerima report." }, { status: 403 });
  const body = (await request.json()) as { id?: number; displayName?: string; email?: string; active?: boolean };
  if (!body.id) return Response.json({ error: "ID penerima wajib diisi." }, { status: 400 });
  await getDb().update(reportRecipients).set({ ...(body.displayName === undefined ? {} : { displayName: body.displayName.trim() }), ...(body.email === undefined ? {} : { email: body.email.trim() }), ...(body.active === undefined ? {} : { active: body.active }), updatedAt: new Date().toISOString() }).where(eq(reportRecipients.id, body.id));
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  if (!(await adminUser(request))) return Response.json({ error: "Hanya admin yang dapat menghapus penerima report." }, { status: 403 });
  const body = (await request.json()) as { id?: number };
  if (!body.id) return Response.json({ error: "ID penerima wajib diisi." }, { status: 400 });
  await getDb().delete(reportRecipients).where(eq(reportRecipients.id, body.id));
  return Response.json({ ok: true });
}
