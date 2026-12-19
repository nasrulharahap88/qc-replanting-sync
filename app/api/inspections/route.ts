import { desc, eq } from "drizzle-orm";
import { getDb } from "../../../db";
import {
  calculateScore,
  categoryForScore,
  QC_FORMS,
  type Answer,
  type QcType,
} from "../../../lib/qc-config";
import { inspectionAnswers, inspections, staffUsers } from "../../../db/schema";
import { getAppUser } from "../../../lib/app-auth";

function routeError(error: unknown) {
  const message = error instanceof Error ? error.message : "Unexpected error";
  if (message.includes("no such table")) {
    return "Database belum dimigrasikan. Jalankan `npm run db:generate`, lalu apply migration D1 sebelum deploy.";
  }
  return message;
}

export async function GET() {
  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(inspections)
      .orderBy(desc(inspections.inspectionDate), desc(inspections.createdAt))
      .limit(100);
    const answerRows = await db.select().from(inspectionAnswers);
    const answersByInspection = new Map(answerRows.map((row) => {
      try { return [row.inspectionId, JSON.parse(row.answersJson) as Answer[]]; } catch { return [row.inspectionId, [] as Answer[]]; }
    }));
    return Response.json({ inspections: rows.map((row) => ({ ...row, answers: answersByInspection.get(row.id) ?? [] })) });
  } catch (error) {
    return Response.json({ error: routeError(error) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      id?: string;
      type?: QcType;
      pt?: string;
      kebun?: string;
      afdeling?: string;
      blok?: string;
      samplingPath?: string;
      samplePlant?: string;
      latitude?: number | string | null;
      longitude?: number | string | null;
      inspectionDate?: string;
      activityDate?: string;
      inspector?: string;
      notes?: string;
      answers?: Answer[];
    };

    if (!body.type || !(body.type in QC_FORMS)) {
      return Response.json({ error: "Jenis inspeksi wajib dipilih." }, { status: 400 });
    }
    if (!body.inspectionDate || !body.inspector?.trim() || !body.samplingPath?.trim() || !body.samplePlant?.trim()) {
      return Response.json({ error: "Jalur sampling, pokok sampel, tanggal pemeriksaan, dan pemeriksa wajib diisi." }, { status: 400 });
    }

    const answers = Array.isArray(body.answers) ? body.answers : [];
    const score = calculateScore(body.type, answers);
    const category = categoryForScore(score);
    const now = new Date().toISOString();
    const id = body.id?.trim() || crypto.randomUUID();
    const createdBy = request.headers.get("oai-authenticated-user-id");
    const db = getDb();
    const latitude = body.latitude === null || body.latitude === undefined || body.latitude === "" ? null : Number(body.latitude);
    const longitude = body.longitude === null || body.longitude === undefined || body.longitude === "" ? null : Number(body.longitude);

    await db.insert(inspections).values({
      id,
      type: body.type,
      pt: body.pt?.trim() ?? "",
      kebun: body.kebun?.trim() ?? "",
      afdeling: body.afdeling?.trim() ?? "",
      blok: body.blok?.trim() ?? "",
      samplingPath: body.samplingPath.trim(),
      samplePlant: body.samplePlant.trim(),
      latitude: Number.isFinite(latitude) ? latitude : null,
      longitude: Number.isFinite(longitude) ? longitude : null,
      inspectionDate: body.inspectionDate,
      activityDate: body.activityDate?.trim() || null,
      inspector: body.inspector.trim(),
      score,
      category: category.label,
      decisionNote: category.note,
      notes: body.notes?.trim() ?? "",
      createdBy,
      createdAt: now,
      updatedAt: now,
    });

    await db.insert(inspectionAnswers).values({
      inspectionId: id,
      answersJson: JSON.stringify(answers),
      createdAt: now,
    });

    return Response.json({ inspection: { id, type: body.type, score, category: category.label, decisionNote: category.note } }, { status: 201 });
  } catch (error) {
    return Response.json({ error: routeError(error) }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as { id?: string; role?: "ras" | "manager"; verifierName?: string; signature?: string };
    if (!body.id?.trim() || !body.role || !["ras", "manager"].includes(body.role) || !body.verifierName?.trim() || !body.signature?.startsWith("data:image/")) {
      return Response.json({ error: "ID inspeksi, peran, nama, dan tanda tangan wajib diisi." }, { status: 400 });
    }
    const userId = (await getAppUser(request))?.userId;
    if (!userId) return Response.json({ error: "Login ChatGPT diperlukan." }, { status: 401 });
    const [staff] = await getDb().select().from(staffUsers).where(eq(staffUsers.userId, userId)).limit(1);
    if (!staff?.active || (staff.role !== "admin" && staff.role !== body.role)) return Response.json({ error: "Peran Anda tidak diizinkan melakukan verifikasi ini." }, { status: 403 });
    const now = new Date().toISOString();
    const values = body.role === "ras"
      ? { rasVerifier: body.verifierName.trim(), rasVerifiedAt: now, rasSignature: body.signature, updatedAt: now }
      : { managerVerifier: body.verifierName.trim(), managerVerifiedAt: now, managerSignature: body.signature, updatedAt: now };
    const db = getDb();
    await db.update(inspections).set(values).where(eq(inspections.id, body.id.trim()));
    const [inspection] = await db.select().from(inspections).where(eq(inspections.id, body.id.trim())).limit(1);
    return Response.json({ inspection });
  } catch (error) {
    return Response.json({ error: routeError(error) }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const userId = (await getAppUser(request))?.userId;
    if (!userId) return Response.json({ error: "Login diperlukan." }, { status: 401 });
    const [staff] = await getDb().select().from(staffUsers).where(eq(staffUsers.userId, userId)).limit(1);
    if (!staff?.active || staff.role !== "admin") return Response.json({ error: "Hanya Admin yang dapat menghapus riwayat pemeriksaan." }, { status: 403 });
    const body = (await request.json()) as { id?: string };
    if (!body.id?.trim()) return Response.json({ error: "ID pemeriksaan wajib diisi." }, { status: 400 });
    const db = getDb();
    await db.delete(inspectionAnswers).where(eq(inspectionAnswers.inspectionId, body.id.trim()));
    await db.delete(inspections).where(eq(inspections.id, body.id.trim()));
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ error: routeError(error) }, { status: 500 });
  }
}
