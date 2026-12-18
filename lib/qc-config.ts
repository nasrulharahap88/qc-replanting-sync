export type Criterion = {
  key: string;
  label: string;
  standard: string;
  weight: number;
  resultOptions?: string[];
};

export type QcForm = {
  label: string;
  shortLabel: string;
  description: string;
  samplePlan: string;
  criteria: Criterion[];
};

export const QC_FORMS = {
  "land-clearing": {
    label: "Land Clearing",
    shortLabel: "Land clearing",
    description: "Kontrol chipping dan aplikasi Hexaconazole.",
    samplePlan: "Jalur 3, 13, 23, 33, ...; 5 titik per jalur.",
    criteria: [
      { key: "chipping-thickness", label: "Ketebalan chipping", standard: "≤ 10 cm", weight: 0.25 },
      { key: "chipping-width", label: "Lebar path hamparan", standard: "3–4,5 m", weight: 0.25 },
      { key: "chipping-layer", label: "Tebal hamparan", standard: "1 lapis", weight: 0.25 },
      { key: "hexaconazole-time", label: "Ketepatan waktu aplikasi", standard: "≤ 7 hari setelah chipping", weight: 0.10 },
      { key: "hexaconazole-dose", label: "Ketepatan dosis", standard: "50SC: 1,43 l/ha; 100SC: 0,71 l/ha", weight: 0.15 },
    ],
  },
  "land-preparation": {
    label: "Land Preparation",
    shortLabel: "Land preparation",
    description: "Kontrol chambering, compacting, drainase, TMAT, dan aplikasi.",
    samplePlan: "Jalur 3, 13, 23, 33, ...; 5 titik per jalur.",
    criteria: [
      { key: "chamber-height", label: "Tinggi chamber", standard: "Minimal 10 cm", weight: 0.15 },
      { key: "chamber-width", label: "Lebar chamber", standard: "Minimal 14 m", weight: 0.10 },
      { key: "chamber-shape", label: "Bentuk chamber", standard: "Berbiku", weight: 0.05 },
      { key: "compactness", label: "Compactness", standard: "50–100 PSI", weight: 0.15 },
      { key: "field-drain-depth", label: "Kedalaman field drain", standard: "0,5–1 m", weight: 0.05 },
      { key: "field-drain-width", label: "Lebar field drain", standard: "0,5–1 m", weight: 0.05 },
      { key: "groundwater-level", label: "Tinggi muka air tanah", standard: "Maksimal 100 cm", weight: 0.15 },
      { key: "metharizium-time", label: "Waktu aplikasi Metharizium", standard: "H-1 chambering", weight: 0.05 },
      { key: "metharizium-dose", label: "Dosis Metharizium", standard: "200 kg/ha", weight: 0.10 },
      { key: "kaptan-time", label: "Waktu aplikasi Kaptan", standard: "H-30 tanam", weight: 0.05 },
      { key: "kaptan-dose", label: "Dosis Kaptan", standard: "286 kg/ha", weight: 0.10 },
    ],
  },
  "pra-tanam": {
    label: "Pra Tanam",
    shortLabel: "Pra tanam",
    description: "Kontrol jarak tanam dan kesiapan lubang tanam.",
    samplePlan: "Baris 3, 13, 23, ...; pokok sampel 5, 10, 15, 20, 25.",
    criteria: [
      { key: "row-spacing", label: "Jarak antar baris", standard: "7,73–7,83 m", weight: 0.20 },
      { key: "plant-spacing", label: "Jarak antar pokok", standard: "8,93–9,03 m", weight: 0.20 },
      { key: "sph", label: "SPH", standard: "136–143 pokok/ha", weight: 0.20 },
      { key: "hole-in-hole", label: "Hole in hole", standard: "Sesuai titik pancang", weight: 0.10 },
      { key: "hole-depth", label: "Kedalaman lubang", standard: "60 cm", weight: 0.30 },
    ],
  },
  tanam: {
    label: "Tanam",
    shortLabel: "Tanam",
    description: "Kontrol material eks pupuk, penempatan, dan kualitas bibit.",
    samplePlan: "Baris 3, 13, 23, ...; pokok sampel 5, 10, 15, 20, 25.",
    criteria: [
      { key: "polybag", label: "Polybag eks bibit", standard: "Diletakkan di pancang tanam", weight: 0.10 },
      { key: "rp", label: "Plastik eks pupuk RP", standard: "Diletakkan di pancang tanam", weight: 0.10 },
      { key: "cfr", label: "Plastik eks pupuk CRF", standard: "Diletakkan di pancang tanam", weight: 0.10 },
      { key: "cuzn", label: "Plastik eks pupuk CuZn", standard: "Diletakkan di pancang tanam", weight: 0.10 },
      { key: "michoriza", label: "Plastik eks Michoriza", standard: "Diletakkan di pancang tanam", weight: 0.10 },
      { key: "trycho", label: "Plastik eks Trycho Compost", standard: "Diletakkan di pancang tanam", weight: 0.10 },
      { key: "rodenticide", label: "Plastik eks Rodentisida", standard: "2 butir/pokok di piringan", weight: 0.10 },
      { key: "seedling-placement", label: "Peletakan bibit", standard: "Berdiri tegak dan 5 bershaf", weight: 0.05 },
      { key: "planting-condition", label: "Kondisi penanaman", standard: "Sesuai panduan penanaman", weight: 0.10 },
      { key: "seedling-quality", label: "Kualitas bibit", standard: "Bibit normal", weight: 0.05 },
      { key: "legume-growth", label: "Pertumbuhan kacangan", standard: "Sesuai panduan", weight: 0.10 },
    ],
  },
  "kesehatan-tanaman": {
    label: "Kesehatan Tanaman",
    shortLabel: "Kesehatan tanaman",
    description: "Kontrol warna daun, kondisi tanaman, hama/penyakit, dan kacangan.",
    samplePlan: "Baris 3, 13, 23, ...; pokok sampel 5, 10, 15, 20, 25.",
    criteria: [
      { key: "leaf-color", label: "Warna daun", standard: "Sesuai Munsell Color Chart", weight: 0.15 },
      { key: "saucer", label: "Kondisi piringan", standard: "Bebas gulma radius 1,5 m dan tidak tergenang", weight: 0.10 },
      { key: "harvesting-path", label: "Kondisi pasar pikul", standard: "Bebas gulma anak kayu/kentosan", weight: 0.10 },
      { key: "field-path", label: "Kondisi gawangan", standard: "Bebas gulma anak kayu/kentosan", weight: 0.05 },
      { key: "stand", label: "Tegakan pokok", standard: "Tidak doyong", weight: 0.15 },
      { key: "pest", label: "Serangan hama", standard: "Tidak terserang hama", weight: 0.15 },
      { key: "disease", label: "Serangan penyakit", standard: "Tidak terserang penyakit", weight: 0.15 },
      { key: "legume", label: "Pertumbuhan kacangan", standard: "Sesuai panduan", weight: 0.15 },
    ],
  },
} satisfies Record<string, QcForm>;

export type QcType = keyof typeof QC_FORMS;

const RESULT_OPTIONS: Record<string, Record<string, string[]>> = {
  "land-clearing": {
    "hexaconazole-dose": ["Sesuai Panduan", "Tidak Sesuai Panduan"],
  },
  "land-preparation": {
    "metharizium-dose": ["Sesuai Panduan", "Tidak Sesuai Panduan"],
    "kaptan-dose": ["Sesuai Panduan", "Tidak Sesuai Panduan"],
  },
  tanam: {
    "seedling-quality": ["Normal", "Tidak Normal"],
    "legume-growth": ["Sesuai Panduan", "Tidak Sesuai Panduan"],
  },
  "kesehatan-tanaman": {
    "leaf-color": ["Sehat", "Kurang Sehat", "Tidak Sehat"],
    saucer: ["Standar", "Semak", "Tergenang"],
    "harvesting-path": ["Standar", "Semak"],
    "field-path": ["Standar", "Semak"],
    stand: ["Standar", "Doyong"],
    pest: ["Tidak Terserang Hama", "Terserang Hama"],
    disease: ["Tidak Terserang Penyakit", "Terserang Penyakit"],
    legume: ["Sesuai Panduan", "Tidak Sesuai Panduan"],
  },
};

export function resultOptionsForCriterion(type: QcType, key: string) {
  return RESULT_OPTIONS[type]?.[key] ?? ["Standar", "Tidak Standar"];
}

export function scoreForResult(type: QcType, key: string, result: string) {
  const options = resultOptionsForCriterion(type, key);
  const index = options.indexOf(result);
  if (index < 0) return null;
  return options.length === 1 ? 100 : ((options.length - 1 - index) / (options.length - 1)) * 100;
}

export type Answer = {
  key: string;
  passCount: number;
  sampleCount: number;
  result: string;
  followUp: string;
};

export function calculateScore(type: QcType, answers: Answer[]) {
  const answerMap = new Map(answers.map((answer) => [answer.key, answer]));
  return QC_FORMS[type].criteria.reduce((score, criterion) => {
    const answer = answerMap.get(criterion.key);
    const resultScore = scoreForResult(type, criterion.key, answer?.result ?? "");
    if (resultScore !== null) return score + resultScore * criterion.weight;
    const sampleCount = Math.max(0, answer?.sampleCount ?? 0);
    const passCount = Math.min(sampleCount, Math.max(0, answer?.passCount ?? 0));
    if (!sampleCount) return score;
    return score + (passCount / sampleCount) * criterion.weight * 100;
  }, 0);
}

export function categoryForScore(score: number) {
  if (score >= 99.999) return { label: "Very Good", tone: "good", note: "Dapat melanjutkan tahap selanjutnya." };
  if (score >= 95) return { label: "Good", tone: "good", note: "Dapat berlanjut seiring perbaikan ketidaksesuaian." };
  if (score >= 90) return { label: "Fair", tone: "fair", note: "Tidak boleh pindah tahap sebelum perbaikan/pengulangan." };
  if (score >= 85) return { label: "Poor", tone: "poor", note: "Pekerjaan tetap berlanjut seiring perbaikan ketidaksesuaian." };
  return { label: "Very Poor", tone: "critical", note: "Pekerjaan tidak boleh berlanjut sebelum perbaikan/pengulangan." };
}
