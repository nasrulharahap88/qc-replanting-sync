import { asc, eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { staffUsers } from "../../../db/schema";
import { getAppUser, hashPassword } from "../../../lib/app-auth";

type Role = "admin" | "inspector" | "ras" | "manager";
const roles: Role[] = ["admin", "inspector", "ras", "manager"];

async function currentStaff(request: Request) {
  const current = await getAppUser(request);
  if (!current) return null;
  const db = getDb();
  let [staff] = await db.select().from(staffUsers).where(eq(staffUsers.userId, current.userId)).limit(1);
  if (!staff) {
    const all = await db.select({ userId: staffUsers.userId }).from(staffUsers).limit(1);
    const now = new Date().toISOString();
    const role: Role = all.length ? "inspector" : "admin";
    await db.insert(staffUsers).values({ ...current, role, active: true, createdAt: now, updatedAt: now });
    [staff] = await db.select().from(staffUsers).where(eq(staffUsers.userId, current.userId)).limit(1);
  }
  return staff;
}

export async function GET(request: Request) {
  const staff = await currentStaff(request);
  if (!staff) return Response.json({ error: "Login ChatGPT diperlukan." }, { status: 401 });
  const list = staff.role === "admin" ? await getDb().select().from(staffUsers).orderBy(asc(staffUsers.displayName)) : [];
  const safe = (item: typeof staff) => { const { passwordHash: _passwordHash, ...publicStaff } = item; return publicStaff; };
  return Response.json({ current: safe(staff), staff: list.map(safe) });
}

export async function POST(request: Request) {
  try {
    const current = await currentStaff(request);
    if (!current || current.role !== "admin") return Response.json({ error: "Hanya admin yang dapat mengatur petugas." }, { status: 403 });
    const body = (await request.json()) as { userId?: string; email?: string; phone?: string; displayName?: string; password?: string; role?: Role; reportRecipient?: boolean };
    if (!body.userId?.trim() || !body.displayName?.trim() || !body.password || body.password.length < 6 || !body.role || !roles.includes(body.role)) return Response.json({ error: "User ID, nama, password minimal 6 karakter, dan peran wajib diisi." }, { status: 400 });
    const now = new Date().toISOString();
    const [existing] = await getDb().select({ userId: staffUsers.userId }).from(staffUsers).where(eq(staffUsers.userId, body.userId.trim())).limit(1);
    if (existing) return Response.json({ error: "User ID sudah terdaftar. Gunakan fitur Edit Petugas atau gunakan User ID lain." }, { status: 409 });
    await getDb().insert(staffUsers).values({ userId: body.userId.trim(), email: body.email?.trim() ?? "", phone: body.phone?.trim() ?? "", displayName: body.displayName.trim(), passwordHash: await hashPassword(body.password), role: body.role, reportRecipient: body.reportRecipient ?? false, active: true, createdAt: now, updatedAt: now });
    return Response.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gagal menyimpan petugas.";
    return Response.json({ error: message.includes("no such table") ? "Database petugas belum siap di Cloudflare D1." : `Gagal menyimpan petugas: ${message}` }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const current = await currentStaff(request);
  if (!current || current.role !== "admin") return Response.json({ error: "Hanya admin yang dapat mengatur petugas." }, { status: 403 });
  const body = (await request.json()) as { userId?: string; role?: Role; active?: boolean; password?: string; phone?: string; displayName?: string; email?: string; reportRecipient?: boolean };
  if (!body.userId?.trim() || (body.role !== undefined && !roles.includes(body.role))) return Response.json({ error: "User ID dan peran yang valid wajib diisi." }, { status: 400 });
  if (body.password !== undefined && body.password.length < 6) return Response.json({ error: "Password minimal 6 karakter." }, { status: 400 });
  await getDb().update(staffUsers).set({ ...(body.role ? { role: body.role } : {}), ...(body.active === undefined ? {} : { active: body.active }), ...(body.password ? { passwordHash: await hashPassword(body.password) } : {}), ...(body.phone === undefined ? {} : { phone: body.phone.trim() }), ...(body.displayName === undefined ? {} : { displayName: body.displayName.trim() }), ...(body.email === undefined ? {} : { email: body.email.trim() }), ...(body.reportRecipient === undefined ? {} : { reportRecipient: body.reportRecipient }), updatedAt: new Date().toISOString() }).where(eq(staffUsers.userId, body.userId.trim()));
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  const current = await currentStaff(request);
  if (!current || current.role !== "admin") return Response.json({ error: "Hanya admin yang dapat menghapus petugas." }, { status: 403 });
  const body = (await request.json()) as { userId?: string };
  if (!body.userId?.trim()) return Response.json({ error: "User ID wajib diisi." }, { status: 400 });
  if (body.userId.trim() === current.userId) return Response.json({ error: "Admin yang sedang login tidak dapat menghapus dirinya sendiri." }, { status: 400 });
  await getDb().delete(staffUsers).where(eq(staffUsers.userId, body.userId.trim()));
  return Response.json({ ok: true });
}
