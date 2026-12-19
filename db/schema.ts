import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const inspections = sqliteTable("inspections", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  pt: text("pt").notNull().default(""),
  kebun: text("kebun").notNull().default(""),
  afdeling: text("afdeling").notNull().default(""),
  blok: text("blok").notNull().default(""),
  samplingPath: text("sampling_path").notNull().default(""),
  samplePlant: text("sample_plant").notNull().default(""),
  latitude: real("latitude"),
  longitude: real("longitude"),
  inspectionDate: text("inspection_date").notNull(),
  activityDate: text("activity_date"),
  inspector: text("inspector").notNull().default(""),
  score: real("score").notNull().default(0),
  category: text("category").notNull().default("Very Poor"),
  decisionNote: text("decision_note").notNull().default(""),
  notes: text("notes").notNull().default(""),
  createdBy: text("created_by"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  rasVerifier: text("ras_verifier"),
  rasVerifiedAt: text("ras_verified_at"),
  rasSignature: text("ras_signature"),
  managerVerifier: text("manager_verifier"),
  managerVerifiedAt: text("manager_verified_at"),
  managerSignature: text("manager_signature"),
});

export const inspectionAnswers = sqliteTable("inspection_answers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  inspectionId: text("inspection_id").notNull().references(() => inspections.id),
  answersJson: text("answers_json").notNull(),
  createdAt: text("created_at").notNull(),
});

export const staffUsers = sqliteTable("staff_users", {
  userId: text("user_id").primaryKey(),
  email: text("email").notNull().default(""),
  phone: text("phone").notNull().default(""),
  reportRecipient: integer("report_recipient", { mode: "boolean" }).notNull().default(false),
  displayName: text("display_name").notNull().default(""),
  passwordHash: text("password_hash").notNull().default(""),
  role: text("role").notNull().default("inspector"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const reportRecipients = sqliteTable("report_recipients", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  displayName: text("display_name").notNull(),
  email: text("email").notNull(),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});
