// Gecici SQLite; Etsy'ye cikilmaz.
import "../../test-support/server-only-stub";
import { businessTest as test, seedBusinessScope, businessBeforeEach as beforeEach } from "../../test-support/business-test";
import assert from "node:assert/strict";
import { after, before } from "node:test";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";

let scratch: ScratchDb;
let prisma: typeof import("@/lib/db").prisma;
let svc: typeof import("./service");

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  await seedBusinessScope();
  ({ prisma } = await import("@/lib/db"));
  svc = await import("./service");
});
after(async () => {
  await prisma.$disconnect();
  scratch.cleanup();
});
beforeEach(async () => {
  await scratch.client.execute(`DELETE FROM "Notification"`);
});

test("notify writes once per dedupe key; read/clear", async () => {
  await svc.notify({ kind: "sale", vars: { total: "$20.00", items: 1, title: "Tee" }, dedupeKey: "sale:1" });
  await svc.notify({ kind: "sale", vars: { total: "$20.00", items: 1, title: "Tee" }, dedupeKey: "sale:1" });
  await svc.notify({ kind: "listingsNew", vars: { count: 2 } });
  assert.equal(await svc.unreadCount(), 2);
  const list = await svc.listNotifications();
  assert.equal(list.length, 2);
  assert.deepEqual(list.find((n) => n.kind === "sale")!.vars, { total: "$20.00", items: 1, title: "Tee" });
  await svc.markRead(list[0].id);
  assert.equal(await svc.unreadCount(), 1);
  assert.equal(await svc.markAllRead(), 1);
  assert.equal(await svc.clearNotifications(), 2);
});

test("purge keeps recent ones", async () => {
  await svc.notify({ kind: "listingsChanged", vars: { count: 1 } });
  await prisma.notification.create({ data: { kind: "listingsChanged", vars: "{}", createdAt: new Date("2020-01-01") } });
  assert.equal(await svc.purgeOldNotifications(), 1);
  assert.equal(await prisma.notification.count(), 1);
});
