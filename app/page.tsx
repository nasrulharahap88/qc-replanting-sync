"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Database,
  LayoutDashboard,
  Leaf,
  LocateFixed,
  ListChecks,
  MapPin,
  Menu,
  Monitor,
  Plus,
  RefreshCw,
  Smartphone,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import {
  calculateScore,
  categoryForScore,
  QC_FORMS,
  resultOptionsForCriterion,
  scoreForResult,
  type Answer,
  type QcType,
} from "../lib/qc-config";

type Mode = "dashboard" | "new" | "records" | "staff";
type SyncState = "synced" | "syncing" | "offline";
type StaffRole = "admin" | "inspector" | "ras" | "manager";
type StaffUser = { userId: string; email: string; phone?: string; displayName: string; role: StaffRole; active: boolean; reportRecipient?: boolean; createdAt?: string; updatedAt?: string };
type ReportRecipient = { id: number; displayName: string; email: string; active: boolean; createdAt?: string; updatedAt?: string };

type InspectionRecord = {
  id: string;
  type: string;
  pt: string;
  kebun: string;
  afdeling: string;
  blok: string;
  samplingPath: string;
  samplePlant: string;
  latitude: number | null;
  longitude: number | null;
  rasVerifier?: string | null;
  rasVerifiedAt?: string | null;
  rasSignature?: string | null;
  managerVerifier?: string | null;
  managerVerifiedAt?: string | null;
  managerSignature?: string | null;
  answers?: Answer[];
  inspectionDate: string;
  activityDate?: string | null;
  inspector: string;
  score: number;
  category: string;
  decisionNote: string;
  notes: string;
  createdAt: string;
  pending?: boolean;
};

type InspectionForm = {
  pt: string;
  kebun: string;
  afdeling: string;
  blok: string;
  samplingPath: string;
  samplePlant: string;
  latitude: string;
  longitude: string;
  inspectionDate: string;
  activityDate: string;
  inspector: string;
  notes: string;
};

const today = new Date().toISOString().slice(0, 10);
const PENDING_KEY = "qc-replanting-pending";
const samplingPathOptions = Array.from({ length: 14 }, (_, index) => String(3 + index * 10));
const samplePlantOptions = [5, 10, 15, 20, 25].map(String);
const afdelingOptions = Array.from({ length: 10 }, (_, index) => String(index + 1));

function newAnswers(type: QcType) {
  return Object.fromEntries(
    QC_FORMS[type].criteria.map((criterion) => [criterion.key, { key: criterion.key, passCount: 0, sampleCount: 5, result: "", followUp: "" }])
  ) as Record<string, Answer>;
}

function scoreTone(score: number) {
  if (score >= 95) return "good";
  if (score >= 90) return "fair";
  if (score >= 85) return "poor";
  return "critical";
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  const dateText = new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric" }).format(date);
  if (value.includes("T")) {
    const timeText = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(date);
    return `${dateText}, ${timeText}`;
  }
  return dateText;
}

function shortType(type: string) {
  return QC_FORMS[type as QcType]?.shortLabel ?? type;
}

function blockKey(record: InspectionRecord) {
  return [record.type, record.pt, record.kebun, record.afdeling, record.blok, record.inspectionDate].join("|");
}

function aggregateBlockRecord(source: InspectionRecord, records: InspectionRecord[]): InspectionRecord {
  const form = QC_FORMS[source.type as QcType];
  const group = records.filter((record) => blockKey(record) === blockKey(source));
  if (!form || group.length <= 1) return source;
  const answers = form.criteria.map((criterion) => {
    const scores = group.map((record) => {
      const answer = record.answers?.find((item) => item.key === criterion.key);
      const selectedScore = scoreForResult(source.type as QcType, criterion.key, answer?.result ?? "");
      const sampleCount = Math.max(0, answer?.sampleCount ?? 0);
      const passCount = Math.min(sampleCount, Math.max(0, answer?.passCount ?? 0));
      return selectedScore ?? (sampleCount ? (passCount / sampleCount) * 100 : 0);
    });
    const itemScore = scores.reduce((sum, value) => sum + value, 0) / Math.max(1, scores.length);
    const options = resultOptionsForCriterion(source.type as QcType, criterion.key);
    const optionIndex = Math.max(0, Math.min(options.length - 1, Math.round((100 - itemScore) / 100 * (options.length - 1))));
    return { key: criterion.key, passCount: itemScore >= 100 ? 1 : 0, sampleCount: 1, result: options[optionIndex], followUp: itemScore >= 100 ? "Standar tercapai" : "Tindak lanjut dan pemeriksaan ulang" };
  });
  const score = form.criteria.reduce((sum, criterion) => {
    const answer = answers.find((item) => item.key === criterion.key);
    return sum + (scoreForResult(source.type as QcType, criterion.key, answer?.result ?? "") ?? 0) * criterion.weight;
  }, 0);
  const category = categoryForScore(score);
  const notes = Array.from(new Set(group.map((record) => record.notes).filter(Boolean))).join("\n");
  return { ...source, samplingPath: `${group.length} jalur/baris · ${group.length} pokok sampel`, samplePlant: `${group.length} pokok sampel`, score, category: category.label, decisionNote: `${category.note} Jumlah pokok sampel diperiksa dalam blok: ${group.length}.`, notes, answers };
}

function aggregateBlockRecords(records: InspectionRecord[]) {
  const seen = new Set<string>();
  return records.filter((record) => {
    const key = blockKey(record);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map((record) => aggregateBlockRecord(record, records));
}

export default function Home() {
  const [mode, setMode] = useState<Mode>("dashboard");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [reportId, setReportId] = useState<string | null>(null);
  const [reportPreview, setReportPreview] = useState<InspectionRecord | null>(null);
  const [selectedType, setSelectedType] = useState<QcType>("land-clearing");
  const [records, setRecords] = useState<InspectionRecord[]>([]);
  const [viewer, setViewer] = useState<StaffUser | null>(null);
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [syncState, setSyncState] = useState<SyncState>("syncing");
  const [syncMessage, setSyncMessage] = useState("Menghubungkan ke D1...");
  const [pendingCount, setPendingCount] = useState(() => {
    if (typeof window === "undefined") return 0;
    try {
      return (JSON.parse(window.localStorage.getItem(PENDING_KEY) || "[]") as unknown[]).length;
    } catch {
      return 0;
    }
  });
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [form, setForm] = useState<InspectionForm>({ pt: "", kebun: "", afdeling: "", blok: "", samplingPath: "", samplePlant: "", latitude: "", longitude: "", inspectionDate: today, activityDate: today, inspector: "", notes: "" });
  const [locationMessage, setLocationMessage] = useState("Lokasi belum diambil");
  const [answers, setAnswers] = useState<Record<string, Answer>>(() => newAnswers("land-clearing"));

  const activeForm = QC_FORMS[selectedType];
  const answerList = Object.values(answers);
  const score = calculateScore(selectedType, answerList);
  const category = categoryForScore(score);
  const blockRecords = aggregateBlockRecords(records);
  const averageScore = blockRecords.length ? blockRecords.reduce((sum, record) => sum + Number(record.score || 0), 0) / blockRecords.length : 0;
  const criticalCount = blockRecords.filter((record) => Number(record.score) < 85).length;

  async function syncPending() {
    const raw = window.localStorage.getItem(PENDING_KEY);
    if (!raw) return;
    let pending: unknown[] = [];
    try {
      pending = JSON.parse(raw) as unknown[];
    } catch {
      window.localStorage.removeItem(PENDING_KEY);
    }
    if (!pending.length) return;
    setSyncState("syncing");
    const remaining: unknown[] = [];
    for (const payload of pending) {
      try {
        const response = await fetch("/api/inspections", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
        if (!response.ok) remaining.push(payload);
      } catch {
        remaining.push(payload);
      }
    }
    window.localStorage.setItem(PENDING_KEY, JSON.stringify(remaining));
    setPendingCount(remaining.length);
    if (!remaining.length) {
      setSyncState("synced");
      setSyncMessage("Semua perubahan tersinkron");
      await loadRecords();
    } else {
      setSyncState("offline");
      setSyncMessage(`${remaining.length} inspeksi menunggu koneksi`);
    }
  }

  async function loadRecords() {
    setSyncState("syncing");
    try {
      const response = await fetch("/api/inspections", { cache: "no-store" });
      const data = (await response.json()) as { inspections?: InspectionRecord[]; error?: string };
      if (!response.ok) throw new Error(data.error || "Gagal membaca database");
      setRecords(data.inspections ?? []);
      setSyncState("synced");
      setSyncMessage("Tersinkron dengan D1");
      await syncPending();
    } catch (error) {
      setSyncState("offline");
      setSyncMessage(error instanceof Error ? error.message : "Mode offline aktif");
    }
  }

  async function loadStaff() {
    try {
      const response = await fetch("/api/staff", { cache: "no-store" });
      const data = (await response.json()) as { current?: StaffUser; staff?: StaffUser[] };
      if (response.ok) { setViewer(data.current ?? null); setStaff(data.staff ?? []); if (data.current?.role === "inspector") { resetForm(); setMode("new"); } if (data.current?.role === "ras" || data.current?.role === "manager") setMode("records"); }
    } catch { /* The inspection dashboard remains usable without the optional staff panel. */ }
  }

  useEffect(() => {
    void loadRecords();
    const onOnline = () => void syncPending();
    const previousTitle = document.title;
    const onBeforePrint = () => { document.title = ""; };
    const onAfterPrint = () => { document.title = previousTitle; };
    window.addEventListener("online", onOnline);
    window.addEventListener("beforeprint", onBeforePrint);
    window.addEventListener("afterprint", onAfterPrint);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("beforeprint", onBeforePrint);
      window.removeEventListener("afterprint", onAfterPrint);
    };
    // The functions intentionally run once on mount and are not event dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function resetForm(type: QcType = selectedType) {
    setSelectedType(type);
    setAnswers(newAnswers(type));
    setForm((current) => ({ ...current, samplePlant: samplePlantOptions[0], inspectionDate: today, activityDate: today, notes: "" }));
  }

  function updateAnswerResult(key: string, value: string) {
    setAnswers((current) => ({ ...current, [key]: { ...current[key], result: value } }));
  }

  function changeSamplingPoint(field: "samplingPath" | "samplePlant", value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setAnswers(newAnswers(selectedType));
  }

  function captureLocation() {
    if (!navigator.geolocation) {
      setLocationMessage("Perangkat tidak mendukung GPS");
      return;
    }
    setLocationMessage("Mengambil lokasi...");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setForm((current) => ({ ...current, latitude: position.coords.latitude.toFixed(6), longitude: position.coords.longitude.toFixed(6) }));
        setLocationMessage("Lokasi berhasil diambil");
      },
      () => setLocationMessage("Lokasi tidak tersedia. Aktifkan izin lokasi."),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 }
    );
  }

  async function submitInspection(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form.inspector.trim() || !form.samplingPath.trim() || !form.samplePlant.trim()) {
      setNotice({ tone: "error", text: "Jalur sampling, pokok sampel, dan nama pemeriksa wajib diisi." });
      return;
    }
    const payload = { id: crypto.randomUUID(), type: selectedType, ...form, answers: answerList };
    const optimistic: InspectionRecord = { id: payload.id, type: selectedType, pt: form.pt, kebun: form.kebun, afdeling: form.afdeling, blok: form.blok, samplingPath: form.samplingPath, samplePlant: form.samplePlant, latitude: Number(form.latitude) || null, longitude: Number(form.longitude) || null, inspectionDate: form.inspectionDate, activityDate: form.activityDate, inspector: form.inspector, score, category: category.label, decisionNote: category.note, notes: form.notes, answers: answerList, createdAt: new Date().toISOString() };
    try {
      setSyncState("syncing");
      const response = await fetch("/api/inspections", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Data gagal disimpan");
      setRecords((current) => [optimistic, ...current]);
      setSyncState("synced");
      setSyncMessage("Inspeksi tersimpan ke D1");
      setNotice({ tone: "success", text: `${activeForm.label} berhasil disimpan dan dapat dilihat di web.` });
      sendInspectionWhatsAppNotices(optimistic);
      setMode("dashboard");
      resetForm();
    } catch {
      const existing = JSON.parse(window.localStorage.getItem(PENDING_KEY) || "[]") as unknown[];
      window.localStorage.setItem(PENDING_KEY, JSON.stringify([...existing, payload]));
      setPendingCount(existing.length + 1);
      setRecords((current) => [{ ...optimistic, pending: true }, ...current]);
      setSyncState("offline");
      setSyncMessage("Disimpan di perangkat; akan disinkron saat online");
      setNotice({ tone: "success", text: "Koneksi belum tersedia. Data disimpan di perangkat dan akan dikirim otomatis saat online." });
      setMode("dashboard");
      resetForm();
    }
  }

  function openNew(type: QcType = selectedType) {
    resetForm(type);
    setMode("new");
    setMobileMenu(false);
  }

  function sendInspectionWhatsAppNotices(inspection: InspectionRecord) {
    const targets = staff.filter((item) => (item.role === "ras" || item.role === "manager") && item.phone);
    const notice = `PEMBERITAHUAN PEMERIKSAAN QC REPLANTING\n\nPemeriksaan: ${QC_FORMS[inspection.type as QcType]?.label ?? inspection.type}\nPT/Kebun: ${inspection.pt || "—"} / ${inspection.kebun || "—"}\nAfdeling/Blok: ${inspection.afdeling || "—"} / ${inspection.blok || "—"}\nPemeriksa: ${inspection.inspector || "—"}\nNilai QC: ${Number(inspection.score).toFixed(1)}%\nKategori: ${inspection.category}\n\nPemeriksaan baru telah disimpan. Mohon dilakukan verifikasi hasil pemeriksaan.`;
    targets.forEach((item) => { const rawPhone = (item.phone || "").replace(/[^0-9]/g, ""); const phone = rawPhone.startsWith("0") ? `62${rawPhone.slice(1)}` : rawPhone; if (phone) window.open(`https://wa.me/${phone}?text=${encodeURIComponent(notice)}`, "_blank", "noopener,noreferrer"); });
  }

  function previewReport() {
    setReportPreview({ id: "preview", type: selectedType, pt: form.pt, kebun: form.kebun, afdeling: form.afdeling, blok: form.blok, samplingPath: form.samplingPath || "—", samplePlant: form.samplePlant || "—", latitude: Number(form.latitude) || null, longitude: Number(form.longitude) || null, inspectionDate: form.inspectionDate, activityDate: form.activityDate, inspector: form.inspector, score, category: category.label, decisionNote: category.note, notes: form.notes, answers: answerList, createdAt: new Date().toISOString() });
  }

  async function logout() {
    await fetch("/api/auth", { method: "DELETE" });
    window.location.reload();
  }

  if (!viewer) return <LoginScreen onLogin={loadStaff} />;

  return (
    <main data-role={viewer.role} className={`min-h-screen bg-[#f6f8f5] text-[#17352b] ${sidebarOpen ? "md:pl-64" : "md:pl-0"}`}>
      <button onClick={() => setSidebarOpen(true)} className={`${sidebarOpen ? "hidden" : "flex"} fixed left-4 top-5 z-50 h-11 w-11 items-center justify-center rounded-2xl border border-white/70 bg-white/70 text-[#0f6048] shadow-[0_12px_30px_rgb(31_65_49/14%)] backdrop-blur-xl`} aria-label="Buka sidebar"><Menu size={19} /></button>
      <aside className={`${sidebarOpen ? "md:flex" : "hidden"} fixed inset-y-4 left-4 z-40 w-56 flex-col rounded-[24px] border border-white/80 bg-gradient-to-b from-[#f8fcf9]/95 via-[#edf7ef]/92 to-[#dfeee3]/95 p-3 shadow-[0_20px_45px_rgb(31_65_49/14%)] backdrop-blur-2xl print:hidden`}><div className="flex items-center justify-between"><button className="flex items-center gap-3 rounded-2xl px-3 py-3 text-left" onClick={() => { setMode("dashboard"); setSidebarOpen(false); }}><span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#0f6048] text-white shadow-[0_10px_24px_rgb(15_96_72/25%)]"><Leaf size={22} /></span><span><span className="block text-[15px] font-black">QC Replanting</span><span className="block text-[10px] font-bold uppercase tracking-[0.16em] text-[#71867a]">Field sync</span></span></button><button onClick={() => setSidebarOpen(false)} className="grid h-8 w-8 place-items-center rounded-xl text-[#71867a] hover:bg-white" aria-label="Tutup sidebar"><ChevronRight size={17} className="rotate-180" /></button></div><div className="my-5 h-px bg-[#dbe6dd]" /><p className="px-3 text-[10px] font-black uppercase tracking-[0.16em] text-[#81958a]">Navigasi utama</p><nav className="mt-3 grid gap-2"><NavButton active={mode === "dashboard"} icon={<LayoutDashboard size={17} />} label="Dashboard" onClick={() => { setMode("dashboard"); setSidebarOpen(false); }} /><NavButton active={mode === "new"} icon={<ClipboardCheck size={17} />} label="Input QC" onClick={() => { openNew(); setSidebarOpen(false); }} /><NavButton active={mode === "records"} icon={<ListChecks size={17} />} label="Riwayat" onClick={() => { setMode("records"); setSidebarOpen(false); }} />{viewer?.role === "admin" && <NavButton active={mode === "staff"} icon={<Database size={17} />} label="Pengaturan" onClick={() => { setMode("staff"); setSidebarOpen(false); }} />}</nav><button onClick={() => void logout()} className="mt-3 rounded-xl border border-[#dbe6dd] bg-white/70 px-3 py-2.5 text-left text-xs font-extrabold text-[#a6493b]">Keluar dari aplikasi</button><div className="mt-auto rounded-2xl border border-[#dbe6dd] bg-white/70 p-3"><p className="text-[10px] font-black uppercase tracking-[0.14em] text-[#81958a]">Status sinkronisasi</p><div className="mt-2"><SyncChip state={syncState} message={syncMessage} pendingCount={pendingCount} /></div></div></aside>
      <header className="sticky top-0 z-30 border-b border-[#dbe6dd] bg-[#f6f8f5]/95 backdrop-blur-xl md:hidden print:hidden">
        <div className="mx-auto flex h-[72px] max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-8">
          <button className="flex items-center gap-3 text-left" onClick={() => setMode("dashboard")} aria-label="Kembali ke dashboard"><span className="grid h-10 w-10 place-items-center rounded-2xl bg-[#0f6048] text-white shadow-[0_8px_20px_rgb(15_96_72/25%)]"><Leaf size={21} /></span><span><span className="block text-[15px] font-extrabold tracking-[-0.02em]">QC Replanting</span><span className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#71867a]">Field sync</span></span></button>
          <nav className="hidden items-center gap-1 rounded-2xl border border-[#dbe6dd] bg-white/70 p-1 md:flex"><NavButton active={mode === "dashboard"} icon={<LayoutDashboard size={16} />} label="Dashboard" onClick={() => setMode("dashboard")} /><NavButton active={mode === "new"} icon={<ClipboardCheck size={16} />} label="Input QC" onClick={() => openNew()} /><NavButton active={mode === "records"} icon={<ListChecks size={16} />} label="Riwayat" onClick={() => setMode("records")} /><NavButton active={mode === "staff"} icon={<Database size={16} />} label="Petugas" onClick={() => setMode("staff")} /></nav>
          <div className="hidden items-center gap-3 sm:flex"><SyncChip state={syncState} message={syncMessage} pendingCount={pendingCount} /><button className="grid h-10 w-10 place-items-center rounded-xl border border-[#dbe6dd] bg-white text-[#557063] transition hover:border-[#0f6048] hover:text-[#0f6048]" onClick={() => void loadRecords()} title="Refresh data" aria-label="Refresh data"><RefreshCw size={17} /></button></div>
          <button className="grid h-10 w-10 place-items-center rounded-xl border border-[#dbe6dd] bg-white md:hidden" onClick={() => setMobileMenu((open) => !open)} aria-label="Buka menu">{mobileMenu ? <X size={19} /> : <Menu size={19} />}</button>
        </div>
        {mobileMenu && <div className="border-t border-[#dbe6dd] bg-white px-4 py-3 md:hidden"><div className="grid gap-2"><NavButton active={mode === "dashboard"} icon={<LayoutDashboard size={16} />} label="Dashboard" onClick={() => { setMode("dashboard"); setMobileMenu(false); }} /><NavButton active={mode === "new"} icon={<ClipboardCheck size={16} />} label="Input QC" onClick={() => openNew()} /><NavButton active={mode === "records"} icon={<ListChecks size={16} />} label="Riwayat" onClick={() => { setMode("records"); setMobileMenu(false); }} /><NavButton active={mode === "staff"} icon={<Database size={16} />} label="Petugas" onClick={() => { setMode("staff"); setMobileMenu(false); }} /></div><div className="mt-3 sm:hidden"><SyncChip state={syncState} message={syncMessage} pendingCount={pendingCount} /></div></div>}
      </header>
      <div className="mx-auto max-w-[1440px] px-4 py-7 sm:px-8 sm:py-10">
        {notice && <div className={`mb-5 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${notice.tone === "success" ? "border-[#b9dfc8] bg-[#effaf1] text-[#22643d]" : "border-[#f1c4bd] bg-[#fff4f1] text-[#9d4235]"}`}><span className="flex items-center gap-2">{notice.tone === "success" ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}{notice.text}</span><button onClick={() => setNotice(null)} aria-label="Tutup notifikasi"><X size={17} /></button></div>}
        {reportId ? <InspectionReport record={records.find((record) => record.id === reportId)} allRecords={records} onBack={() => setReportId(null)} onUpdated={(updated) => { setRecords((current) => current.map((record) => record.id === updated.id ? { ...record, ...updated } : record)); }} /> : reportPreview ? <InspectionReport record={reportPreview} allRecords={[]} preview onBack={() => setReportPreview(null)} onUpdated={() => undefined} /> : <>{mode === "dashboard" && <Dashboard records={blockRecords} averageScore={averageScore} criticalCount={criticalCount} onNew={() => openNew()} onType={openNew} />}{mode === "records" && <Records records={blockRecords} onNew={() => openNew()} onReport={(id) => setReportId(id)} />}{mode === "staff" && (viewer?.role === "admin" ? <StaffManagement staff={staff} onRefresh={loadStaff} /> : <StaffAccessNotice onLogin={loadStaff} />)}{mode === "new" && <InspectionFormView type={selectedType} form={form} setForm={setForm} answers={answers} activeForm={activeForm} score={score} category={category} updateAnswerResult={updateAnswerResult} changeSamplingPoint={changeSamplingPoint} captureLocation={captureLocation} locationMessage={locationMessage} onType={(type) => resetForm(type)} onCancel={() => setMode("dashboard")} onSubmit={submitInspection} onPreview={previewReport} />}</>}
      </div>
    </main>
  );
}

function NavButton({ active, icon, label, onClick }: { active: boolean; icon: React.ReactNode; label: string; onClick: () => void }) {
  return <button onClick={onClick} className={`group relative flex items-center gap-3 overflow-hidden rounded-xl px-3 py-2.5 text-sm font-bold transition-all duration-300 ease-out hover:-translate-y-0.5 hover:shadow-[0_8px_18px_rgb(31_65_49/8%)] active:scale-[0.98] ${active ? "bg-gradient-to-r from-[#0f6048] to-[#197957] text-white shadow-[0_8px_20px_rgb(15_96_72/22%)] ring-1 ring-[#8fc7a0]/50" : "text-[#60786d] hover:bg-white/75 hover:text-[#17352b]"}`}><span className={`transition-transform duration-300 ${active ? "scale-105" : "group-hover:translate-x-0.5 group-hover:rotate-[-3deg]"}`}>{icon}</span><span className="flex-1">{label}</span>{active && <span className="h-1.5 w-1.5 rounded-full bg-[#c8efcf] shadow-[0_0_10px_rgb(200_239_207/90%)] animate-pulse" />}</button>;
}

function SyncChip({ state, message, pendingCount }: { state: SyncState; message: string; pendingCount: number }) {
  const offline = state === "offline";
  return <div className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${offline ? "border-[#efcf9e] bg-[#fff9eb] text-[#956a20]" : "border-[#cce5d3] bg-[#f1fbf2] text-[#2e7250]"}`}><span className="grid h-6 w-6 place-items-center rounded-lg bg-white/70">{offline ? <WifiOff size={14} /> : state === "syncing" ? <RefreshCw className="animate-spin" size={14} /> : <Wifi size={14} />}</span><span>{pendingCount ? `${pendingCount} pending` : message}</span></div>;
}

function Dashboard({ records, averageScore, criticalCount, onNew, onType }: { records: InspectionRecord[]; averageScore: number; criticalCount: number; onNew: () => void; onType: (type: QcType) => void }) {
  const recent = records.slice(0, 5);
  if (records.length >= 0) return <section className="space-y-7"><DashboardSummaryTable records={records} /><DashboardMap records={records} /></section>;
  return <section className="space-y-7"><DashboardSummary records={records} /><div className="grid gap-6 lg:grid-cols-[1.35fr_0.65fr]"><div className="relative overflow-hidden rounded-[28px] bg-[#0f6048] px-6 py-7 text-white shadow-[0_18px_45px_rgb(15_96_72/18%)] sm:px-9 sm:py-9"><div className="absolute -right-16 -top-20 h-60 w-60 rounded-full border-[22px] border-white/10" /><div className="absolute -bottom-28 right-20 h-64 w-64 rounded-full border-[22px] border-white/5" /><p className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-[#bce7c8]">Sistem kontrol kualitas replanting</p><h1 className="max-w-xl text-3xl font-black tracking-[-0.045em] sm:text-5xl">Dari kebun ke dashboard, tetap satu data.</h1><p className="mt-4 max-w-xl text-sm leading-6 text-[#d2f1d9] sm:text-base">Input inspeksi dari lapangan lewat mobile. Supervisor melihat skor, kategori, dan riwayat yang sama melalui web.</p><div className="mt-7 flex flex-wrap gap-3"><button onClick={onNew} className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-extrabold text-[#0f6048] transition hover:bg-[#e8f7eb]"><Plus size={17} /> Mulai inspeksi</button><span className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-4 py-3 text-sm font-semibold text-[#d2f1d9]"><Database size={16} /> D1 sync ready</span></div></div><div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-1"><Metric label="Total inspeksi" value={String(records.length)} note="tersimpan di workspace" icon={<ClipboardCheck size={18} />} /><Metric label="Rata-rata nilai" value={records.length ? `${averageScore.toFixed(1)}%` : "—"} note="dari seluruh inspeksi" icon={<Activity size={18} />} /><Metric label="Perlu tindak lanjut" value={String(criticalCount)} note="nilai di bawah 85%" icon={<AlertTriangle size={18} />} accent={criticalCount > 0} /></div></div><div className="flex items-end justify-between gap-4"><div><p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#71867a]">Quick start</p><h2 className="mt-1 text-2xl font-black tracking-[-0.035em]">Pilih form QC</h2></div><div className="hidden items-center gap-2 text-xs font-semibold text-[#71867a] sm:flex"><Smartphone size={16} /> Mobile friendly <span className="mx-1">•</span><Monitor size={16} /> Web dashboard</div></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{(Object.entries(QC_FORMS) as [QcType, (typeof QC_FORMS)[QcType]][]).map(([type, item], index) => <button key={type} onClick={() => onType(type)} className="group rounded-2xl border border-[#dbe6dd] bg-white p-5 text-left shadow-[0_8px_22px_rgb(31_65_49/4%)] transition hover:-translate-y-0.5 hover:border-[#77b88b] hover:shadow-[0_14px_30px_rgb(31_65_49/9%)]"><div className={`mb-5 grid h-10 w-10 place-items-center rounded-xl ${index % 2 ? "bg-[#fff4dc] text-[#b57a20]" : "bg-[#e9f7eb] text-[#0f6048]"}`}><span className="text-sm font-black">0{index + 1}</span></div><h3 className="font-extrabold text-[#17352b]">{item.label}</h3><p className="mt-2 min-h-10 text-xs leading-5 text-[#72857b]">{item.description}</p><span className="mt-4 inline-flex items-center gap-1 text-xs font-extrabold text-[#0f6048]">Buka form <ChevronRight size={14} className="transition group-hover:translate-x-0.5" /></span></button>)}</div><section className="rounded-[24px] border border-[#dbe6dd] bg-white p-5 shadow-[0_8px_22px_rgb(31_65_49/4%)] sm:p-7"><div className="flex items-center justify-between gap-3"><div><p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#71867a]">Monitoring</p><h2 className="mt-1 text-xl font-black tracking-[-0.03em]">Inspeksi terbaru</h2></div><button onClick={() => onType("land-clearing")} className="hidden items-center gap-1 text-sm font-extrabold text-[#0f6048] sm:flex">Lihat semua <ChevronRight size={16} /></button></div>{recent.length ? <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[660px] text-left text-sm"><thead className="border-b border-[#e5eee7] text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#81958a]"><tr><th className="pb-3">Form</th><th className="pb-3">Lokasi</th><th className="pb-3">Pemeriksa</th><th className="pb-3">Tanggal</th><th className="pb-3 text-right">Nilai</th></tr></thead><tbody>{recent.map((record) => <RecordRow key={record.id} record={record} />)}</tbody></table></div> : <EmptyState onNew={onNew} />}</section></section>;
}

function DashboardLocalMap({ points }: { points: InspectionRecord[] }) {
  const latitudes = points.map((record) => Number(record.latitude));
  const longitudes = points.map((record) => Number(record.longitude));
  const minLat = Math.min(...latitudes);
  const maxLat = Math.max(...latitudes);
  const minLon = Math.min(...longitudes);
  const maxLon = Math.max(...longitudes);
  const latRange = Math.max(maxLat - minLat, 0.0001);
  const lonRange = Math.max(maxLon - minLon, 0.0001);
  return <div className="mt-5 rounded-2xl border border-[#dbe6dd] bg-[#f7fbf8] p-4"><p className="text-xs font-extrabold uppercase tracking-[0.12em] text-[#71867a]">Peta lokal</p><svg viewBox="0 0 720 280" className="mt-3 h-[280px] w-full" role="img" aria-label="Peta lokal titik GPS"><rect x="0" y="0" width="720" height="280" rx="18" fill="#eaf5ec" /><path d="M40 220H680M40 150H680M40 80H680M160 30V250M300 30V250M440 30V250M580 30V250" stroke="#c8dfce" strokeDasharray="4 6" />{points.map((record, index) => { const x = 50 + ((Number(record.longitude) - minLon) / lonRange) * 620; const y = 235 - ((Number(record.latitude) - minLat) / latRange) * 200; return <g key={record.id}><circle cx={x} cy={y} r="8" fill="#0f6048" stroke="#ffffff" strokeWidth="3" /><text x={x + 11} y={y + 4} fontSize="12" fill="#315447">{index + 1}</text></g>; })}</svg><p className="mt-2 text-xs text-[#72857b]">Peta lokal menampilkan seluruh titik GPS tanpa mengirim koordinat ke pihak ketiga.</p></div>;
}

function DashboardMap({ records }: { records: InspectionRecord[] }) {
  const points = records.filter((record) => record.latitude !== null && record.longitude !== null && Number.isFinite(Number(record.latitude)) && Number.isFinite(Number(record.longitude)));
  const hasPoints = points.length > 0;
  const latitude = hasPoints ? points.reduce((sum, record) => sum + Number(record.latitude), 0) / points.length : -2;
  const longitude = hasPoints ? points.reduce((sum, record) => sum + Number(record.longitude), 0) / points.length : 117;
  const padding = hasPoints ? 0.01 : 20;
  const bbox = `${longitude - padding},${latitude - padding},${longitude + padding},${latitude + padding}`;
  const mapUrl = hasPoints ? `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${latitude}%2C${longitude}` : `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik`;
  return <section className="rounded-[24px] border border-[#dbe6dd] bg-white p-5 shadow-[0_8px_22px_rgb(31_65_49/4%)] sm:p-7"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#71867a]">Peta lokasi GPS</p><h2 className="mt-1 text-2xl font-black">Sebaran titik pemeriksaan</h2></div><span className="text-xs font-semibold text-[#81958a]">{points.length} titik tersimpan</span></div>{hasPoints && <DashboardLocalMap points={points} />}<iframe title="Peta lokasi pemeriksaan" src={mapUrl} className="mt-5 h-[360px] w-full rounded-2xl border border-[#dbe6dd]" loading="lazy" /><div className="mt-4 grid gap-2 text-xs text-[#60786d] sm:grid-cols-2">{points.slice(0, 10).map((record) => <a key={record.id} href={`https://www.openstreetmap.org/?mlat=${record.latitude}&mlon=${record.longitude}#map=17/${record.latitude}/${record.longitude}`} target="_blank" rel="noreferrer" className="rounded-xl bg-[#fbfdfb] px-3 py-2 hover:bg-[#edf7ef]">{shortType(record.type)} · Jalur {record.samplingPath} · {Number(record.latitude).toFixed(6)}, {Number(record.longitude).toFixed(6)}</a>)}</div></section>;
}

function DashboardSummaryTable({ records }: { records: InspectionRecord[] }) {
  const summary = (Object.keys(QC_FORMS) as QcType[]).map((type) => {
    const items = records.filter((record) => record.type === type).sort((a, b) => String(a.inspectionDate).localeCompare(String(b.inspectionDate)));
    const first = Number(items[0]?.score ?? 0);
    const latest = Number(items[items.length - 1]?.score ?? 0);
    return { type, label: QC_FORMS[type].shortLabel, count: items.length, first, latest, change: latest - first };
  });
  return <section className="space-y-5"><div className="overflow-x-auto rounded-[24px] border border-[#dbe6dd] bg-white p-5 shadow-[0_8px_22px_rgb(31_65_49/4%)] sm:p-7"><div><p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#71867a]">Summary hasil QC</p><h1 className="mt-1 text-3xl font-black tracking-[-0.04em]">Ringkasan pekerjaan</h1></div>{records.length ? <table className="mt-5 w-full min-w-[760px] text-left text-sm"><thead className="border-b border-[#e5eee7] text-[10px] font-extrabold uppercase tracking-[0.1em] text-[#81958a]"><tr><th className="pb-3">Pekerjaan</th><th className="pb-3">Jumlah QC</th><th className="pb-3">Nilai awal</th><th className="pb-3">Nilai terbaru</th><th className="pb-3">Perubahan</th><th className="pb-3">Status</th></tr></thead><tbody>{summary.map((item) => <tr key={item.type} className="border-b border-[#eef3ef] last:border-0"><td className="py-3 font-extrabold text-[#315447]">{item.label}</td><td className="py-3 text-[#60786d]">{item.count}</td><td className="py-3 text-[#60786d]">{item.first.toFixed(1)}%</td><td className="py-3 font-bold text-[#0f6048]">{item.latest.toFixed(1)}%</td><td className={`py-3 font-black ${item.change >= 0 ? "text-[#2e7250]" : "text-[#a64b3d]"}`}>{item.change >= 0 ? "+" : ""}{item.change.toFixed(1)}%</td><td className="py-3">{item.latest >= 95 ? "Baik" : "Perlu tindak lanjut"}</td></tr>)}</tbody></table> : <p className="mt-5 rounded-2xl border border-dashed border-[#c9dbce] bg-[#fbfdfb] px-4 py-6 text-center text-sm text-[#72857b]">Tabel akan terisi otomatis setelah pemeriksaan disimpan.</p>}</div><div className="rounded-[24px] border border-[#dbe6dd] bg-white p-5 shadow-[0_8px_22px_rgb(31_65_49/4%)] sm:p-7"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#71867a]">Grafik</p><h2 className="mt-1 text-2xl font-black">Peningkatan setiap pekerjaan</h2></div></div>{records.length ? <div className="mt-6 grid gap-5 lg:grid-cols-2">{summary.map((item) => <div key={item.type} className="rounded-2xl border border-[#e4eee6] bg-[#fbfdfb] p-4"><div className="flex items-center justify-between"><span className="font-extrabold text-[#315447]">{item.label}</span><span className={`text-xs font-black ${item.change >= 0 ? "text-[#2e7250]" : "text-[#a64b3d]"}`}>{item.change >= 0 ? "+" : ""}{item.change.toFixed(1)}%</span></div><div className="mt-4 space-y-3 text-xs"><div className="flex items-center gap-3"><span className="w-14 text-[#81958a]">Awal</span><div className="h-4 flex-1 rounded-full bg-[#edf1ed]"><div className="h-4 rounded-full bg-[#9bc9a8]" style={{ width: `${Math.max(0, Math.min(100, item.first))}%` }} /></div><b className="w-12 text-right">{item.first.toFixed(1)}%</b></div><div className="flex items-center gap-3"><span className="w-14 font-bold text-[#315447]">Terbaru</span><div className="h-4 flex-1 rounded-full bg-[#edf1ed]"><div className="h-4 rounded-full bg-[#0f6048]" style={{ width: `${Math.max(0, Math.min(100, item.latest))}%` }} /></div><b className="w-12 text-right text-[#0f6048]">{item.latest.toFixed(1)}%</b></div></div></div>)}</div> : <p className="mt-5 rounded-2xl border border-dashed border-[#c9dbce] bg-[#fbfdfb] px-4 py-6 text-center text-sm text-[#72857b]">Grafik akan muncul otomatis setelah pemeriksaan pertama disimpan.</p>}</div></section>;
}

function DashboardSummary({ records }: { records: InspectionRecord[] }) {
  const summary = (Object.keys(QC_FORMS) as QcType[]).map((type) => {
    const items = records.filter((record) => record.type === type).sort((a, b) => String(a.inspectionDate).localeCompare(String(b.inspectionDate)));
    const first = Number(items[0]?.score ?? 0);
    const latest = Number(items[items.length - 1]?.score ?? 0);
    return { type, label: QC_FORMS[type].shortLabel, count: items.length, first, latest, change: latest - first };
  });
  return <section className="rounded-[24px] border border-[#dbe6dd] bg-white p-5 shadow-[0_8px_22px_rgb(31_65_49/4%)] sm:p-7"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#71867a]">Summary hasil QC</p><h2 className="mt-1 text-2xl font-black tracking-[-0.035em]">Grafik peningkatan setiap pekerjaan</h2></div><p className="text-xs font-semibold text-[#81958a]">Awal dibanding pemeriksaan terbaru</p></div>{records.length ? <div className="mt-6 grid gap-4 lg:grid-cols-2">{summary.map((item) => <div key={item.type} className="rounded-2xl border border-[#e4eee6] bg-[#fbfdfb] p-4"><div className="flex items-center justify-between gap-3"><div><p className="font-extrabold text-[#315447]">{item.label}</p><p className="mt-1 text-xs text-[#81958a]">{item.count} pemeriksaan</p></div><span className={`rounded-lg px-2.5 py-1.5 text-xs font-black ${item.change >= 0 ? "bg-[#e9f7eb] text-[#2e7250]" : "bg-[#fff0ed] text-[#a64b3d]"}`}>{item.count ? `${item.change >= 0 ? "+" : ""}${item.change.toFixed(1)}%` : "—"}</span></div><div className="mt-4 space-y-2 text-xs"><div className="flex items-center gap-3"><span className="w-20 text-[#81958a]">Pemeriksaan awal</span><div className="h-3 flex-1 rounded-full bg-[#edf1ed]"><div className="h-3 rounded-full bg-[#9bc9a8]" style={{ width: `${Math.max(0, Math.min(100, item.first))}%` }} /></div><b className="w-12 text-right text-[#60786d]">{item.first.toFixed(1)}%</b></div><div className="flex items-center gap-3"><span className="w-20 text-[#315447]">Terbaru</span><div className="h-3 flex-1 rounded-full bg-[#edf1ed]"><div className="h-3 rounded-full bg-[#0f6048]" style={{ width: `${Math.max(0, Math.min(100, item.latest))}%` }} /></div><b className="w-12 text-right text-[#0f6048]">{item.latest.toFixed(1)}%</b></div></div></div>)}</div> : <p className="mt-5 rounded-2xl border border-dashed border-[#c9dbce] bg-[#fbfdfb] px-4 py-6 text-center text-sm text-[#72857b]">Grafik akan muncul otomatis setelah pemeriksaan pertama disimpan.</p>}</section>;
}

function Metric({ label, value, note, icon, accent = false }: { label: string; value: string; note: string; icon: React.ReactNode; accent?: boolean }) {
  return <div className={`rounded-2xl border bg-white p-4 shadow-[0_8px_22px_rgb(31_65_49/4%)] sm:p-5 ${accent ? "border-[#f1d8a9]" : "border-[#dbe6dd]"}`}><div className={`mb-4 grid h-9 w-9 place-items-center rounded-xl ${accent ? "bg-[#fff4dc] text-[#b57a20]" : "bg-[#e9f7eb] text-[#0f6048]"}`}>{icon}</div><p className="text-xs font-bold text-[#71867a]">{label}</p><p className="mt-1 text-2xl font-black tracking-[-0.04em]">{value}</p><p className="mt-1 text-[11px] text-[#8aa094]">{note}</p></div>;
}

function RecordRow({ record }: { record: InspectionRecord }) {
  const tone = scoreTone(Number(record.score));
  return <tr className="border-b border-[#eef3ef] last:border-0"><td className="py-4"><span className="font-bold text-[#315447]">{shortType(record.type)}</span>{record.pending && <span className="ml-2 rounded-md bg-[#fff4dc] px-1.5 py-1 text-[10px] font-bold text-[#956a20]">pending</span>}</td><td className="py-4 text-[#60786d]">{record.samplingPath || "—"}</td><td className="py-4 text-[#60786d]">{record.inspector || "—"}</td><td className="py-4 text-[#60786d]">{formatDate(record.inspectionDate)}</td><td className="py-4 text-right"><ScorePill score={Number(record.score)} tone={tone} /></td></tr>;
}

function ScorePill({ score, tone }: { score: number; tone: string }) {
  const classes = tone === "good" ? "bg-[#e9f7eb] text-[#277447]" : tone === "fair" ? "bg-[#edf4ff] text-[#456eaa]" : tone === "poor" ? "bg-[#fff4dc] text-[#956a20]" : "bg-[#fff0ed] text-[#a6493b]";
  return <span className={`inline-flex min-w-[74px] justify-center rounded-lg px-2.5 py-1.5 text-xs font-black ${classes}`}>{score.toFixed(1)}%</span>;
}

function EmptyState({ onNew }: { onNew: () => void }) {
  return <div className="mt-5 rounded-2xl border border-dashed border-[#c9dbce] bg-[#fbfdfb] px-5 py-10 text-center"><div className="mx-auto grid h-11 w-11 place-items-center rounded-2xl bg-[#e9f7eb] text-[#0f6048]"><ClipboardCheck size={20} /></div><h3 className="mt-4 font-extrabold">Belum ada inspeksi</h3><p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#72857b]">Mulai dari satu form QC. Data yang tersimpan akan muncul di dashboard ini dan web supervisor.</p><button onClick={onNew} className="mt-5 rounded-xl bg-[#0f6048] px-4 py-3 text-sm font-extrabold text-white">Buat inspeksi pertama</button></div>;
}

function RecordsBase({ records, onNew, onReport, reportDate }: { records: InspectionRecord[]; onNew: () => void; onReport: (id: string) => void; reportDate: string }) {
  const [filter, setFilter] = useState("all");
  const filtered = records.filter((record) => (filter === "all" || record.type === filter) && (!reportDate || record.inspectionDate === reportDate));
  return <section className="space-y-6"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#71867a]">Data center</p><h1 className="mt-1 text-3xl font-black tracking-[-0.04em]">Riwayat inspeksi</h1><p className="mt-2 text-sm text-[#72857b]">Satu daftar untuk data dari lapangan maupun web.</p></div><button onClick={onNew} className="inline-flex items-center gap-2 rounded-xl bg-[#0f6048] px-4 py-3 text-sm font-extrabold text-white"><Plus size={17} /> Input baru</button></div><div className="flex gap-2 overflow-x-auto pb-1"><button onClick={() => setFilter("all")} className={`whitespace-nowrap rounded-xl px-3 py-2 text-xs font-extrabold ${filter === "all" ? "bg-[#0f6048] text-white" : "border border-[#dbe6dd] bg-white text-[#60786d]"}`}>Semua ({records.length})</button>{(Object.entries(QC_FORMS) as [QcType, (typeof QC_FORMS)[QcType]][]).map(([type, item]) => <button key={type} onClick={() => setFilter(type)} className={`whitespace-nowrap rounded-xl px-3 py-2 text-xs font-extrabold ${filter === type ? "bg-[#0f6048] text-white" : "border border-[#dbe6dd] bg-white text-[#60786d]"}`}>{item.shortLabel}</button>)}</div><div className="overflow-x-auto rounded-[24px] border border-[#dbe6dd] bg-white p-4 shadow-[0_8px_22px_rgb(31_65_49/4%)] sm:p-6">{filtered.length ? <table className="w-full min-w-[780px] text-left text-sm"><thead className="border-b border-[#e5eee7] text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#81958a]"><tr><th className="pb-3">Form</th><th className="pb-3">PT / Kebun</th><th className="pb-3">Afdeling / Blok</th><th className="pb-3">Jalur sampling</th><th className="pb-3">Pemeriksa</th><th className="pb-3">Tanggal</th><th className="pb-3 text-right">Kategori</th><th className="pb-3 text-right">Aksi</th></tr></thead><tbody>{filtered.map((record) => <tr key={record.id} className="border-b border-[#eef3ef] last:border-0"><td className="py-4 font-bold">{shortType(record.type)}</td><td className="py-4 text-[#60786d]">{[record.pt, record.kebun].filter(Boolean).join(" / ") || "—"}</td><td className="py-4 text-[#60786d]">{[record.afdeling, record.blok].filter(Boolean).join(" / ") || "—"}</td><td className="py-4 font-semibold text-[#315447]">{record.samplingPath || "—"}</td><td className="py-4 text-[#60786d]">{record.inspector || "—"}</td><td className="py-4 text-[#60786d]">{formatDate(record.inspectionDate)}</td><td className="py-4 text-right"><div className="flex flex-col items-end gap-1"><ScorePill score={Number(record.score)} tone={scoreTone(Number(record.score))} /><span className="text-[10px] font-bold text-[#81958a]">{record.category}</span></div></td><td className="py-4 text-right"><button onClick={() => onReport(record.id)} className="rounded-lg border border-[#dbe6dd] px-2.5 py-1.5 text-xs font-extrabold text-[#0f6048]">Laporan</button></td></tr>)}</tbody></table> : <EmptyState onNew={onNew} />}</div></section>;
}

function Records({ records, onNew, onReport }: { records: InspectionRecord[]; onNew: () => void; onReport: (id: string) => void }) {
  const [reportDate, setReportDate] = useState("");
  return <><section className="rounded-[24px] border border-[#dbe6dd] bg-white p-4 shadow-[0_8px_22px_rgb(31_65_49/4%)] sm:p-5"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#71867a]">Pilih tanggal report</p><p className="mt-1 text-sm text-[#72857b]">Pilih tanggal pemeriksaan untuk menampilkan laporan yang akan dibuka.</p></div><div className="flex items-end gap-2"><label className="text-xs font-bold text-[#60786d]">Tanggal pemeriksaan<input type="date" value={reportDate} onChange={(event) => setReportDate(event.target.value)} className="control mt-1 min-w-[190px]" /></label><button onClick={() => setReportDate("")} className="rounded-xl border border-[#dbe6dd] bg-white px-3 py-2.5 text-xs font-extrabold text-[#60786d]">Semua tanggal</button></div></div></section><RecordsBase records={records} onNew={onNew} onReport={onReport} reportDate={reportDate} /><InspectionDeletePanel records={records} /></>;
}

function InspectionDeletePanel({ records }: { records: InspectionRecord[] }) {
  const [isAdmin, setIsAdmin] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => { void fetch("/api/staff", { cache: "no-store" }).then(async (response) => { if (response.ok) setIsAdmin(((await response.json()) as { current?: StaffUser }).current?.role === "admin"); }); }, []);
  async function removeInspection(record: InspectionRecord) {
    if (!window.confirm(`Hapus riwayat pemeriksaan ${shortType(record.type)} tanggal ${formatDate(record.inspectionDate)}?`)) return;
    const response = await fetch("/api/inspections", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: record.id }) });
    const data = (await response.json()) as { error?: string };
    setMessage(response.ok ? "Riwayat pemeriksaan berhasil dihapus. Refresh data untuk memperbarui daftar." : data.error || "Gagal menghapus riwayat pemeriksaan.");
  }
  if (!isAdmin) return null;
  return <section className="rounded-[24px] border border-[#f1c4bd] bg-[#fff7f5] p-5"><h2 className="text-lg font-black text-[#8e4035]">Hapus riwayat pemeriksaan</h2><p className="mt-1 text-xs leading-5 text-[#9d5a50]">Khusus Admin. Pilih data yang sudah tidak diperlukan.</p><div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{records.map((record) => <div key={record.id} className="flex items-center justify-between gap-3 rounded-xl border border-[#f1d7d2] bg-white px-3 py-2"><div className="min-w-0"><p className="truncate text-sm font-bold text-[#315447]">{shortType(record.type)}</p><p className="truncate text-[11px] text-[#81958a]">{formatDate(record.inspectionDate)} · {record.inspector || "—"}</p></div><button onClick={() => void removeInspection(record)} className="shrink-0 rounded-lg bg-[#a6493b] px-2.5 py-1.5 text-[11px] font-extrabold text-white">Hapus</button></div>)}</div>{message && <p className="mt-3 text-sm font-semibold text-[#8e4035]">{message}</p>}</section>;
}

function QcRecap({ type, answers, score, category }: { type: QcType; answers: Record<string, Answer>; score: number; category: ReturnType<typeof categoryForScore> }) {
  const form = QC_FORMS[type];
  return <section className="rounded-[24px] border border-[#dbe6dd] bg-white p-5 shadow-[0_8px_22px_rgb(31_65_49/4%)] sm:p-7"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#71867a]">Rekap otomatis</p><h2 className="mt-1 text-lg font-black">Rekap QC {form.label}</h2><p className="mt-1 text-xs text-[#81958a]">Terisi otomatis dari jumlah Sesuai dan Total pada hasil pemeriksaan.</p></div><div className="text-right"><p className="text-xs font-bold text-[#81958a]">Kategori</p><p className="text-lg font-black text-[#0f6048]">{category.label}</p><p className="text-xs font-bold text-[#60786d]">{score.toFixed(1)}% · {category.note}</p></div></div><div className="mt-5 overflow-x-auto"><table className="w-full min-w-[920px] text-left text-sm"><thead className="border-b border-[#e5eee7] text-[10px] font-extrabold uppercase tracking-[0.1em] text-[#81958a]"><tr><th className="pb-3">No</th><th className="pb-3">Parameter</th><th className="pb-3">Standar</th><th className="pb-3">Bobot</th><th className="pb-3">Hasil otomatis</th><th className="pb-3">Tindak lanjut otomatis</th></tr></thead><tbody>{form.criteria.map((criterion, index) => { const answer = answers[criterion.key]; const sampleCount = answer?.sampleCount ?? 0; const passCount = Math.min(sampleCount, answer?.passCount ?? 0); const selectedScore = scoreForResult(type, criterion.key, answer?.result ?? ""); const itemScore = selectedScore ?? (sampleCount ? (passCount / sampleCount) * 100 : 0); const resultLabel = answer?.result || "Belum dipilih"; const followUp = !answer?.result ? "Pilih hasil pemeriksaan" : itemScore >= 100 ? "Standar tercapai" : "Tindak lanjut dan pemeriksaan ulang"; return <tr key={criterion.key} className="border-b border-[#eef3ef] align-top last:border-0"><td className="py-3 font-black text-[#0f6048]">{index + 1}</td><td className="py-3 font-bold text-[#315447]">{criterion.label}</td><td className="py-3 text-[#60786d]">{criterion.standard}</td><td className="py-3 font-bold text-[#60786d]">{Math.round(criterion.weight * 100)}%</td><td className="py-3 font-semibold text-[#315447]">{resultLabel} ({itemScore.toFixed(1)}%)</td><td className="py-3 text-[#60786d]">{followUp}</td></tr>; })}</tbody></table></div><div className="mt-5 rounded-2xl border border-[#e4eee6] bg-[#fbfdfb] p-4"><p className="text-xs font-extrabold uppercase tracking-[0.12em] text-[#71867a]">Kategori dan keputusan</p><div className="mt-3 grid gap-2 text-xs text-[#60786d] sm:grid-cols-5"><span><b>Very Poor</b> &lt; 85%</span><span><b>Poor</b> 85–&lt;90%</span><span><b>Fair</b> 90–&lt;95%</span><span><b>Good</b> 95–&lt;100%</span><span><b>Very Good</b> 100%</span></div></div></section>;
}

function InspectionFormViewBase({ type, form, setForm, answers, activeForm, score, category, updateAnswerResult, changeSamplingPoint, captureLocation, locationMessage, onType, onCancel, onSubmit, onPreview }: { type: QcType; form: InspectionForm; setForm: React.Dispatch<React.SetStateAction<InspectionForm>>; answers: Record<string, Answer>; activeForm: (typeof QC_FORMS)[QcType]; score: number; category: ReturnType<typeof categoryForScore>; updateAnswerResult: (key: string, value: string) => void; changeSamplingPoint: (field: "samplingPath" | "samplePlant", value: string) => void; captureLocation: () => void; locationMessage: string; onType: (type: QcType) => void; onCancel: () => void; onSubmit: (event: React.FormEvent<HTMLFormElement>) => void; onPreview: () => void }) {
  return <section className="mx-auto max-w-6xl space-y-6"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#71867a]">Form inspeksi lapangan</p><h1 className="mt-1 text-3xl font-black tracking-[-0.04em]">Input QC replanting</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[#72857b]">Isi jalur sampling, pokok sampel, dan jumlah sampel yang memenuhi standar. Nilai dihitung otomatis mengikuti bobot pada workbook QC Replanting.</p></div><div className="flex gap-2"><button type="button" onClick={onPreview} className="rounded-xl border border-[#0f6048] bg-white px-4 py-3 text-sm font-extrabold text-[#0f6048]">Preview laporan</button><button onClick={onCancel} className="rounded-xl border border-[#dbe6dd] bg-white px-4 py-3 text-sm font-extrabold text-[#60786d]">Batal</button></div></div><div className="grid gap-6 lg:grid-cols-[1fr_330px]"><form onSubmit={onSubmit} className="space-y-5"><section className="rounded-[24px] border border-[#dbe6dd] bg-white p-5 shadow-[0_8px_22px_rgb(31_65_49/4%)] sm:p-7"><div className="flex items-center justify-between gap-3"><div><h2 className="text-lg font-black">Identitas pemeriksaan</h2><p className="mt-1 text-xs text-[#81958a]">Data ini tampil di rekap web.</p></div><span className="rounded-lg bg-[#e9f7eb] px-2.5 py-1.5 text-[11px] font-extrabold text-[#2e7250]">Draft otomatis</span></div><div className="mt-5 grid gap-4 sm:grid-cols-2"><Field label="Pemeriksaan"><select value={type} onChange={(event) => onType(event.target.value as QcType)} className="control">{(Object.entries(QC_FORMS) as [QcType, (typeof QC_FORMS)[QcType]][]).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}</select></Field><Field label="Pemeriksa *"><input required value={form.inspector} onChange={(event) => setForm((current) => ({ ...current, inspector: event.target.value }))} className="control" placeholder="Nama pemeriksa" /></Field><Field label="PT"><input value={form.pt} onChange={(event) => setForm((current) => ({ ...current, pt: event.target.value }))} className="control" placeholder="Nama perusahaan" /></Field><Field label="Kebun"><input value={form.kebun} onChange={(event) => setForm((current) => ({ ...current, kebun: event.target.value }))} className="control" placeholder="Nama kebun" /></Field><Field label="Afdeling"><select value={form.afdeling} onChange={(event) => setForm((current) => ({ ...current, afdeling: event.target.value }))} className="control"><option value="">Pilih afdeling</option>{afdelingOptions.map((afdeling) => <option key={afdeling} value={afdeling}>Afdeling {afdeling}</option>)}</select></Field><Field label="Blok"><input value={form.blok} onChange={(event) => setForm((current) => ({ ...current, blok: event.target.value }))} className="control" placeholder="Contoh: A12" /></Field><Field label="Jalur / baris sampling *"><select required value={form.samplingPath} onChange={(event) => changeSamplingPoint("samplingPath", event.target.value)} className="control"><option value="">Pilih jalur sampling</option>{samplingPathOptions.map((path) => <option key={path} value={path}>Jalur {path}</option>)}</select></Field><Field label="Pokok sampel *"><select required value={form.samplePlant} onChange={(event) => changeSamplingPoint("samplePlant", event.target.value)} className="control"><option value="">Pilih pokok sampel</option>{samplePlantOptions.map((plant) => <option key={plant} value={plant}>Pokok {plant}</option>)}</select></Field><div className="sm:col-span-2 rounded-2xl border border-[#dbe6dd] bg-[#fbfdfb] p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="flex items-center gap-2 text-sm font-extrabold text-[#315447]"><MapPin size={16} /> Lokasi pemeriksaan</p><p className="mt-1 text-xs text-[#81958a]">Ambil posisi GPS agar koordinat pemeriksaan tersimpan.</p></div><button type="button" onClick={captureLocation} className="inline-flex items-center gap-2 rounded-xl bg-[#0f6048] px-3 py-2 text-xs font-extrabold text-white"><LocateFixed size={15} /> Ambil posisi saya</button></div><p className="mt-3 text-xs font-semibold text-[#60786d]">{locationMessage}{form.latitude && form.longitude ? ` · ${form.latitude}, ${form.longitude}` : ""}</p></div><Field label="Tanggal kegiatan"><input type="date" value={form.activityDate} onChange={(event) => setForm((current) => ({ ...current, activityDate: event.target.value }))} className="control" /></Field><Field label="Tanggal pemeriksaan"><input required type="date" value={form.inspectionDate} onChange={(event) => setForm((current) => ({ ...current, inspectionDate: event.target.value }))} className="control" /></Field></div></section><section className="rounded-[24px] border border-[#dbe6dd] bg-white p-5 shadow-[0_8px_22px_rgb(31_65_49/4%)] sm:p-7"><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-black">Hasil sampling</h2><p className="mt-1 text-xs leading-5 text-[#81958a]">{activeForm.samplePlan}</p></div><span className="rounded-lg bg-[#f3f8f4] px-2.5 py-1.5 text-[11px] font-bold text-[#60786d]">{activeForm.criteria.length} parameter · bobot 100%</span></div><div className="mt-5 space-y-3">{activeForm.criteria.map((criterion) => { const answer = answers[criterion.key]; return <div key={criterion.key} className="rounded-2xl border border-[#e4eee6] bg-[#fbfdfb] p-4"><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><div className="flex items-center gap-2"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-[#e9f7eb] text-[10px] font-black text-[#0f6048]">{Math.round(criterion.weight * 100)}%</span><p className="font-extrabold text-[#315447]">{criterion.label}</p></div><p className="mt-1 pl-8 text-xs text-[#81958a]">Standar: {criterion.standard}</p></div><div className="sm:w-[250px]"><label className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#81958a]">Hasil pemeriksaan<select required value={answer.result} onChange={(event) => updateAnswerResult(criterion.key, event.target.value)} className="control mt-1 font-extrabold"><option value="">Pilih hasil</option>{resultOptionsForCriterion(type, criterion.key).map((option) => <option key={option} value={option}>{option}</option>)}</select></label></div></div></div>; })}</div></section><QcRecap type={type} answers={answers} score={score} category={category} /><section className="rounded-[24px] border border-[#dbe6dd] bg-white p-5 shadow-[0_8px_22px_rgb(31_65_49/4%)] sm:p-7"><Field label="Catatan lapangan"><textarea value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} className="control min-h-[96px] resize-y" placeholder="Tulis ketidaksesuaian, tindakan perbaikan, atau catatan lainnya..." /></Field><button type="submit" className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#0f6048] px-4 py-3.5 text-sm font-extrabold text-white shadow-[0_10px_20px_rgb(15_96_72/18%)] transition hover:bg-[#0b4d3a]"><Check size={18} /> Simpan inspeksi</button></section></form><aside className="space-y-4 lg:sticky lg:top-[96px] lg:h-fit"><div className="rounded-[24px] bg-[#0f6048] p-6 text-white shadow-[0_18px_38px_rgb(15_96_72/18%)]"><p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#bce7c8]">Live score</p><div className="mt-5 flex items-end justify-between gap-4"><span className="text-5xl font-black tracking-[-0.06em]">{score.toFixed(1)}%</span><span className="rounded-lg bg-white/15 px-2.5 py-1.5 text-xs font-black">{category.label}</span></div><div className="mt-5 h-2 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-[#c8efcf] transition-all" style={{ width: `${Math.min(100, score)}%` }} /></div><p className="mt-4 text-sm leading-6 text-[#d2f1d9]">{category.note}</p></div><div className="rounded-[24px] border border-[#dbe6dd] bg-white p-5"><p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#71867a]">Cara hitung</p><p className="mt-3 text-sm leading-6 text-[#60786d]">Jumlah sampel sesuai ÷ total sampel × bobot parameter. Semua parameter dijumlahkan menjadi nilai QC.</p><div className="mt-4 grid gap-2 text-xs font-bold text-[#60786d]"><span className="flex items-center gap-2"><CheckCircle2 size={15} className="text-[#2e7250]" /> 95–100%: siap lanjut</span><span className="flex items-center gap-2"><AlertTriangle size={15} className="text-[#b57a20]" /> &lt; 95%: tindak lanjut</span></div></div></aside></div></section>;
}

function InspectionFormView(props: Parameters<typeof InspectionFormViewBase>[0]) {
  return <div className="relative"><InspectionFormViewBase {...props} /><SampleNavigationPortal form={props.form} setForm={props.setForm} /></div>;
}

function SampleNavigationPortal({ form, setForm }: { form: InspectionForm; setForm: React.Dispatch<React.SetStateAction<InspectionForm>> }) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const currentSampleIndex = samplePlantOptions.indexOf(form.samplePlant);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const heading = Array.from(document.querySelectorAll("h2")).find((node) => node.textContent?.trim().toLowerCase() === "hasil sampling");
      const parent = heading?.parentElement ?? null;
      parent?.classList.add("sample-header");
      setTarget(parent);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  function moveSample(direction: -1 | 1) {
    const index = currentSampleIndex < 0 ? 0 : Math.max(0, Math.min(samplePlantOptions.length - 1, currentSampleIndex + direction));
    setForm((current) => ({ ...current, samplePlant: samplePlantOptions[index] }));
  }
  if (!target) return null;
  return createPortal(<div className="sample-navigation flex items-center gap-2 print:hidden"><button type="button" onClick={() => moveSample(-1)} disabled={currentSampleIndex <= 0} className="rounded-xl border border-[#dbe6dd] bg-white px-3 py-2 text-xs font-extrabold text-[#60786d] disabled:cursor-not-allowed disabled:opacity-40">Prev</button><button type="button" onClick={() => moveSample(1)} disabled={currentSampleIndex >= samplePlantOptions.length - 1} className="rounded-xl bg-[#0f6048] px-3 py-2 text-xs font-extrabold text-white disabled:cursor-not-allowed disabled:opacity-40">Next</button></div>, target);
}

function StaffManagement({ staff, onRefresh }: { staff: StaffUser[]; onRefresh: () => Promise<void> }) {
  const [form, setForm] = useState({ userId: "", email: "", phone: "", displayName: "", password: "", role: "inspector" as StaffRole, reportRecipient: false });
  const [message, setMessage] = useState("");
  async function addStaff(event: React.FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/staff", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) });
    const data = (await response.json()) as { error?: string };
    setMessage(response.ok ? "Petugas berhasil ditambahkan." : data.error || "Gagal menambahkan petugas.");
    if (response.ok) { setForm({ userId: "", email: "", phone: "", displayName: "", password: "", role: "inspector", reportRecipient: false }); await onRefresh(); }
  }
  async function updateStaff(userId: string, values: { role?: StaffRole; active?: boolean; password?: string; reportRecipient?: boolean }) {
    const response = await fetch("/api/staff", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId, ...values }) });
    if (!response.ok) { const data = (await response.json()) as { error?: string }; setMessage(data.error || "Gagal mengubah petugas."); return; }
    await onRefresh();
  }
  function resetPassword(userId: string) {
    const password = window.prompt("Masukkan password baru minimal 6 karakter:");
    if (password) void updateStaff(userId, { password });
  }
  return <><StaffManagementWithRecipientsV2 staff={staff} onRefresh={onRefresh} onUpdateStaff={updateStaff} onResetPassword={resetPassword} /><EditStaffPanel /><AdminWhatsAppPanel /><VerifierWhatsAppPanel /><StaffDeletePanel staff={staff} onRefresh={onRefresh} /><RecipientDeletePanel /></>;
  return <section className="space-y-6"><div><p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#71867a]">Administrasi akses</p><h1 className="mt-1 text-3xl font-black">Manajemen Petugas</h1><p className="mt-2 text-sm text-[#72857b]">Hanya admin yang dapat mengatur petugas, peran, dan status aktif.</p></div><form onSubmit={addStaff} className="grid gap-3 rounded-[24px] border border-[#dbe6dd] bg-white p-5 shadow-[0_8px_22px_rgb(31_65_49/4%)] sm:grid-cols-7"><input required value={form.userId} onChange={(event) => setForm((current) => ({ ...current, userId: event.target.value }))} className="control" placeholder="User ID" /><input type="password" required value={form.password} onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))} className="control" placeholder="Password min. 6" /><input type="tel" value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} className="control" placeholder="WhatsApp" /><input type="email" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} className="control" placeholder="Email" /><input required value={form.displayName} onChange={(event) => setForm((current) => ({ ...current, displayName: event.target.value }))} className="control" placeholder="Nama petugas" /><select value={form.role} onChange={(event) => setForm((current) => ({ ...current, role: event.target.value as StaffRole }))} className="control"><option value="inspector">Pemeriksa</option><option value="ras">Team RAS</option><option value="manager">Manager LC</option><option value="admin">Admin</option></select><label className="flex items-center gap-2 rounded-xl border border-[#dbe6dd] px-3 py-2 text-xs font-bold text-[#60786d]"><input type="checkbox" checked={form.reportRecipient} onChange={(event) => setForm((current) => ({ ...current, reportRecipient: event.target.checked }))} /> Penerima report</label><button className="rounded-xl bg-[#0f6048] px-4 py-3 text-sm font-extrabold text-white">Tambah petugas</button></form>{message && <p className="text-sm font-semibold text-[#315447]">{message}</p>}<div className="overflow-x-auto rounded-[24px] border border-[#dbe6dd] bg-white p-5"><table className="w-full min-w-[900px] text-left text-sm"><thead className="border-b border-[#e5eee7] text-[10px] font-extrabold uppercase tracking-[0.1em] text-[#81958a]"><tr><th className="pb-3">Nama</th><th className="pb-3">Email</th><th className="pb-3">WhatsApp</th><th className="pb-3">Peran</th><th className="pb-3">Penerima report</th><th className="pb-3">Status</th><th className="pb-3 text-right">Aksi</th></tr></thead><tbody>{staff.map((item) => <tr key={item.userId} className="border-b border-[#eef3ef] last:border-0"><td className="py-3 font-bold">{item.displayName}</td><td className="py-3 text-[#60786d]">{item.email || "—"}</td><td className="py-3 text-[#60786d]">{item.phone || "—"}</td><td className="py-3"><select value={item.role} onChange={(event) => void updateStaff(item.userId, { role: event.target.value as StaffRole })} className="control max-w-[170px]"><option value="inspector">Pemeriksa</option><option value="ras">Team RAS</option><option value="manager">Manager LC</option><option value="admin">Admin</option></select></td><td className="py-3"><label className="inline-flex items-center gap-2 text-xs font-bold text-[#60786d]"><input type="checkbox" checked={Boolean(item.reportRecipient && item.email)} disabled={!item.email} onChange={(event) => void updateStaff(item.userId, { reportRecipient: event.target.checked })} /> {item.reportRecipient ? "Ya" : "Tidak"}</label></td><td className="py-3">{item.active ? "Aktif" : "Nonaktif"}</td><td className="py-3 text-right"><button onClick={() => resetPassword(item.userId)} className="rounded-lg border border-[#dbe6dd] px-3 py-1.5 text-xs font-extrabold text-[#0f6048]">Atur password</button><button onClick={() => void updateStaff(item.userId, { active: !item.active })} className="rounded-lg border border-[#dbe6dd] px-3 py-1.5 text-xs font-extrabold text-[#0f6048]">{item.active ? "Nonaktifkan" : "Aktifkan"}</button></td></tr>)}</tbody></table></div></section>;
}

function StaffManagementWithRecipients({ staff, onRefresh, onUpdateStaff, onResetPassword }: { staff: StaffUser[]; onRefresh: () => Promise<void>; onUpdateStaff: (userId: string, values: { role?: StaffRole; active?: boolean; password?: string; reportRecipient?: boolean }) => Promise<void>; onResetPassword: (userId: string) => void }) {
  const [staffForm, setStaffForm] = useState({ userId: "", email: "", phone: "", displayName: "", password: "", role: "inspector" as StaffRole });
  const [recipientForm, setRecipientForm] = useState({ displayName: "", email: "" });
  const [recipients, setRecipients] = useState<ReportRecipient[]>([]);
  const [message, setMessage] = useState("");
  async function loadRecipients() {
    const response = await fetch("/api/recipients", { cache: "no-store" });
    if (response.ok) setRecipients(((await response.json()) as { recipients?: ReportRecipient[] }).recipients ?? []);
  }
  useEffect(() => { void fetch("/api/recipients", { cache: "no-store" }).then(async (response) => { if (response.ok) setRecipients(((await response.json()) as { recipients?: ReportRecipient[] }).recipients ?? []); }); }, []);
  async function addRecipient(event: React.FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/recipients", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(recipientForm) });
    const data = (await response.json()) as { error?: string };
    setMessage(response.ok ? "Penerima report berhasil ditambahkan." : data.error || "Gagal menambahkan penerima.");
    if (response.ok) { setRecipientForm({ displayName: "", email: "" }); await loadRecipients(); }
  }
  async function toggleRecipient(item: ReportRecipient) {
    await fetch("/api/recipients", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: item.id, active: !item.active }) });
    await loadRecipients();
  }
  async function addStaff(event: React.FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/staff", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(staffForm) });
    const data = (await response.json()) as { error?: string };
    setMessage(response.ok ? "Petugas berhasil ditambahkan." : data.error || "Gagal menambahkan petugas.");
    if (response.ok) { setStaffForm({ userId: "", email: "", phone: "", displayName: "", password: "", role: "inspector" }); await onRefresh(); }
  }
  return <section className="space-y-6"><div><p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#71867a]">Administrasi akses</p><h1 className="mt-1 text-3xl font-black">Pengaturan</h1><p className="mt-2 text-sm text-[#72857b]">Penerima report adalah kontak di luar Team RAS dan Manager LC.</p></div><section className="rounded-[24px] border border-[#b9dfc8] bg-[#f5fbf6] p-5"><h2 className="text-lg font-black text-[#315447]">Penerima report eksternal</h2><p className="mt-1 text-xs leading-5 text-[#71867a]">Tambahkan nama dan email pihak lain yang akan menerima laporan. Kontak ini tidak perlu memiliki akun aplikasi.</p><form onSubmit={addRecipient} className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]"><input required value={recipientForm.displayName} onChange={(event) => setRecipientForm((current) => ({ ...current, displayName: event.target.value }))} className="control" placeholder="Nama penerima" /><input required type="email" value={recipientForm.email} onChange={(event) => setRecipientForm((current) => ({ ...current, email: event.target.value }))} className="control" placeholder="Email penerima" /><button className="rounded-xl bg-[#0f6048] px-4 py-3 text-sm font-extrabold text-white">Tambah penerima</button></form>{message && <p className="mt-3 text-sm font-semibold text-[#315447]">{message}</p>}<div className="mt-4 overflow-x-auto rounded-2xl border border-[#dbe6dd] bg-white"><table className="w-full min-w-[560px] text-left text-sm"><thead className="border-b border-[#e5eee7] text-[10px] font-extrabold uppercase tracking-[0.1em] text-[#81958a]"><tr><th className="p-3">Nama</th><th className="p-3">Email</th><th className="p-3">Status</th><th className="p-3 text-right">Aksi</th></tr></thead><tbody>{recipients.map((item) => <tr key={item.id} className="border-b border-[#eef3ef] last:border-0"><td className="p-3 font-bold">{item.displayName}</td><td className="p-3 text-[#60786d]">{item.email}</td><td className="p-3">{item.active ? "Aktif" : "Nonaktif"}</td><td className="p-3 text-right"><button onClick={() => void toggleRecipient(item)} className="rounded-lg border border-[#dbe6dd] px-3 py-1.5 text-xs font-extrabold text-[#0f6048]">{item.active ? "Nonaktifkan" : "Aktifkan"}</button></td></tr>)}</tbody></table></div></section><section className="overflow-x-auto rounded-[24px] border border-[#dbe6dd] bg-white p-5"><div className="mb-4"><h2 className="text-lg font-black">Manajemen petugas</h2><p className="mt-1 text-xs text-[#81958a]">Team RAS dan Manager LC diatur untuk login dan verifikasi, bukan sebagai penerima report eksternal.</p></div><table className="w-full min-w-[700px] text-left text-sm"><thead className="border-b border-[#e5eee7] text-[10px] font-extrabold uppercase tracking-[0.1em] text-[#81958a]"><tr><th className="pb-3">Nama</th><th className="pb-3">Email</th><th className="pb-3">Peran</th><th className="pb-3">Status</th><th className="pb-3 text-right">Aksi</th></tr></thead><tbody>{staff.map((item) => <tr key={item.userId} className="border-b border-[#eef3ef] last:border-0"><td className="py-3 font-bold">{item.displayName}</td><td className="py-3 text-[#60786d]">{item.email || "—"}</td><td className="py-3"><select value={item.role} onChange={(event) => void onUpdateStaff(item.userId, { role: event.target.value as StaffRole })} className="control max-w-[170px]"><option value="inspector">Pemeriksa</option><option value="ras">Team RAS</option><option value="manager">Manager LC</option><option value="admin">Admin</option></select></td><td className="py-3">{item.active ? "Aktif" : "Nonaktif"}</td><td className="py-3 text-right"><button onClick={() => onResetPassword(item.userId)} className="rounded-lg border border-[#dbe6dd] px-3 py-1.5 text-xs font-extrabold text-[#0f6048]">Atur password</button><button onClick={() => void onUpdateStaff(item.userId, { active: !item.active })} className="rounded-lg border border-[#dbe6dd] px-3 py-1.5 text-xs font-extrabold text-[#0f6048]">{item.active ? "Nonaktifkan" : "Aktifkan"}</button></td></tr>)}</tbody></table></section><button onClick={() => void onRefresh()} className="text-xs font-bold text-[#0f6048]">Refresh petugas</button></section>;
}

function StaffManagementWithRecipientsV2({ staff, onRefresh, onUpdateStaff, onResetPassword }: { staff: StaffUser[]; onRefresh: () => Promise<void>; onUpdateStaff: (userId: string, values: { role?: StaffRole; active?: boolean; password?: string; reportRecipient?: boolean }) => Promise<void>; onResetPassword: (userId: string) => void }) {
  const [staffForm, setStaffForm] = useState({ userId: "", email: "", phone: "", displayName: "", password: "", role: "inspector" as StaffRole });
  const [recipientForm, setRecipientForm] = useState({ displayName: "", email: "" });
  const [recipients, setRecipients] = useState<ReportRecipient[]>([]);
  const [message, setMessage] = useState("");
  useEffect(() => { void fetch("/api/recipients", { cache: "no-store" }).then(async (response) => { if (response.ok) setRecipients(((await response.json()) as { recipients?: ReportRecipient[] }).recipients ?? []); }); }, []);
  async function addStaff(event: React.FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/staff", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(staffForm) });
    const data = (await response.json()) as { error?: string };
    setMessage(response.ok ? "Petugas berhasil ditambahkan." : data.error || "Gagal menambahkan petugas.");
    if (response.ok) { setStaffForm({ userId: "", email: "", phone: "", displayName: "", password: "", role: "inspector" }); await onRefresh(); }
  }
  async function addRecipient(event: React.FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/recipients", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(recipientForm) });
    const data = (await response.json()) as { error?: string };
    setMessage(response.ok ? "Penerima report berhasil ditambahkan." : data.error || "Gagal menambahkan penerima.");
    if (response.ok) { setRecipientForm({ displayName: "", email: "" }); const next = await fetch("/api/recipients", { cache: "no-store" }); if (next.ok) setRecipients(((await next.json()) as { recipients?: ReportRecipient[] }).recipients ?? []); }
  }
  async function toggleRecipient(item: ReportRecipient) {
    await fetch("/api/recipients", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: item.id, active: !item.active }) });
    const next = await fetch("/api/recipients", { cache: "no-store" });
    if (next.ok) setRecipients(((await next.json()) as { recipients?: ReportRecipient[] }).recipients ?? []);
  }
  return <section className="space-y-6"><div><p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#71867a]">Administrasi akses</p><h1 className="mt-1 text-3xl font-black">Pengaturan</h1><p className="mt-2 text-sm text-[#72857b]">Kelola petugas dan penerima report eksternal.</p></div><section className="rounded-[24px] border border-[#dbe6dd] bg-white p-5"><h2 className="text-lg font-black">Tambah petugas</h2><form onSubmit={addStaff} className="mt-4 grid gap-3 sm:grid-cols-3"><input required value={staffForm.userId} onChange={(event) => setStaffForm((current) => ({ ...current, userId: event.target.value }))} className="control" placeholder="User ID" /><input required type="password" value={staffForm.password} onChange={(event) => setStaffForm((current) => ({ ...current, password: event.target.value }))} className="control" placeholder="Password min. 6" /><input required value={staffForm.displayName} onChange={(event) => setStaffForm((current) => ({ ...current, displayName: event.target.value }))} className="control" placeholder="Nama petugas" /><input type="email" value={staffForm.email} onChange={(event) => setStaffForm((current) => ({ ...current, email: event.target.value }))} className="control" placeholder="Email" /><input type="tel" value={staffForm.phone} onChange={(event) => setStaffForm((current) => ({ ...current, phone: event.target.value }))} className="control" placeholder="WhatsApp" /><select value={staffForm.role} onChange={(event) => setStaffForm((current) => ({ ...current, role: event.target.value as StaffRole }))} className="control"><option value="inspector">Pemeriksa</option><option value="ras">Team RAS</option><option value="manager">Manager LC</option><option value="admin">Admin</option></select><button className="rounded-xl bg-[#0f6048] px-4 py-3 text-sm font-extrabold text-white sm:col-span-3">Tambah petugas</button></form></section><section className="rounded-[24px] border border-[#b9dfc8] bg-[#f5fbf6] p-5"><h2 className="text-lg font-black text-[#315447]">Penerima report eksternal</h2><p className="mt-1 text-xs leading-5 text-[#71867a]">Kontak ini berada di luar Team RAS dan Manager LC, serta tidak perlu memiliki akun aplikasi.</p><form onSubmit={addRecipient} className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]"><input required value={recipientForm.displayName} onChange={(event) => setRecipientForm((current) => ({ ...current, displayName: event.target.value }))} className="control" placeholder="Nama penerima" /><input required type="email" value={recipientForm.email} onChange={(event) => setRecipientForm((current) => ({ ...current, email: event.target.value }))} className="control" placeholder="Email penerima" /><button className="rounded-xl bg-[#0f6048] px-4 py-3 text-sm font-extrabold text-white">Tambah penerima</button></form>{message && <p className="mt-3 text-sm font-semibold text-[#315447]">{message}</p>}<div className="mt-4 overflow-x-auto rounded-2xl border border-[#dbe6dd] bg-white"><table className="w-full min-w-[560px] text-left text-sm"><thead className="border-b border-[#e5eee7] text-[10px] font-extrabold uppercase tracking-[0.1em] text-[#81958a]"><tr><th className="p-3">Nama</th><th className="p-3">Email</th><th className="p-3">Status</th><th className="p-3 text-right">Aksi</th></tr></thead><tbody>{recipients.map((item) => <tr key={item.id} className="border-b border-[#eef3ef] last:border-0"><td className="p-3 font-bold">{item.displayName}</td><td className="p-3 text-[#60786d]">{item.email}</td><td className="p-3">{item.active ? "Aktif" : "Nonaktif"}</td><td className="p-3 text-right"><button onClick={() => void toggleRecipient(item)} className="rounded-lg border border-[#dbe6dd] px-3 py-1.5 text-xs font-extrabold text-[#0f6048]">{item.active ? "Nonaktifkan" : "Aktifkan"}</button></td></tr>)}</tbody></table></div></section><section className="overflow-x-auto rounded-[24px] border border-[#dbe6dd] bg-white p-5"><h2 className="mb-4 text-lg font-black">Daftar petugas</h2><table className="w-full min-w-[700px] text-left text-sm"><thead className="border-b border-[#e5eee7] text-[10px] font-extrabold uppercase tracking-[0.1em] text-[#81958a]"><tr><th className="pb-3">Nama</th><th className="pb-3">Email</th><th className="pb-3">Peran</th><th className="pb-3">Status</th><th className="pb-3 text-right">Aksi</th></tr></thead><tbody>{staff.map((item) => <tr key={item.userId} className="border-b border-[#eef3ef] last:border-0"><td className="py-3 font-bold">{item.displayName}</td><td className="py-3 text-[#60786d]">{item.email || "—"}</td><td className="py-3"><select value={item.role} onChange={(event) => void onUpdateStaff(item.userId, { role: event.target.value as StaffRole })} className="control max-w-[170px]"><option value="inspector">Pemeriksa</option><option value="ras">Team RAS</option><option value="manager">Manager LC</option><option value="admin">Admin</option></select></td><td className="py-3">{item.active ? "Aktif" : "Nonaktif"}</td><td className="py-3 text-right"><button onClick={() => onResetPassword(item.userId)} className="rounded-lg border border-[#dbe6dd] px-3 py-1.5 text-xs font-extrabold text-[#0f6048]">Atur password</button><button onClick={() => void onUpdateStaff(item.userId, { active: !item.active })} className="rounded-lg border border-[#dbe6dd] px-3 py-1.5 text-xs font-extrabold text-[#0f6048]">{item.active ? "Nonaktifkan" : "Aktifkan"}</button></td></tr>)}</tbody></table></section><button onClick={() => void onRefresh()} className="text-xs font-bold text-[#0f6048]">Refresh petugas</button></section>;
}

function EditStaffPanel() {
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [form, setForm] = useState({ displayName: "", phone: "", role: "inspector" as StaffRole, active: true, password: "" });
  const [message, setMessage] = useState("");
  async function loadStaff() {
    const response = await fetch("/api/staff", { cache: "no-store" });
    if (response.ok) { const data = (await response.json()) as { staff?: StaffUser[] }; setStaff(data.staff ?? []); }
  }
  useEffect(() => { void loadStaff(); }, []);
  function selectStaff(userId: string) {
    const item = staff.find((current) => current.userId === userId);
    setSelectedId(userId);
    if (item) setForm({ displayName: item.displayName, phone: item.phone || "", role: item.role, active: item.active, password: "" });
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedId) return;
    const response = await fetch("/api/staff", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: selectedId, ...form, password: form.password || undefined }) });
    const data = (await response.json()) as { error?: string };
    setMessage(response.ok ? "Data petugas berhasil diperbarui." : data.error || "Gagal memperbarui petugas.");
    if (response.ok) { setForm((current) => ({ ...current, password: "" })); await loadStaff(); }
  }
  return <section className="rounded-[24px] border border-[#dbe6dd] bg-white p-5"><h2 className="text-lg font-black">Edit petugas</h2><p className="mt-1 text-xs leading-5 text-[#81958a]">Pilih petugas yang sudah ada untuk memperbarui datanya. Tidak perlu menambah User ID baru.</p><div className="mt-4 grid gap-3 sm:grid-cols-2"><select value={selectedId} onChange={(event) => selectStaff(event.target.value)} className="control"><option value="">Pilih petugas</option>{staff.map((item) => <option key={item.userId} value={item.userId}>{item.displayName} · {item.userId}</option>)}</select><input value={form.displayName} onChange={(event) => setForm((current) => ({ ...current, displayName: event.target.value }))} className="control" placeholder="Nama petugas" disabled={!selectedId} /><input type="tel" value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} className="control" placeholder="WhatsApp" disabled={!selectedId} /><select value={form.role} onChange={(event) => setForm((current) => ({ ...current, role: event.target.value as StaffRole }))} className="control" disabled={!selectedId}><option value="inspector">Pemeriksa</option><option value="ras">Team RAS</option><option value="manager">Manager LC</option><option value="admin">Admin</option></select><input type="password" value={form.password} onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))} className="control" placeholder="Password baru (opsional)" disabled={!selectedId} /><label className="flex items-center gap-2 rounded-xl border border-[#dbe6dd] px-3 py-2 text-xs font-bold text-[#60786d]"><input type="checkbox" checked={form.active} onChange={(event) => setForm((current) => ({ ...current, active: event.target.checked }))} disabled={!selectedId} /> Aktif</label><button onClick={save} disabled={!selectedId} className="rounded-xl bg-[#0f6048] px-4 py-3 text-sm font-extrabold text-white disabled:cursor-not-allowed disabled:opacity-50">Simpan perubahan</button></div>{message && <p className="mt-3 text-sm font-semibold text-[#315447]">{message}</p>}</section>;
}

function AdminWhatsAppPanel() {
  const [admin, setAdmin] = useState<StaffUser | null>(null);
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => { void fetch("/api/staff", { cache: "no-store" }).then(async (response) => { if (response.ok) { const data = (await response.json()) as { staff?: StaffUser[] }; const item = (data.staff ?? []).find((staff) => staff.role === "admin"); setAdmin(item ?? null); setPhone(item?.phone || ""); } }); }, []);
  async function savePhone(event: React.FormEvent) {
    event.preventDefault();
    if (!admin) return;
    const response = await fetch("/api/staff", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: admin.userId, phone }) });
    const data = (await response.json()) as { error?: string };
    setMessage(response.ok ? "Nomor WhatsApp Admin berhasil disimpan." : data.error || "Gagal menyimpan nomor WhatsApp.");
  }
  return <section className="rounded-[24px] border border-[#b9dfc8] bg-[#f5fbf6] p-5"><h2 className="text-lg font-black text-[#315447]">WhatsApp Admin</h2><p className="mt-1 text-xs leading-5 text-[#71867a]">Nomor ini digunakan untuk menerima notice otomatis setelah Team RAS atau Manager LC melakukan verifikasi.</p><form onSubmit={savePhone} className="mt-4 flex flex-wrap gap-3"><input required type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className="control max-w-sm" placeholder="Contoh: 081234567890" /><button className="rounded-xl bg-[#0f6048] px-4 py-3 text-sm font-extrabold text-white">Simpan WhatsApp Admin</button></form>{message && <p className="mt-3 text-sm font-semibold text-[#315447]">{message}</p>}</section>;
}

function VerifierWhatsAppPanel() {
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [message, setMessage] = useState("");
  async function loadUsers() {
    const response = await fetch("/api/staff", { cache: "no-store" });
    if (response.ok) setUsers(((await response.json()) as { staff?: StaffUser[] }).staff?.filter((item) => item.role === "ras" || item.role === "manager") ?? []);
  }
  useEffect(() => { void loadUsers(); }, []);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    const entries = users.map((item) => fetch("/api/staff", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: item.userId, phone: item.phone || "" }) }));
    const responses = await Promise.all(entries);
    setMessage(responses.every((response) => response.ok) ? "Nomor WhatsApp semua Team RAS dan Manager LC berhasil disimpan." : "Sebagian nomor gagal disimpan.");
    await loadUsers();
  }
  return <section className="rounded-[24px] border border-[#b9dfc8] bg-[#f5fbf6] p-5"><h2 className="text-lg font-black text-[#315447]">WhatsApp Tim Verifikasi</h2><p className="mt-1 text-xs leading-5 text-[#71867a]">Semua akun Team RAS dan Manager LC yang memiliki nomor akan menerima notice otomatis.</p><form onSubmit={save} className="mt-4 space-y-3">{users.map((item) => <div key={item.userId} className="grid gap-2 sm:grid-cols-[180px_1fr]"><label className="self-center text-sm font-bold text-[#315447]">{item.displayName}<span className="ml-1 text-[10px] font-semibold uppercase text-[#81958a]">{item.role === "ras" ? "RAS" : "Manager LC"}</span></label><input required type="tel" value={item.phone || ""} onChange={(event) => setUsers((current) => current.map((user) => user.userId === item.userId ? { ...user, phone: event.target.value } : user))} className="control" placeholder="Nomor WhatsApp" /></div>)}<button disabled={!users.length} className="rounded-xl bg-[#0f6048] px-4 py-3 text-sm font-extrabold text-white disabled:opacity-50">Simpan semua nomor tim</button></form>{!users.length && <p className="mt-3 text-xs text-[#81958a]">Belum ada petugas Team RAS atau Manager LC.</p>}{message && <p className="mt-3 text-sm font-semibold text-[#315447]">{message}</p>}</section>;
}

function StaffDeletePanel({ staff, onRefresh }: { staff: StaffUser[]; onRefresh: () => Promise<void> }) {
  const [message, setMessage] = useState("");
  async function removeStaff(item: StaffUser) {
    if (!window.confirm(`Hapus petugas ${item.displayName}? Data akun tidak dapat dipulihkan.`)) return;
    const response = await fetch("/api/staff", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: item.userId }) });
    const data = (await response.json()) as { error?: string };
    setMessage(response.ok ? `${item.displayName} berhasil dihapus.` : data.error || "Gagal menghapus petugas.");
    if (response.ok) await onRefresh();
  }
  return <section className="rounded-[24px] border border-[#f1c4bd] bg-[#fff7f5] p-5"><h2 className="text-lg font-black text-[#8e4035]">Hapus petugas</h2><p className="mt-1 text-xs leading-5 text-[#9d5a50]">Gunakan hanya untuk akun yang sudah tidak bertugas. Admin yang sedang login tidak dapat dihapus.</p><div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{staff.filter((item) => item.role !== "admin").map((item) => <div key={item.userId} className="flex items-center justify-between gap-3 rounded-xl border border-[#f1d7d2] bg-white px-3 py-2"><div className="min-w-0"><p className="truncate text-sm font-bold text-[#315447]">{item.displayName}</p><p className="truncate text-[11px] text-[#81958a]">{item.userId} · {item.role}</p></div><button onClick={() => void removeStaff(item)} className="shrink-0 rounded-lg bg-[#a6493b] px-2.5 py-1.5 text-[11px] font-extrabold text-white">Hapus</button></div>)}</div>{message && <p className="mt-3 text-sm font-semibold text-[#8e4035]">{message}</p>}</section>;
}

function RecipientDeletePanel() {
  const [recipients, setRecipients] = useState<ReportRecipient[]>([]);
  const [message, setMessage] = useState("");
  async function loadRecipients() {
    const response = await fetch("/api/recipients", { cache: "no-store" });
    if (response.ok) setRecipients(((await response.json()) as { recipients?: ReportRecipient[] }).recipients ?? []);
  }
  useEffect(() => { void loadRecipients(); }, []);
  async function removeRecipient(item: ReportRecipient) {
    if (!window.confirm(`Hapus penerima report ${item.displayName}?`)) return;
    const response = await fetch("/api/recipients", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: item.id }) });
    const data = (await response.json()) as { error?: string };
    setMessage(response.ok ? `${item.displayName} berhasil dihapus.` : data.error || "Gagal menghapus penerima.");
    if (response.ok) await loadRecipients();
  }
  return <section className="rounded-[24px] border border-[#f1c4bd] bg-[#fff7f5] p-5"><h2 className="text-lg font-black text-[#8e4035]">Hapus penerima report</h2><p className="mt-1 text-xs leading-5 text-[#9d5a50]">Hapus kontak penerima report yang sudah tidak digunakan.</p><div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{recipients.map((item) => <div key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-[#f1d7d2] bg-white px-3 py-2"><div className="min-w-0"><p className="truncate text-sm font-bold text-[#315447]">{item.displayName}</p><p className="truncate text-[11px] text-[#81958a]">{item.email}</p></div><button onClick={() => void removeRecipient(item)} className="shrink-0 rounded-lg bg-[#a6493b] px-2.5 py-1.5 text-[11px] font-extrabold text-white">Hapus</button></div>)}</div>{message && <p className="mt-3 text-sm font-semibold text-[#8e4035]">{message}</p>}</section>;
}

function StaffAccessNotice({ onLogin }: { onLogin: () => Promise<void> }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  async function login(event: React.FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password }) });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) { setMessage(data.error || "Login gagal."); return; }
    setMessage("Login berhasil.");
    await onLogin();
  }
  return <section className="max-w-xl rounded-[24px] border border-[#f1d7a6] bg-[#fffaf0] p-6"><p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#a16d1d]">Login admin</p><h1 className="mt-1 text-2xl font-black text-[#6e4b17]">Masuk untuk mengatur petugas</h1><p className="mt-3 text-sm leading-6 text-[#7e6336]">Menu terlihat di Worker publik, tetapi penambahan dan perubahan petugas tetap hanya dapat dilakukan setelah login Admin.</p><form onSubmit={login} className="mt-5 grid gap-3 sm:grid-cols-2"><input required value={username} onChange={(event) => setUsername(event.target.value)} className="control" placeholder="Username admin" autoComplete="username" /><input required type="password" value={password} onChange={(event) => setPassword(event.target.value)} className="control" placeholder="Password admin" autoComplete="current-password" /><button className="rounded-xl bg-[#0f6048] px-4 py-3 text-sm font-extrabold text-white sm:col-span-2">Login Admin</button></form>{message && <p className="mt-3 text-sm font-semibold text-[#7e6336]">{message}</p>}</section>;
}

function LoginScreen({ onLogin }: { onLogin: () => Promise<void> }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [showIntro, setShowIntro] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setShowIntro(false), 1500);
    return () => window.clearTimeout(timer);
  }, []);
  async function login(event: React.FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password }) });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) { setMessage(data.error || "Login gagal."); return; }
    await onLogin();
  }
  if (showIntro) return <main className="login-splash grid min-h-screen place-items-center bg-[#f6f8f5] text-[#17352b]"><section className="text-center"><div className="splash-mark mx-auto grid h-24 w-24 place-items-center rounded-[30px] bg-[#0f6048] text-2xl font-black tracking-[0.12em] text-white">RAS</div><p className="splash-title mt-6 text-sm font-black uppercase tracking-[0.24em] text-[#0f6048]">QC REPLANTING</p><div className="splash-line mx-auto mt-5 h-1 w-20 rounded-full bg-[#bce7c8]" /></section></main>;
  return <main className="login-shell grid min-h-screen place-items-center bg-[#f6f8f5] px-4 py-10 text-[#17352b]"><section className="login-card w-full max-w-md rounded-[28px] border border-[#dbe6dd] bg-white p-7 shadow-[0_20px_50px_rgb(31_65_49/10%)]"><div className="text-center"><div className="login-logo mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#0f6048] text-white"><Leaf size={26} /></div><p className="login-kicker mt-5 text-xs font-extrabold uppercase tracking-[0.18em] text-[#71867a]">QC Replanting Sync</p><h1 className="login-title mt-2 text-2xl font-black">Login Aplikasi</h1><p className="login-subtitle mt-2 text-sm leading-6 text-[#72857b]">Gunakan User ID dan password sesuai peran Admin, Pemeriksa, atau Verifikator.</p></div><form onSubmit={login} className="login-form mt-6 grid gap-3"><input required value={username} onChange={(event) => setUsername(event.target.value)} className="control" placeholder="User ID" autoComplete="username" /><input required type="password" value={password} onChange={(event) => setPassword(event.target.value)} className="control" placeholder="Password" autoComplete="current-password" /><button className="login-button rounded-xl bg-[#0f6048] px-4 py-3 font-extrabold text-white">Masuk</button></form>{message && <p className="mt-3 text-center text-sm font-semibold text-[#a6493b]">{message}</p>}<div className="login-roles mt-5 grid gap-2 rounded-2xl bg-[#f3f8f4] p-4 text-xs text-[#60786d]"><p><b>Admin:</b> mengatur petugas dan email report.</p><p><b>Pemeriksa:</b> mengisi pemeriksaan QC.</p><p><b>Verifikator:</b> mengesahkan Team RAS atau Manager LC.</p></div></section></main>;
}

function SignaturePad({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (!value) return;
    const image = new Image();
    image.onload = () => context.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.src = value;
  }, [value]);
  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return [0, 0];
    const bounds = canvas.getBoundingClientRect();
    return [(event.clientX - bounds.left) * (canvas.width / bounds.width), (event.clientY - bounds.top) * (canvas.height / bounds.height)];
  };
  const start = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const [x, y] = point(event);
    drawingRef.current = true;
    canvas.setPointerCapture(event.pointerId);
    context.beginPath();
    context.moveTo(x, y);
  };
  const draw = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;
    const [x, y] = point(event);
    context.lineWidth = 3;
    context.lineCap = "round";
    context.strokeStyle = "#17352b";
    context.lineTo(x, y);
    context.stroke();
  };
  const finish = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    onChange(canvasRef.current?.toDataURL("image/png") ?? "");
  };
  const clear = () => {
    const canvas = canvasRef.current;
    canvas?.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    onChange("");
  };
  return <div><div className="flex items-center justify-between"><p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#71867a]">{label}</p><button type="button" onClick={clear} className="text-[10px] font-bold text-[#a6493b]">Hapus</button></div><canvas ref={canvasRef} width={640} height={160} onPointerDown={start} onPointerMove={draw} onPointerUp={finish} onPointerLeave={finish} className="mt-1 h-24 w-full touch-none rounded-xl border border-dashed border-[#a9c8b0] bg-white" /></div>;
}

function InspectionReport({ record: sourceRecord, allRecords, preview = false, onBack, onUpdated }: { record?: InspectionRecord; allRecords: InspectionRecord[]; preview?: boolean; onBack: () => void; onUpdated: (record: InspectionRecord) => void }) {
  const [rasName, setRasName] = useState("");
  const [managerName, setManagerName] = useState("");
  const [rasSignature, setRasSignature] = useState("");
  const [managerSignature, setManagerSignature] = useState("");
  const [email, setEmail] = useState("");
  const [emailPreview, setEmailPreview] = useState<{ to: string; subject: string; body: string } | null>(null);
  const [message, setMessage] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminEmails, setAdminEmails] = useState<string[]>([]);
  const [verifierPhones, setVerifierPhones] = useState<{ ras: string[]; manager: string[] }>({ ras: [], manager: [] });
  const [adminPhone, setAdminPhone] = useState("");
  useEffect(() => {
    void fetch("/api/staff", { cache: "no-store" }).then(async (response) => {
      const data = (await response.json()) as { current?: StaffUser; staff?: StaffUser[] };
      setIsAdmin(data.current?.role === "admin");
      const configuredRecipients = (data.staff ?? []).filter((item) => item.reportRecipient && item.email).map((item) => item.email);
      setAdminEmails(configuredRecipients);
      setEmail(configuredRecipients.join(", "));
      setVerifierPhones({ ras: data.staff?.filter((item) => item.role === "ras" && item.phone).map((item) => item.phone || "") ?? [], manager: data.staff?.filter((item) => item.role === "manager" && item.phone).map((item) => item.phone || "") ?? [] });
      setAdminPhone(data.staff?.find((item) => item.role === "admin")?.phone || "");
      if (data.current?.role === "admin") {
        const recipientResponse = await fetch("/api/recipients", { cache: "no-store" });
        if (recipientResponse.ok) {
          const recipientData = (await recipientResponse.json()) as { recipients?: ReportRecipient[] };
          const recipients = (recipientData.recipients ?? []).filter((item) => item.active && item.email);
          setAdminEmails(recipients.map((item) => item.email));
          setEmail(recipients.map((item) => item.email).join(", "));
        }
      }
    }).catch(() => setIsAdmin(false));
  }, []);
  if (!sourceRecord) return <EmptyState onNew={onBack} />;
  const record = preview ? sourceRecord : aggregateBlockRecord(sourceRecord, allRecords);
  const form = QC_FORMS[sourceRecord.type as QcType];
  const answers = record.answers ?? [];
  const notifyAdminOnWhatsApp = (role: "ras" | "manager", verifierName: string, inspection: InspectionRecord) => {
    const label = role === "ras" ? "Team RAS" : "Manager LC";
    const notice = `PEMBERITAHUAN VERIFIKASI QC REPLANTING\n\nPemeriksaan: ${form?.label ?? inspection.type}\nPT/Kebun: ${inspection.pt || "—"} / ${inspection.kebun || "—"}\nAfdeling/Blok: ${inspection.afdeling || "—"} / ${inspection.blok || "—"}\nPemeriksa: ${inspection.inspector || "—"}\nNilai QC: ${Number(inspection.score).toFixed(1)}%\nKategori: ${inspection.category}\n\n${label} (${verifierName}) telah menyelesaikan verifikasi.\nMohon dilakukan pengecekan laporan QC Replanting.`;
    const rawPhones = [adminPhone, ...verifierPhones.ras, ...verifierPhones.manager].map((value) => value.replace(/[^0-9]/g, ""));
    let opened = 0;
    rawPhones.forEach((rawPhone) => { const phone = rawPhone.startsWith("0") ? `62${rawPhone.slice(1)}` : rawPhone; if (phone) { window.open(`https://wa.me/${phone}?text=${encodeURIComponent(notice)}`, "_blank", "noopener,noreferrer"); opened += 1; } });
    return opened;
  };
  const verify = async (role: "ras" | "manager", name: string, signature: string) => {
    if (preview) { setMessage("Preview belum dapat diverifikasi. Simpan inspeksi terlebih dahulu."); return; }
    if (!name.trim() || !signature) { setMessage("Nama dan tanda tangan verifikator wajib diisi."); return; }
    const response = await fetch("/api/inspections", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: record.id, role, verifierName: name, signature }) });
    const data = (await response.json()) as { inspection?: InspectionRecord; error?: string };
    if (!response.ok || !data.inspection) { setMessage(data.error || "Verifikasi gagal."); return; }
    onUpdated(data.inspection);
    setRasSignature(role === "ras" ? "" : rasSignature);
    setManagerSignature(role === "manager" ? "" : managerSignature);
    const notified = notifyAdminOnWhatsApp(role, name.trim(), data.inspection);
    setMessage(`${role === "ras" ? "Team RAS" : "Manager LC"} berhasil memverifikasi.${notified ? ` ${notified} notice WhatsApp dibuka.` : " Nomor WhatsApp belum diatur."}`);
  };
  const sendEmail = () => {
    if (!isAdmin) { setMessage("Fitur email report hanya tersedia untuk Admin."); return; }
    if (preview) { setMessage("Preview belum dapat dikirim. Simpan inspeksi terlebih dahulu."); return; }
    const recipients = email.split(/[;,]/).map((item) => item.trim()).filter(Boolean);
    if (!recipients.length) { setMessage("Minimal satu email penerima wajib diisi."); return; }
    const firstRecipient = recipients[0];
    const namedRecipient = firstRecipient.match(/^(.+?)\s*<([^>]+)>$/);
    const firstName = namedRecipient?.[1]?.trim() || firstRecipient.split("@")[0].replace(/[._-]+/g, " ");
    const recipientAddresses = recipients.map((item) => item.match(/^(.+?)\s*<([^>]+)>$/)?.[2]?.trim() || item);
    const addresses = Array.from(new Set([...adminEmails, ...recipientAddresses])).join(",");
    const subject = `Pemeriksaan dan Verifikasi QC Replanting - ${form?.label ?? record.type}`;
    const rows = form?.criteria.map((criterion, index) => {
      const answer = answers.find((item) => item.key === criterion.key);
      const itemScore = scoreForResult(record.type as QcType, criterion.key, answer?.result ?? "") ?? 0;
      const result = answer?.result || "Belum diisi";
      const followUp = itemScore >= 100 ? "Standar tercapai" : "Tindak lanjut dan pemeriksaan ulang";
      return `${index + 1}. ${criterion.label}\n   Standar: ${criterion.standard}\n   Bobot: ${Math.round(criterion.weight * 100)}%\n   Hasil: ${result}\n   Nilai: ${itemScore.toFixed(1)}%\n   Tindak lanjut: ${followUp}`;
    }).join("\n\n");
    const body = `Dear Bapak ${firstName},\n\nPEMBERITAHUAN\nPemeriksaan dan verifikasi quality control replanting telah dilakukan.\n\nBerikut kami sampaikan hasil pemeriksaan quality control replanting.\n\nLAPORAN QUALITY CONTROL REPLANTING\nPemeriksaan: ${form?.label ?? record.type}\nPT/Kebun: ${record.pt || "—"} / ${record.kebun || "—"}\nAfdeling/Blok: ${record.afdeling || "—"} / ${record.blok || "—"}\nPemeriksa: ${record.inspector || "—"}\nTanggal pemeriksaan: ${formatDate(record.inspectionDate)}\n\nNILAI QC: ${Number(record.score).toFixed(1)}%\nKATEGORI: ${record.category}\n${record.decisionNote}\n\nHASIL PEMERIKSAAN\n${rows}\n\nCATATAN LAPANGAN\n${record.notes || "—"}\n\nVERIFIKASI\nTeam RAS: ${record.rasVerifier || "Belum diverifikasi"}${record.rasVerifiedAt ? ` · ${formatDate(record.rasVerifiedAt)}` : ""}\nManager LC: ${record.managerVerifier || "Belum diverifikasi"}${record.managerVerifiedAt ? ` · ${formatDate(record.managerVerifiedAt)}` : ""}\n\nDemikian kami sampaikan. Terima kasih.`;
    const tableRows = ["No | Parameter | Standar | Bobot | Hasil | Nilai | Tindak lanjut", "---|-----------|---------|-------|-------|-------|----------------", ...rows.split("\n\n").map((row, index) => { const lines = row.split("\n"); return [String(index + 1), lines[0].replace(/^\d+\.\s*/, ""), lines[1]?.replace("Standar: ", "") || "—", lines[2]?.replace("Bobot: ", "") || "—", lines[3]?.replace("Hasil: ", "") || "—", lines[4]?.replace("Nilai: ", "") || "—", lines[5]?.replace("Tindak lanjut: ", "") || "—"].join(" | "); })].join("\n");
    const cleanedBody = body.replace(rows, tableRows).replace(/\nPEMBERITAHUAN\nPemeriksaan dan verifikasi quality control replanting telah dilakukan\.\n/, "\n");
    setEmailPreview({ to: addresses, subject, body: cleanedBody });
  };
  const sendWhatsAppNotice = (role: "ras" | "manager") => {
    if (!isAdmin) { setMessage("Notice WhatsApp hanya tersedia untuk Admin."); return; }
    const phones = verifierPhones[role].map((value) => value.replace(/[^0-9]/g, "")).map((rawPhone) => rawPhone.startsWith("0") ? `62${rawPhone.slice(1)}` : rawPhone).filter(Boolean);
    if (!phones.length) { setMessage(`Nomor WhatsApp ${role === "ras" ? "Team RAS" : "Manager LC"} belum diatur oleh Admin.`); return; }
    const label = role === "ras" ? "Team RAS" : "Manager LC";
    const notice = `Dear ${label},\n\nPemberitahuan: pemeriksaan dan verifikasi quality control replanting telah dilakukan.\n\nPemeriksaan: ${form?.label ?? record.type}\nPT/Kebun: ${record.pt || "—"} / ${record.kebun || "—"}\nAfdeling/Blok: ${record.afdeling || "—"} / ${record.blok || "—"}\nPemeriksa: ${record.inspector || "—"}\nNilai QC: ${Number(record.score).toFixed(1)}%\nKategori: ${record.category}\n\nMohon dapat ditindaklanjuti sesuai hasil pemeriksaan. Terima kasih.`;
    phones.forEach((phone) => window.open(`https://wa.me/${phone}?text=${encodeURIComponent(notice)}`, "_blank", "noopener,noreferrer"));
  };
  return <section className="print-report space-y-6 print:text-black"><div className="flex flex-wrap items-end justify-between gap-3 print:hidden"><div><p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#71867a]">Report QC Replanting</p><h1 className="mt-1 text-3xl font-black">{form?.label ?? record.type}</h1></div><div className="flex gap-2"><button onClick={onBack} className="rounded-xl border border-[#dbe6dd] bg-white px-4 py-3 text-sm font-extrabold text-[#60786d]">Kembali</button><button onClick={() => window.print()} className="rounded-xl bg-[#0f6048] px-4 py-3 text-sm font-extrabold text-white">Cetak report</button></div></div><section className="rounded-[24px] border border-[#dbe6dd] bg-white p-6 shadow-[0_8px_22px_rgb(31_65_49/4%)]"><div className="flex items-center justify-between gap-5 border-b-2 border-[#17352b] pb-4"><div className="text-left"><p className="text-xs font-bold uppercase tracking-[0.12em] text-[#60786d]">HPI Sustainable Palm Oil</p><h2 className="mt-1 text-xl font-black">LAPORAN QUALITY CONTROL REPLANTING</h2><p className="mt-1 text-xs text-[#60786d]">{form?.label ?? record.type} · Tanggal pemeriksaan: {formatDate(record.inspectionDate)}</p></div><img src="/hpi-logo.jpg" alt="HPI Sustainable Palm Oil" className="h-20 w-20 shrink-0 object-contain" /></div><div className="mt-5 grid gap-3 text-sm sm:grid-cols-3"><p><b>PT/Kebun:</b> {record.pt || "—"} / {record.kebun || "—"}</p><p><b>Afdeling/Blok:</b> {record.afdeling || "—"} / {record.blok || "—"}</p><p><b>Pemeriksa:</b> {record.inspector || "—"}</p></div><div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#edf7ef] p-4"><div><p className="text-xs font-bold uppercase tracking-[0.1em] text-[#60786d]">Nilai QC</p><p className="text-3xl font-black text-[#0f6048]">{Number(record.score).toFixed(1)}%</p></div><div><p className="text-xs font-bold uppercase tracking-[0.1em] text-[#60786d]">Kategori</p><p className="text-xl font-black text-[#0f6048]">{record.category}</p></div><p className="max-w-md text-sm font-semibold text-[#315447]">{record.decisionNote}</p></div><div className="mt-6 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="border-b border-[#dbe6dd] text-[10px] font-extrabold uppercase tracking-[0.1em] text-[#81958a]"><tr><th className="pb-3">No</th><th className="pb-3">Parameter</th><th className="pb-3">Standar</th><th className="pb-3">Bobot</th><th className="pb-3">Hasil</th><th className="pb-3">Nilai</th><th className="pb-3">Tindak lanjut</th></tr></thead><tbody>{form?.criteria.map((criterion, index) => { const answer = answers.find((item) => item.key === criterion.key); const itemScore = scoreForResult(record.type as QcType, criterion.key, answer?.result ?? "") ?? 0; return <tr key={criterion.key} className="border-b border-[#eef3ef] align-top"><td className="py-3">{index + 1}</td><td className="py-3 font-bold">{criterion.label}</td><td className="py-3">{criterion.standard}</td><td className="py-3">{Math.round(criterion.weight * 100)}%</td><td className="py-3">{answer?.result || "Belum diisi"}</td><td className="py-3 font-bold">{itemScore.toFixed(1)}%</td><td className="py-3">{itemScore >= 100 ? "Standar tercapai" : "Tindak lanjut dan pemeriksaan ulang"}</td></tr>; })}</tbody></table></div><div className="mt-6"><p className="text-xs font-extrabold uppercase tracking-[0.12em] text-[#71867a]">Grafik nilai per parameter</p><div className="mt-3 space-y-2">{form?.criteria.map((criterion) => { const answer = answers.find((item) => item.key === criterion.key); const itemScore = scoreForResult(record.type as QcType, criterion.key, answer?.result ?? "") ?? 0; return <div key={criterion.key} className="flex items-center gap-3 text-xs"><span className="w-40 truncate">{criterion.label}</span><div className="h-3 flex-1 rounded-full bg-[#edf1ed]"><div className="h-3 rounded-full bg-[#0f6048]" style={{ width: `${Math.max(0, Math.min(100, itemScore))}%` }} /></div><span className="w-14 text-right font-bold">{itemScore.toFixed(0)}%</span></div>; })}</div></div><div className="mt-5 rounded-xl border border-[#dbe6dd] bg-[#fbfdfb] p-3"><p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#71867a]">Catatan lapangan</p><p className="mt-1 whitespace-pre-wrap text-xs text-[#315447]">{record.notes || "—"}</p></div><div className="mt-8 grid gap-6 border-t border-[#dbe6dd] pt-6 text-center sm:grid-cols-2"><div><div className="mx-auto h-20 border-b border-[#60786d]">{record.rasSignature && <img src={record.rasSignature} alt="Tanda tangan Team RAS" className="mx-auto h-20 max-w-full object-contain" />}</div><p className="mt-2 font-bold">{record.rasVerifier || "Team RAS"}</p><p className="text-xs text-[#60786d]">Verifikasi Team RAS{record.rasVerifiedAt ? ` · ${formatDate(record.rasVerifiedAt)}` : ""}</p></div><div><div className="mx-auto h-20 border-b border-[#60786d]">{record.managerSignature && <img src={record.managerSignature} alt="Tanda tangan Manager LC" className="mx-auto h-20 max-w-full object-contain" />}</div><p className="mt-2 font-bold">{record.managerVerifier || "Manager LC"}</p><p className="text-xs text-[#60786d]">Verifikasi Manager LC{record.managerVerifiedAt ? ` · ${formatDate(record.managerVerifiedAt)}` : ""}</p></div></div></section><section className="rounded-[24px] border border-[#dbe6dd] bg-white p-5 print:hidden"><h2 className="font-black">Verifikasi Team RAS dan Manager LC</h2><p className="mt-1 text-xs text-[#81958a]">Bagian pengesahan berada di bawah laporan. Gambar tanda tangan sebelum menekan tombol verifikasi.</p><div className="mt-4 grid gap-5 lg:grid-cols-2"><div className="rounded-2xl border border-[#e4eee6] bg-[#fbfdfb] p-4"><input value={rasName} onChange={(event) => setRasName(event.target.value)} className="control" placeholder="Nama Team RAS" /><div className="mt-3"><SignaturePad label="Tanda tangan Team RAS" value={rasSignature} onChange={setRasSignature} /></div><button onClick={() => void verify("ras", rasName, rasSignature)} className="mt-3 w-full rounded-xl bg-[#0f6048] px-3 py-3 text-xs font-extrabold text-white">Verifikasi Team RAS</button></div><div className="rounded-2xl border border-[#e4eee6] bg-[#fbfdfb] p-4"><input value={managerName} onChange={(event) => setManagerName(event.target.value)} className="control" placeholder="Nama Manager LC" /><div className="mt-3"><SignaturePad label="Tanda tangan Manager LC" value={managerSignature} onChange={setManagerSignature} /></div><button onClick={() => void verify("manager", managerName, managerSignature)} className="mt-3 w-full rounded-xl bg-[#0f6048] px-3 py-3 text-xs font-extrabold text-white">Verifikasi Manager LC</button></div></div>{isAdmin && <div className="mt-5 flex flex-wrap gap-2"><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} className="control min-w-[260px] flex-1" placeholder="Email penerima report" /><button onClick={sendEmail} disabled={!email} className="rounded-xl bg-[#0f6048] px-4 py-3 text-sm font-extrabold text-white disabled:opacity-50">Buat email report (Admin)</button></div>}{!isAdmin && <p className="mt-4 text-xs font-semibold text-[#81958a]">Fitur email report hanya tersedia untuk Admin.</p>}{message && <p className="mt-3 text-sm font-semibold text-[#315447]">{message}</p>}</section>{isAdmin && <div className="mt-4 flex flex-wrap gap-2"><button onClick={() => sendWhatsAppNotice("ras")} className="rounded-xl border border-[#b9dfc8] bg-[#effaf1] px-3 py-2 text-xs font-extrabold text-[#277447]">Notice WhatsApp Team RAS</button><button onClick={() => sendWhatsAppNotice("manager")} className="rounded-xl border border-[#b9dfc8] bg-[#effaf1] px-3 py-2 text-xs font-extrabold text-[#277447]">Notice WhatsApp Manager LC</button></div>}{emailPreview && <EmailPreview preview={emailPreview} onClose={() => setEmailPreview(null)} />}</section>;
}

function EmailPreview({ preview, onClose }: { preview: { to: string; subject: string; body: string }; onClose: () => void }) {
  const openEmail = () => {
    window.location.href = `mailto:${encodeURIComponent(preview.to)}?subject=${encodeURIComponent(preview.subject)}&body=${encodeURIComponent(preview.body)}`;
  };
  return <EmailPreviewTable preview={preview} onClose={onClose} onOpenEmail={openEmail} />;
  return <div className="fixed inset-0 z-[60] grid place-items-center bg-[#17352b]/45 p-4"><section className="max-h-[90vh] w-full max-w-3xl overflow-hidden rounded-[24px] bg-white shadow-[0_24px_70px_rgb(23_53_43/25%)]"><div className="flex items-center justify-between border-b border-[#dbe6dd] px-5 py-4"><div><p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#71867a]">Preview email report</p><h2 className="mt-1 text-xl font-black">Sebelum dikirim</h2></div><button onClick={onClose} className="rounded-xl border border-[#dbe6dd] px-3 py-2 text-sm font-extrabold text-[#60786d]">Tutup</button></div><div className="space-y-3 overflow-y-auto p-5"><div><p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#71867a]">Penerima</p><p className="mt-1 rounded-xl bg-[#f3f8f4] px-3 py-2 text-sm text-[#315447]">{preview.to}</p></div><div><p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#71867a]">Subjek</p><p className="mt-1 rounded-xl bg-[#f3f8f4] px-3 py-2 text-sm font-bold text-[#315447]">{preview.subject}</p></div><div><p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#71867a]">Isi email</p><textarea readOnly value={preview.body} className="mt-1 min-h-[360px] w-full resize-y rounded-xl border border-[#dbe6dd] bg-[#fbfdfb] p-3 text-sm leading-6 text-[#315447]" /></div></div><div className="flex justify-end gap-2 border-t border-[#dbe6dd] px-5 py-4"><button onClick={onClose} className="rounded-xl border border-[#dbe6dd] bg-white px-4 py-3 text-sm font-extrabold text-[#60786d]">Kembali edit</button><button onClick={openEmail} className="rounded-xl bg-[#0f6048] px-4 py-3 text-sm font-extrabold text-white">Buka aplikasi email</button></div></section></div>;
}

function EmailPreviewTable({ preview, onClose, onOpenEmail: originalOnOpenEmail }: { preview: { to: string; subject: string; body: string }; onClose: () => void; onOpenEmail: () => void }) {
  const [beforeResults, resultsAndAfter] = preview.body.split("\nHASIL PEMERIKSAAN\n");
  const [tableText, afterTable] = (resultsAndAfter || "").split("\n\nCATATAN LAPANGAN\n");
  const lines = (tableText || "").split("\n").filter(Boolean);
  const columns = (lines[0] || "").split("|").map((item) => item.trim());
  const rows = lines.slice(2).map((line) => line.split("|").map((item) => item.trim()));
  const downloadTableJpeg = () => {
    const canvas = document.createElement("canvas");
    const cellWidths = [60, 270, 270, 90, 170, 110, 300];
    const rowHeight = 58;
    canvas.width = cellWidths.reduce((total, width) => total + width, 0) + 40;
    canvas.height = 90 + (rows.length + 1) * rowHeight + 40;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#0f6048";
    context.font = "700 24px Arial";
    context.fillText("HASIL PEMERIKSAAN QC REPLANTING", 20, 38);
    const drawRow = (cells: string[], y: number, header = false) => {
      let x = 20;
      context.fillStyle = header ? "#edf7ef" : "#ffffff";
      context.fillRect(x, y, canvas.width - 40, rowHeight);
      cells.forEach((cell, index) => {
        const width = cellWidths[index] ?? 200;
        context.strokeStyle = "#dbe6dd";
        context.strokeRect(x, y, width, rowHeight);
        context.fillStyle = header ? "#315447" : "#17352b";
        context.font = `${header ? "700" : "400"} 16px Arial`;
        context.fillText(cell.slice(0, 42), x + 10, y + 34);
        x += width;
      });
    };
    drawRow(columns, 60, true);
    rows.forEach((row, index) => drawRow(row, 60 + (index + 1) * rowHeight));
    canvas.toBlob((blob) => { if (!blob) return; const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = "hasil-pemeriksaan-qc-replanting.jpg"; link.click(); URL.revokeObjectURL(url); }, "image/jpeg", 0.92);
  };
  const onOpenEmail = () => { downloadTableJpeg(); originalOnOpenEmail(); };
  return <div className="fixed inset-0 z-[60] grid place-items-center bg-[#17352b]/45 p-4"><section className="max-h-[92vh] w-full max-w-6xl overflow-hidden rounded-[24px] bg-white shadow-[0_24px_70px_rgb(23_53_43/25%)]"><div className="flex items-center justify-between border-b border-[#dbe6dd] px-5 py-4"><div><p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#71867a]">Preview email report</p><h2 className="mt-1 text-xl font-black">Sebelum dikirim</h2></div><button onClick={onClose} className="rounded-xl border border-[#dbe6dd] px-3 py-2 text-sm font-extrabold text-[#60786d]">Tutup</button></div><div className="max-h-[calc(92vh-142px)] space-y-5 overflow-y-auto p-5"><div className="grid gap-3 sm:grid-cols-2"><div><p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#71867a]">Penerima</p><p className="mt-1 rounded-xl bg-[#f3f8f4] px-3 py-2 text-sm text-[#315447]">{preview.to}</p></div><div><p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#71867a]">Subjek</p><p className="mt-1 rounded-xl bg-[#f3f8f4] px-3 py-2 text-sm font-bold text-[#315447]">{preview.subject}</p></div></div><pre className="whitespace-pre-wrap rounded-xl bg-[#fbfdfb] p-4 text-sm leading-6 text-[#315447]">{beforeResults}</pre><div><p className="mb-2 text-xs font-extrabold uppercase tracking-[0.12em] text-[#71867a]">Hasil pemeriksaan</p><div className="overflow-x-auto rounded-xl border border-[#dbe6dd]"><table className="w-full min-w-[980px] border-collapse text-left text-xs"><thead className="bg-[#edf7ef] text-[10px] font-extrabold uppercase tracking-[0.08em] text-[#315447]"><tr>{columns.map((column) => <th key={column} className="border-b border-[#dbe6dd] px-3 py-3">{column}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={`${row[0] || "row"}-${index}`} className="border-b border-[#eef3ef] last:border-0"><td className="px-3 py-3 font-bold text-[#0f6048]">{row[0]}</td>{row.slice(1).map((cell, cellIndex) => <td key={`${index}-${cellIndex}`} className="px-3 py-3 text-[#315447]">{cell}</td>)}</tr>)}</tbody></table></div></div><pre className="whitespace-pre-wrap rounded-xl bg-[#fbfdfb] p-4 text-sm leading-6 text-[#315447]">{afterTable || ""}</pre></div><div className="flex justify-end gap-2 border-t border-[#dbe6dd] px-5 py-4"><button onClick={onClose} className="rounded-xl border border-[#dbe6dd] bg-white px-4 py-3 text-sm font-extrabold text-[#60786d]">Kembali edit</button><button onClick={onOpenEmail} className="rounded-xl bg-[#0f6048] px-4 py-3 text-sm font-extrabold text-white">Buka aplikasi email</button></div></section></div>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-xs font-bold text-[#60786d]"><span className="mb-1.5 block">{label}</span>{children}</label>;
}
