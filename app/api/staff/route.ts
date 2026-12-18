import { asc, eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { staffUsers } from "../../../db/schema";

type Role = "admin" | "inspector" | "ras" | "manager";
const roles: Role[] = ["admin", "inspector", "ras", "manager"];

function actor(request: Request) {
  const userId = request.headers.get("oai-authenticated-user-id");
  const email = request.headers.get("oai-authenticated-user-email") ?? "";
  const displayName = request.headers.get("oai-authenticated-user-full-name") ?? email;
  return userId ? { userId, email, displayName } : null;
}

async function currentStaff(request: Request) {
  const current = actor(request);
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
  return Response.json({ current: staff, staff: list });
}

export async function POST(request: Request) {
  const current = await currentStaff(request);
  if (!current || current.role !== "admin") return Response.json({ error: "Hanya admin yang dapat mengatur petugas." }, { status: 403 });
  const body = (await request.json()) as { userId?: string; email?: string; displayName?: string; role?: Role };
  if (!body.userId?.trim() || !body.displayName?.trim() || !body.role || !roles.includes(body.role)) return Response.json({ error: "User ID, nama, dan peran yang valid wajib diisi." }, { status: 400 });
  const now = new Date().toISOString();
  await getDb().insert(staffUsers).values({ userId: body.userId.trim(), email: body.email?.trim() ?? "", displayName: body.displayName.trim(), role: body.role, active: true, createdAt: now, updatedAt: now });
  return Response.json({ ok: true });
}

export async function PATCH(request: Request) {
  const current = await currentStaff(request);
  if (!current || current.role !== "admin") return Response.json({ error: "Hanya admin yang dapat mengatur petugas." }, { status: 403 });
  const body = (await request.json()) as { userId?: string; role?: Role; active?: boolean };
  if (!body.userId?.trim() || (body.role !== undefined && !roles.includes(body.role))) return Response.json({ error: "User ID dan peran yang valid wajib diisi." }, { status: 400 });
  await getDb().update(staffUsers).set({ ...(body.role ? { role: body.role } : {}), ...(body.active === undefined ? {} : { active: body.active }), updatedAt: new Date().toISOString() }).where(eq(staffUsers.userId, body.userId.trim()));
  return Response.json({ ok: true });
}
