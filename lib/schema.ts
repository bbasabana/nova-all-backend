import { pgTable, uuid, text, integer, bigint, timestamp, customType, index, uniqueIndex, primaryKey } from "drizzle-orm/pg-core";

/** Raw bytes (the encrypted copies). */
const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType() { return "bytea"; },
  toDriver(v) { return v; },
  fromDriver(v) { return Buffer.from(v); },
});

/** A Nova account (shared by Nova Argent and Nova Tâches). The password itself never reaches the server. */
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeen: timestamp("last_seen", { withTimezone: true }),
  lastCountry: text("last_country"),       // where the last connection came from (Vercel: x-vercel-ip-country)
  lastCity: text("last_city"),
  // recovery with the Nova Argent code: the data key, sealed once with the password and once with the code (both made on the PC)
  wrapPw: text("wrap_pw"),
  wrapPin: text("wrap_pin"),
  pinHash: text("pin_hash"),               // scrypt of PBKDF2(code): to check the code before giving wrap_pin
  pinFails: integer("pin_fails").notNull().default(0),
  pinLockedUntil: timestamp("pin_locked_until", { withTimezone: true }),
  passwordChangedAt: timestamp("password_changed_at", { withTimezone: true }),
  conseilPath: text("conseil_path"),       // a copy the support recommends to restore (shown first in the app)
  conseilAt: timestamp("conseil_at", { withTimezone: true }),
  blockedAt: timestamp("blocked_at", { withTimezone: true }),   // set by an admin: no sign-in, no backup, no restore
  blockedReason: text("blocked_reason"),
}, (t) => [uniqueIndex("users_email").on(t.email)]);

/** Which apps an account uses: added the first time an app talks to the server with this account (then "active"). */
export const userApps = pgTable("user_apps", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  app: text("app").notNull(),                // argent | taches | notes | auth
  version: text("version"),                  // the last version seen (3.15.0…)
  device: text("device"),
  firstAt: timestamp("first_at", { withTimezone: true }).notNull().defaultNow(),
  lastAt: timestamp("last_at", { withTimezone: true }).notNull().defaultNow(),
  // set by an admin: the app on every PC goes back to what is online (zero: empty; date: the last copy before that moment)
  resetAt: timestamp("reset_at", { withTimezone: true }),
  resetMode: text("reset_mode"),             // zero | date
}, (t) => [primaryKey({ columns: [t.userId, t.app] }), index("user_apps_app").on(t.app, t.lastAt)]);

/** Refresh tokens (stored hashed): one per signed-in PC. */
export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("sessions_token").on(t.tokenHash), index("sessions_user").on(t.userId)]);

/** One encrypted copy of an app's data. Only its size, date and number of movements are readable. */
export const sauvegardes = pgTable("sauvegardes", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  app: text("app").notNull(),            // argent | taches
  kind: text("kind").notNull(),          // jour | manuel | ancienne
  path: text("path").notNull(),          // <user id>/<app>/<file>
  size: integer("size").notNull().default(0),
  nb: integer("nb").notNull().default(0),
  device: text("device"),
  data: bytea("data").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("sauvegardes_path").on(t.path), index("sauvegardes_user_app").on(t.userId, t.app, t.updatedAt)]);

/** Every synchronisation (for the dashboard). */
export const synchros = pgTable("synchros", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  app: text("app").notNull(),
  kind: text("kind"),
  size: integer("size").notNull().default(0),
  device: text("device"),
  country: text("country"),
  city: text("city"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("synchros_at").on(t.at), index("synchros_user").on(t.userId, t.at)]);

/** What happened on an account (for the dashboard): sign-up, sign-in, recovery, new password, recovery code set. */
export const evenements = pgTable("evenements", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  app: text("app"),                          // for "mise à jour", "première utilisation"…
  detail: text("detail"),                    // "3.14.0 → 3.15.0", the reason of a block…
  device: text("device"),
  country: text("country"),
  city: text("city"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("evenements_user").on(t.userId, t.at)]);

/** Each restore of an online copy, from any app: which copy, did it work, from where. */
export const restaurations = pgTable("restaurations", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  app: text("app").notNull(),
  path: text("path"),
  kind: text("kind"),
  copyAt: timestamp("copy_at", { withTimezone: true }),
  ok: integer("ok").notNull().default(1),   // 1 worked, 0 failed
  error: text("error"),
  source: text("source"),                    // "manuelle" (chosen by the person) or "synchro" (taken from another PC)
  device: text("device"),
  country: text("country"),
  city: text("city"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("restaurations_user").on(t.userId, t.at), index("restaurations_at").on(t.at)]);

/** The support chat: one conversation per account, messages from the person or from us. */
export const messages = pgTable("messages", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  author: text("author").notNull(),          // "user" or "admin"
  body: text("body").notNull(),
  app: text("app"),                          // the app it was written from
  device: text("device"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  readAt: timestamp("read_at", { withTimezone: true }),
}, (t) => [index("messages_user").on(t.userId, t.id), index("messages_at").on(t.at)]);

/** The people who can open the dashboard (separate from the Nova accounts). */
export const admins = pgTable("admins", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastLogin: timestamp("last_login", { withTimezone: true }),
}, (t) => [uniqueIndex("admins_email").on(t.email)]);
