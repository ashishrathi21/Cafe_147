import assert from "node:assert/strict";
import http from "node:http";
import bcrypt from "bcryptjs";
import { app } from "../src/app.js";
import { prisma } from "../src/config/database.js";
import { env } from "../src/config/env.js";

const createdIds = {
  users: [],
  sessions: [],
  orders: [],
  bills: [],
  expenses: [],
  closings: [],
  auditLogs: [],
};

function parseSetCookie(headers) {
  const raw = headers.getSetCookie ? headers.getSetCookie() : [];
  return raw.map((c) => c.split(";")[0]).join("; ");
}

async function apiFetch(
  baseUrl,
  path,
  { method = "GET", body, cookie = "" } = {},
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      Origin: env.CLIENT_ORIGIN,
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const contentType = res.headers.get("content-type") || "";
  let data = null;
  if (contentType.includes("application/json")) {
    data = await res.json();
  } else if (res.status !== 204) {
    data = Buffer.from(await res.arrayBuffer());
  }
  return { status: res.status, data, headers: res.headers };
}

async function main() {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;

  const suffix = Date.now();
  const adminEmail = `e2e-admin-${suffix}@cafe147.local`;
  const staffEmail = `e2e-staff-${suffix}@cafe147.local`;
  const passwordHash = await bcrypt.hash("TestPass1234!", 10);

  try {
    const adminUser = await prisma.user.create({
      data: {
        name: "E2E Admin",
        email: adminEmail,
        passwordHash,
        role: "OWNER",
      },
    });
    const staffUser = await prisma.user.create({
      data: {
        name: "E2E Staff",
        email: staffEmail,
        passwordHash,
        role: "FRONT_DESK",
      },
    });
    createdIds.users.push(adminUser.id, staffUser.id);

    // 1. Login as Admin & Staff
    const adminLogin = await apiFetch(baseUrl, "/auth/login", {
      method: "POST",
      body: { email: adminEmail, password: "TestPass1234!" },
    });
    assert.equal(adminLogin.status, 200);
    const adminCookie = parseSetCookie(adminLogin.headers);
    assert.ok(adminCookie.includes(env.COOKIE_NAME));

    const staffLogin = await apiFetch(baseUrl, "/auth/login", {
      method: "POST",
      body: { email: staffEmail, password: "TestPass1234!" },
    });
    assert.equal(staffLogin.status, 200);
    const staffCookie = parseSetCookie(staffLogin.headers);

    // Role enforcement: staff cannot access reports or users
    assert.equal(
      (await apiFetch(baseUrl, "/users", { cookie: staffCookie })).status,
      403,
    );
    assert.equal(
      (await apiFetch(baseUrl, "/reports/ledger", { cookie: staffCookie }))
        .status,
      403,
    );

    // 2. Verify 15 QR tables & public menu hides Cigarettes
    const tablesRes = await apiFetch(baseUrl, "/tables", {
      cookie: adminCookie,
    });
    assert.equal(tablesRes.status, 200);
    assert.ok(tablesRes.data.tables.length >= 15);

    const publicMenu = await apiFetch(baseUrl, "/public/menu?table=TBL-01");
    assert.equal(publicMenu.status, 200);
    assert.equal(publicMenu.data.table.code, "TBL-01");
    assert.equal(
      publicMenu.data.products.some((p) => p.category?.type === "CIGARETTE"),
      false,
      "Cigarettes must not appear on public QR menu",
    );

    // 3. Verify all exact Gaming Packages exist
    const pkgRes = await apiFetch(baseUrl, "/gaming/packages", {
      cookie: adminCookie,
    });
    assert.equal(pkgRes.status, 200);
    const pkgByCode = new Map(pkgRes.data.packages.map((p) => [p.code, p]));
    assert.equal(Number(pkgByCode.get("SNOOKER_60").basePrice), 300);
    assert.equal(Number(pkgByCode.get("SNOOKER_30").basePrice), 150);
    assert.equal(Number(pkgByCode.get("SNOOKER_SINGLES_20").basePrice), 100);
    assert.equal(Number(pkgByCode.get("SNOOKER_TRACE_30").basePrice), 150);
    assert.equal(Number(pkgByCode.get("SNOOKER_DOUBLES_30").basePrice), 150);
    assert.equal(Number(pkgByCode.get("SNOOKER_RD_60").basePrice), 300);
    assert.equal(Number(pkgByCode.get("SNOOKER_RD_60").extraPlayerCharge), 50);
    assert.equal(Number(pkgByCode.get("SNOOKER_SHUFFLE").basePrice), 100);
    assert.equal(Number(pkgByCode.get("POOL_60").basePrice), 250);
    assert.equal(Number(pkgByCode.get("POOL_30").basePrice), 150);
    assert.equal(Number(pkgByCode.get("PS_SINGLE_30").basePrice), 100);
    assert.equal(Number(pkgByCode.get("PS_SINGLE_60").basePrice), 150);
    assert.equal(Number(pkgByCode.get("PS_DOUBLE_30").basePrice), 150);
    assert.equal(Number(pkgByCode.get("PS_DOUBLE_60").basePrice), 200);

    const resourcesRes = await apiFetch(baseUrl, "/gaming/resources", {
      cookie: adminCookie,
    });
    const availResources = resourcesRes.data.resources.filter(
      (r) => r.isActive && r.status === "AVAILABLE",
    );
    const snookerAvail = availResources.filter((r) => r.gameType === "SNOOKER");
    const snooker1 =
      snookerAvail[0] ||
      resourcesRes.data.resources.find((r) => r.gameType === "SNOOKER");
    const snooker2 = snookerAvail[1] || snooker1;
    const pool1 =
      availResources.find((r) => r.gameType === "POOL") ||
      resourcesRes.data.resources.find((r) => r.gameType === "POOL");
    const ps1 =
      availResources.find((r) => r.gameType === "PLAYSTATION") ||
      resourcesRes.data.resources.find((r) => r.gameType === "PLAYSTATION");

    // 4. Start Snooker 60m session -> prevents double-starting Snooker 1 -> PlayStation switch rule
    const startSnooker = await apiFetch(baseUrl, "/gaming/sessions", {
      method: "POST",
      cookie: staffCookie,
      body: {
        gameType: "SNOOKER",
        resourceId: snooker1.id,
        resourceLabel: snooker1.name,
        packageId: pkgByCode.get("SNOOKER_60").id,
        tabName: "E2E Rahul Group",
        paymentResponsibility: "GROUP",
        players: [
          { displayName: "Rahul" },
          { displayName: "Amit" },
          { displayName: "Karan" },
          { displayName: "Vikram" },
        ],
      },
    });
    assert.equal(startSnooker.status, 201);
    const snookerSessionId = startSnooker.data.session.id;
    const tabId = startSnooker.data.session.billId;
    createdIds.sessions.push(snookerSessionId);
    createdIds.bills.push(tabId);

    // Cross-game tab attachment must be rejected (Pool cannot attach to a Snooker tab)
    if (pool1) {
      const crossGameAttach = await apiFetch(baseUrl, "/gaming/sessions", {
        method: "POST",
        cookie: staffCookie,
        body: {
          gameType: "POOL",
          resourceId: pool1.id,
          resourceLabel: pool1.name,
          packageId: pkgByCode.get("POOL_30").id,
          billId: tabId,
          players: [{ displayName: "Pool Player" }],
        },
      });
      assert.equal(crossGameAttach.status, 400);
    }

    // QR Table tab cannot be attached to a gaming session
    const qrTableTab = await apiFetch(baseUrl, "/bills", {
      method: "POST",
      cookie: staffCookie,
      body: {
        tabName: "E2E QR Table 1",
        tableId: tablesRes.data.tables[0].id,
      },
    });
    assert.equal(qrTableTab.status, 201);
    createdIds.bills.push(qrTableTab.data.bill.id);

    const qrTableAttachRes = await apiFetch(baseUrl, "/gaming/sessions", {
      method: "POST",
      cookie: staffCookie,
      body: {
        gameType: "SNOOKER",
        resourceId: snooker2.id,
        resourceLabel: snooker2.name,
        packageId: pkgByCode.get("SNOOKER_SINGLES_20").id,
        billId: qrTableTab.data.bill.id,
        players: [{ displayName: "S1" }, { displayName: "S2" }],
      },
    });
    assert.equal(qrTableAttachRes.status, 400);

    // Mid-session extra player: Singles (20 min, Max 2) + add 3rd player mid-session
    // -> base price + one extra-player fee. The extra-player fee is admin-configurable
    // per package, so derive the expected amount from the package's own rate.
    if (snooker2.id !== snooker1.id) {
      const singlesPkg = pkgByCode.get("SNOOKER_SINGLES_20");
      const singlesBase = Number(singlesPkg.basePrice);
      const extraRate =
        Number(singlesPkg.extraPlayerCharge) > 0
          ? Number(singlesPkg.extraPlayerCharge)
          : 50;
      const singlesStart = await apiFetch(baseUrl, "/gaming/sessions", {
        method: "POST",
        cookie: staffCookie,
        body: {
          gameType: "SNOOKER",
          resourceId: snooker2.id,
          resourceLabel: snooker2.name,
          packageId: singlesPkg.id,
          tabName: "E2E Singles Extra",
          players: [{ displayName: "S1" }, { displayName: "S2" }],
        },
      });
      assert.equal(singlesStart.status, 201);
      const singlesId = singlesStart.data.session.id;
      createdIds.sessions.push(singlesId);
      createdIds.bills.push(singlesStart.data.session.billId);

      const addMidPlayer = await apiFetch(
        baseUrl,
        `/gaming/sessions/${singlesId}/players`,
        {
          method: "POST",
          cookie: staffCookie,
          body: { displayName: "S3" },
        },
      );
      assert.equal(addMidPlayer.status, 201);
      assert.equal(addMidPlayer.data.session.players.length, 3);

      const endSingles = await apiFetch(
        baseUrl,
        `/gaming/sessions/${singlesId}/end`,
        {
          method: "POST",
          cookie: staffCookie,
          body: {},
        },
      );
      assert.equal(endSingles.status, 200);
      assert.equal(Number(endSingles.data.bill.total), singlesBase + extraRate);
      const extraFeeItem = endSingles.data.bill.items.find((item) =>
        /Extra player fee/i.test(item.description),
      );
      assert.ok(extraFeeItem, "Expected Extra player fee item on bill");
      assert.equal(Number(extraFeeItem.unitPrice), extraRate);
      assert.equal(Number(extraFeeItem.lineTotal), extraRate);
    }

    // Concurrent session on same Snooker table rejected with 409
    const duplicateStart = await apiFetch(baseUrl, "/gaming/sessions", {
      method: "POST",
      cookie: staffCookie,
      body: {
        gameType: "SNOOKER",
        resourceId: snooker1.id,
        resourceLabel: snooker1.name,
        packageId: pkgByCode.get("SNOOKER_30").id,
        players: [{ displayName: "Other" }],
      },
    });
    assert.equal(duplicateStart.status, 409);

    // Start PS session & verify max-1 switch + admin override
    const startPs = await apiFetch(baseUrl, "/gaming/sessions", {
      method: "POST",
      cookie: staffCookie,
      body: {
        gameType: "PLAYSTATION",
        resourceId: ps1.id,
        resourceLabel: ps1.name,
        packageId: pkgByCode.get("PS_DOUBLE_60").id,
        currentGameTitle: "FC 25",
        players: [{ displayName: "Sam" }, { displayName: "Dev" }],
      },
    });
    assert.equal(startPs.status, 201);
    createdIds.sessions.push(startPs.data.session.id);
    createdIds.bills.push(startPs.data.session.billId);

    assert.equal(
      (
        await apiFetch(
          baseUrl,
          `/gaming/sessions/${startPs.data.session.id}/switch-game`,
          {
            method: "POST",
            cookie: staffCookie,
            body: { gameTitle: "Tekken 8" },
          },
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await apiFetch(
          baseUrl,
          `/gaming/sessions/${startPs.data.session.id}/switch-game`,
          {
            method: "POST",
            cookie: staffCookie,
            body: { gameTitle: "GTA V" },
          },
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await apiFetch(
          baseUrl,
          `/gaming/sessions/${startPs.data.session.id}/switch-game`,
          {
            method: "POST",
            cookie: adminCookie,
            body: { gameTitle: "GTA V", adminOverride: true },
          },
        )
      ).status,
      200,
    );
    await apiFetch(
      baseUrl,
      `/gaming/sessions/${startPs.data.session.id}/cancel`,
      {
        method: "POST",
        cookie: staffCookie,
        body: { notes: "E2E cleanup" },
      },
    );

    // End Snooker session (adds ₹300 to Rahul Group Tab)
    const endSnooker = await apiFetch(
      baseUrl,
      `/gaming/sessions/${snookerSessionId}/end`,
      {
        method: "POST",
        cookie: staffCookie,
        body: {
          responsiblePlayerIds: [startSnooker.data.session.players[0].id],
        }, // Rahul
      },
    );
    assert.equal(endSnooker.status, 200);
    assert.equal(Number(endSnooker.data.bill.total), 300);

    // 5. Public QR order (3 active menu items) -> Attach to Tab
    const allProductsRes = await apiFetch(baseUrl, "/catalog/products", {
      cookie: adminCookie,
    });
    const activeProducts = allProductsRes.data.products.filter(
      (p) => p.isActive,
    );
    const qrProducts = activeProducts.filter(
      (p) => p.showOnQr && p.category?.showOnQr !== false,
    );
    const byName = new Map(activeProducts.map((p) => [p.name, p]));
    const chai =
      byName.get("Masala Chai") || byName.get("Regular Tea") || qrProducts[0];
    const coffee =
      byName.get("Cold Coffee") || qrProducts.find((p) => p.id !== chai.id);
    const fries =
      byName.get("Peri Peri Fries") ||
      qrProducts.find((p) => p.id !== chai.id && p.id !== coffee.id);
    const counterAddon =
      byName.get("Classic Milds (Single)") ||
      byName.get("Classic Burger") ||
      activeProducts.find(
        (p) =>
          p.showOnCounter &&
          p.id !== chai.id &&
          p.id !== coffee.id &&
          p.id !== fries.id,
      );
    assert.ok(chai && coffee && fries && counterAddon, "Seeded catalog items missing");

    const beforeBillsRes = await apiFetch(baseUrl, "/bills", {
      cookie: staffCookie,
    });
    const existingBillIds = new Set(beforeBillsRes.data.bills.map((b) => b.id));

    const qrOrderRes = await apiFetch(baseUrl, "/public/orders", {
      method: "POST",
      body: {
        tableCode: "TBL-15",
        items: [
          { productId: chai.id, quantity: 2 },
          { productId: coffee.id, quantity: 1 },
          { productId: fries.id, quantity: 1 },
        ],
      },
    });
    assert.equal(qrOrderRes.status, 201);
    createdIds.orders.push(qrOrderRes.data.order.id);
    if (
      qrOrderRes.data.order.attachedBillId &&
      !existingBillIds.has(qrOrderRes.data.order.attachedBillId)
    ) {
      createdIds.bills.push(qrOrderRes.data.order.attachedBillId);
    }

    // Add Gaming + Food items (chai x2, coffee x1, fries x1, counterAddon x1) to E2E Rahul Group Snooker Tab via bulk add
    const bulkAddRes = await apiFetch(baseUrl, `/bills/${tabId}/items/bulk`, {
      method: "POST",
      cookie: staffCookie,
      body: {
        items: [
          { productId: chai.id, quantity: 2 },
          { productId: coffee.id, quantity: 1 },
          { productId: fries.id, quantity: 1 },
          { productId: counterAddon.id, quantity: 1 },
        ],
      },
    });
    assert.equal(bulkAddRes.status, 201);

    const rahulAmount = 300 + Number(counterAddon.price);
    const amitAmount = Number(chai.price) * 2 + Number(coffee.price);
    const karanAmount = Number(fries.price);
    const expectedTabTotal = rahulAmount + amitAmount + karanAmount;

    // Assign items to Rahul, Amit, and Karan
    const tabRes = await apiFetch(baseUrl, `/bills/${tabId}`, {
      cookie: staffCookie,
    });
    const tab = tabRes.data.bill;
    assert.equal(Number(tab.total), expectedTabTotal);
    const payerByName = new Map(tab.payers.map((p) => [p.name, p.id]));

    for (const item of tab.items) {
      let targetPayerId = payerByName.get("Rahul");
      if (item.description === chai.name || item.description === coffee.name) {
        targetPayerId = payerByName.get("Amit");
      } else if (item.description === fries.name) {
        targetPayerId = payerByName.get("Karan");
      }
      const assignRes = await apiFetch(
        baseUrl,
        `/bills/${tabId}/items/${item.id}/payer`,
        {
          method: "PUT",
          cookie: staffCookie,
          body: { billPayerId: targetPayerId },
        },
      );
      assert.equal(assignRes.status, 200);
    }

    // Closing tab while unpaid must fail
    assert.equal(
      (
        await apiFetch(baseUrl, `/bills/${tabId}/close`, {
          method: "POST",
          cookie: staffCookie,
          body: {},
        })
      ).status,
      400,
    );

    // Pay Rahul (Cash), Amit (UPI), Karan (Credit Card)
    assert.equal(
      (
        await apiFetch(baseUrl, `/bills/${tabId}/payments`, {
          method: "POST",
          cookie: staffCookie,
          body: {
            amount: rahulAmount,
            method: "CASH",
            billPayerId: payerByName.get("Rahul"),
            idempotencyKey: `e2e-rahul-${suffix}`,
          },
        })
      ).status,
      201,
    );
    assert.equal(
      (
        await apiFetch(baseUrl, `/bills/${tabId}/payments`, {
          method: "POST",
          cookie: staffCookie,
          body: {
            amount: amitAmount,
            method: "UPI",
            billPayerId: payerByName.get("Amit"),
            idempotencyKey: `e2e-amit-${suffix}`,
          },
        })
      ).status,
      201,
    );
    assert.equal(
      (
        await apiFetch(baseUrl, `/bills/${tabId}/payments`, {
          method: "POST",
          cookie: staffCookie,
          body: {
            amount: karanAmount,
            method: "CREDIT_CARD",
            billPayerId: payerByName.get("Karan"),
            idempotencyKey: `e2e-karan-${suffix}`,
          },
        })
      ).status,
      201,
    );

    // Now closing tab succeeds
    const closedTab = await apiFetch(baseUrl, `/bills/${tabId}/close`, {
      method: "POST",
      cookie: staffCookie,
      body: {},
    });
    assert.equal(closedTab.status, 200);
    assert.equal(closedTab.data.bill.status, "PAID");
    assert.ok(closedTab.data.bill.closedAt);

    // 6. Reports Excel export
    const excelRes = await apiFetch(
      baseUrl,
      "/reports/overall/export?period=today",
      { cookie: adminCookie },
    );
    assert.equal(excelRes.status, 200);
    assert.equal(
      excelRes.headers.get("content-type"),
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    assert.ok(
      excelRes.headers
        .get("content-disposition")
        ?.includes(".xlsx"),
      "Expected an .xlsx download",
    );

    console.log("ALL E2E INTEGRATION ASSERTIONS PASSED SUCCESSFULLY!");
  } finally {
    // Cleanup temporary E2E records
    if (createdIds.bills.length) {
      await prisma.payment.deleteMany({
        where: { billId: { in: createdIds.bills } },
      });
      await prisma.billItemPayerShare.deleteMany({
        where: { billItem: { billId: { in: createdIds.bills } } },
      });
      await prisma.billItem.deleteMany({
        where: { billId: { in: createdIds.bills } },
      });
    }
    if (createdIds.orders.length) {
      await prisma.orderItem.deleteMany({
        where: { orderId: { in: createdIds.orders } },
      });
      await prisma.order.deleteMany({
        where: { id: { in: createdIds.orders } },
      });
    }
    if (createdIds.sessions.length) {
      const e2eSessions = await prisma.gamingSession.findMany({
        where: { id: { in: createdIds.sessions } },
        select: { resourceId: true },
      });
      const e2eResourceIds = e2eSessions
        .map((s) => s.resourceId)
        .filter(Boolean);
      await prisma.gamingPlayer.deleteMany({
        where: { sessionId: { in: createdIds.sessions } },
      });
      await prisma.gamingSession.deleteMany({
        where: { id: { in: createdIds.sessions } },
      });
      if (e2eResourceIds.length) {
        await prisma.gamingResource.updateMany({
          where: { id: { in: e2eResourceIds }, status: "PLAYING" },
          data: { status: "AVAILABLE" },
        });
      }
    }
    if (createdIds.bills.length) {
      await prisma.billPayer.deleteMany({
        where: { billId: { in: createdIds.bills } },
      });
      await prisma.bill.deleteMany({ where: { id: { in: createdIds.bills } } });
    }
    if (createdIds.users.length) {
      await prisma.auditLog.deleteMany({
        where: { actorId: { in: createdIds.users } },
      });
      await prisma.user.deleteMany({ where: { id: { in: createdIds.users } } });
    }
    await prisma.$disconnect();
    server.close();
  }
}

main().catch((error) => {
  console.error("E2E Integration Failed:", error);
  process.exitCode = 1;
});
