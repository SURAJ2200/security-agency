import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAdmin, requireAuth, requirePermission } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";

export const inventoryAdminRoutes = new Hono();
export const complianceAdminRoutes = new Hono();

inventoryAdminRoutes.use("*", requireAuth, requireAdmin);
complianceAdminRoutes.use("*", requireAuth, requireAdmin);

// --- Inventory ---
inventoryAdminRoutes.get("/items", requirePermission("inventory", "view"), async (c) => {
  return c.json({ items: await db.prepare(`SELECT * FROM inventory_items WHERE organization_id = ? ORDER BY name`).all(c.get("user").organization_id) });
});

inventoryAdminRoutes.post("/items", requirePermission("inventory", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    sku: string;
    name: string;
    category: string;
    quantity?: number;
    reorderLevel?: number;
  };
  if (!body.sku || !body.name || !body.category) {
    return c.json({ error: "sku, name, and category are required" }, 400);
  }
  const itemId = id("inv_");
  const qty = body.quantity ?? 0;
  await db.transaction(async () => {
    await db.prepare(
      `INSERT INTO inventory_items (id, organization_id, sku, name, category, quantity, reorder_level)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(itemId, user.organization_id, body.sku.toUpperCase(), body.name, body.category, qty, body.reorderLevel ?? 10);
    if (qty > 0) {
      await db.prepare(
        `INSERT INTO stock_movements (id, inventory_item_id, movement_type, quantity_delta, notes, actor_user_id)
         VALUES (?, ?, 'receipt', ?, 'Initial stock', ?)`,
      ).run(id("stm_"), itemId, qty, user.id);
    }
  })();
  return c.json({ id: itemId }, 201);
});

inventoryAdminRoutes.get("/movements", requirePermission("inventory", "view"), async (c) => {
  const movements = await db
    .prepare(
      `SELECT sm.*, i.name as item_name, i.sku, e.full_name as employee_name
       FROM stock_movements sm
       JOIN inventory_items i ON i.id = sm.inventory_item_id
       LEFT JOIN employees e ON e.id = sm.employee_id
       ORDER BY sm.created_at DESC LIMIT 100`,
    )
    .all();
  return c.json({ movements });
});

inventoryAdminRoutes.post("/receipt", requirePermission("inventory", "edit"), async (c) => {
  const user = c.get("user");
  const { itemId, quantity, notes } = (await c.req.json().catch(() => ({}))) as {
    itemId: string;
    quantity: number;
    notes?: string;
  };
  if (!itemId || !quantity || quantity <= 0) return c.json({ error: "itemId and positive quantity required" }, 400);
  await db.transaction(async () => {
    await db.prepare(`UPDATE inventory_items SET quantity = quantity + ? WHERE id = ?`).run(quantity, itemId);
    await db.prepare(
      `INSERT INTO stock_movements (id, inventory_item_id, movement_type, quantity_delta, notes, actor_user_id)
       VALUES (?, ?, 'receipt', ?, ?, ?)`,
    ).run(id("stm_"), itemId, quantity, notes ?? "Stock receipt", user.id);
  })();
  return c.json({ ok: true });
});

inventoryAdminRoutes.get("/issuances", requirePermission("inventory", "view"), async (c) => {
  const rows = await db
    .prepare(
      `SELECT ea.*, e.full_name, e.employee_code, i.name as item_name, i.sku
       FROM equipment_assignments ea
       JOIN employees e ON e.id = ea.employee_id
       JOIN inventory_items i ON i.id = ea.inventory_item_id
       ORDER BY ea.assigned_at DESC`,
    )
    .all();
  return c.json({ issuances: rows });
});

inventoryAdminRoutes.post("/issuances", requirePermission("inventory", "assign"), async (c) => {
  const user = c.get("user");
  const { inventoryItemId, employeeId, quantity = 1 } = (await c.req.json().catch(() => ({}))) as {
    inventoryItemId: string;
    employeeId: string;
    quantity?: number;
  };
  if (!inventoryItemId || !employeeId || quantity <= 0) {
    return c.json({ error: "inventoryItemId, employeeId, and positive quantity required" }, 400);
  }
  const item = await db.prepare(`SELECT quantity FROM inventory_items WHERE id = ?`).get(inventoryItemId) as
    | { quantity: number }
    | undefined;
  if (!item) return c.json({ error: "Item not found" }, 404);
  if (item.quantity < quantity) {
    return c.json({ error: `Insufficient stock (${item.quantity} available)` }, 409);
  }

  const eqId = id("eq_");
  await db.transaction(async () => {
    await db.prepare(`UPDATE inventory_items SET quantity = quantity - ? WHERE id = ?`).run(quantity, inventoryItemId);
    await db.prepare(
      `INSERT INTO equipment_assignments (id, inventory_item_id, employee_id, assigned_at, status)
       VALUES (?, ?, ?, ?, 'issued')`,
    ).run(eqId, inventoryItemId, employeeId, nowIso());
    await db.prepare(
      `INSERT INTO stock_movements (id, inventory_item_id, movement_type, quantity_delta, employee_id, notes, actor_user_id)
       VALUES (?, ?, 'issuance', ?, ?, 'Issued to employee', ?)`,
    ).run(id("stm_"), inventoryItemId, -quantity, employeeId, user.id);
  })();
  await auditExtended({
    actorUserId: user.id,
    action: "equipment_issued",
    entityType: "equipment_assignment",
    entityId: eqId,
    organizationId: user.organization_id,
  });
  return c.json({ id: eqId }, 201);
});

inventoryAdminRoutes.post("/issuances/:id/return", requirePermission("inventory", "edit"), async (c) => {
  const user = c.get("user");
  const eqId = c.req.param("id");
  const eq = await db.prepare(`SELECT * FROM equipment_assignments WHERE id = ?`).get(eqId) as
    | { id: string; inventory_item_id: string; employee_id: string; status: string }
    | undefined;
  if (!eq) return c.json({ error: "Issuance not found" }, 404);
  if (eq.status === "returned") return c.json({ error: "Already returned" }, 409);

  await db.transaction(async () => {
    await db.prepare(`UPDATE equipment_assignments SET status = 'returned', returned_at = ? WHERE id = ?`).run(nowIso(), eqId);
    await db.prepare(`UPDATE inventory_items SET quantity = quantity + 1 WHERE id = ?`).run(eq.inventory_item_id);
    await db.prepare(
      `INSERT INTO stock_movements (id, inventory_item_id, movement_type, quantity_delta, employee_id, notes, actor_user_id)
       VALUES (?, ?, 'return', 1, ?, 'Returned by employee', ?)`,
    ).run(id("stm_"), eq.inventory_item_id, eq.employee_id, user.id);
  })();
  return c.json({ ok: true });
});

inventoryAdminRoutes.get("/alerts", requirePermission("inventory", "view"), async (c) => {
  const lowStock = await db
    .prepare(`SELECT * FROM inventory_items WHERE organization_id = ? AND quantity <= reorder_level ORDER BY quantity ASC`)
    .all(c.get("user").organization_id);
  return c.json({ lowStock });
});

// --- Compliance ---
complianceAdminRoutes.get("/records", requirePermission("compliance", "view"), async (c) => {
  const category = c.req.query("category");
  let sql = `SELECT * FROM compliance_records WHERE organization_id = ?`;
  const params: unknown[] = [c.get("user").organization_id];
  if (category) {
    sql += ` AND category = ?`;
    params.push(category);
  }
  sql += ` ORDER BY expires_at ASC`;
  return c.json({
    records: await db.prepare(sql).all(...params),
    notice: "Compliance tracking assists operational readiness; it does not guarantee legal compliance.",
  });
});

complianceAdminRoutes.post("/records", requirePermission("compliance", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    title: string;
    category: string;
    stateCode?: string;
    expiresAt?: string;
    notes?: string;
  };
  if (!body.title || !body.category) return c.json({ error: "title and category required" }, 400);
  const recId = id("cmp_");
  await db.prepare(
    `INSERT INTO compliance_records (id, organization_id, title, category, state_code, expires_at, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(recId, user.organization_id, body.title, body.category, body.stateCode ?? null, body.expiresAt ?? null, body.notes ?? null);
  return c.json({ id: recId }, 201);
});

complianceAdminRoutes.get("/employees", requirePermission("compliance", "view"), async (c) => {
  const rows = await db
    .prepare(
      `SELECT id, employee_code, full_name, designation, verification_status, training_status, status
       FROM employees WHERE status = 'active' AND organization_id = ? ORDER BY full_name`,
    )
    .all(c.get("user").organization_id);
  return c.json({ employees: rows });
});

complianceAdminRoutes.get("/insurance", requirePermission("compliance", "view"), async (c) => {
  return c.json({ policies: await db.prepare(`SELECT * FROM insurance_policies WHERE organization_id = ? ORDER BY expiry_date ASC`).all(c.get("user").organization_id) });
});

complianceAdminRoutes.post("/insurance", requirePermission("compliance", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    policyNumber: string;
    provider: string;
    policyType: string;
    coveredScope?: string;
    startDate: string;
    expiryDate: string;
  };
  if (!body.policyNumber || !body.provider || !body.policyType || !body.startDate || !body.expiryDate) {
    return c.json({ error: "All fields required" }, 400);
  }
  const pId = id("ins_");
  await db.prepare(
    `INSERT INTO insurance_policies (id, organization_id, policy_number, provider, policy_type, covered_scope, start_date, expiry_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(pId, user.organization_id, body.policyNumber, body.provider, body.policyType, body.coveredScope ?? null, body.startDate, body.expiryDate);
  return c.json({ id: pId }, 201);
});

complianceAdminRoutes.get("/expiring", requirePermission("compliance", "view"), async (c) => {
  const user = c.get("user");

  const expiring = await db.prepare(`
    SELECT id, title, category, expires_at
    FROM compliance_records
    WHERE organization_id = ?
      AND expires_at IS NOT NULL
      AND expires_at <= date('now', '+90 days')

    UNION ALL

    SELECT id, policy_number AS title,
      policy_type AS category, expiry_date AS expires_at
    FROM insurance_policies
    WHERE organization_id = ?
      AND expiry_date <= date('now', '+90 days')

    UNION ALL

    SELECT d.id, d.doc_type AS title,
      e.full_name AS category, d.expires_at
    FROM employee_documents d
    JOIN employees e ON e.id = d.employee_id
    WHERE e.organization_id = ?
      AND d.expires_at IS NOT NULL
      AND d.expires_at <= date('now', '+90 days')
  `).all(
    user.organization_id,
    user.organization_id,
    user.organization_id
  );

  return c.json({ expiring });
});
