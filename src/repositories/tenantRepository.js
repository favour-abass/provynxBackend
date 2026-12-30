// The only way application code should reach tenant-owned tables.
// Records are never updated or deleted: changes are new rows.

const EDITABLE = [
  "users",
  "roles",
  "role_permissions",
  "stages",
  "categories",
  "suppliers",
  "materials",
  "unit_conversions",
  "customers",
  "reports",
  "report_images",
];
// create and read
const INSERT_ONLY = [
  "products",
  "batches",
  "material_lots",
  "stock_movements",
  "audit_log",
  "workflow_metadata",
  "merkle_anchors",
  "merkle_leaves",
  "anchor_events",
];
// read only here: written by the functions below, which enforce the rules
const GUARDED = [
  "batch_stage_logs",
  "batch_inputs",
  "batch_completions",
  "batch_recalls",
  "qc_checks",
  "material_lot_checks",
  "dispatches",
  "dispatch_lines",
  "edit_log",
];
// current values (originals plus corrections) come from views
const VIEWS = { products: "v_products", batches: "v_batches" };

// what can be corrected, and the kind of value each field takes
export const ENTITIES = {
  product: {
    table: "products",
    key: "productId",
    fields: {
      categoryId: "integer",
      productName: "text",
      size: "text",
      allergyInfo: "text",
      nafdacNumber: "optionalText",
      tags: "json",
      isActive: "flag",
    },
  },
  batch: {
    table: "batches",
    key: "batchId",
    fields: { manufactureDate: "date", expiryDate: "date" },
  },
  batch_completion: {
    table: "batch_completions",
    key: "completionId",
    fields: { actualYield: "quantity", wastageReason: "optionalText" },
  },
  stage_log: {
    table: "batch_stage_logs",
    key: "stageLogId",
    fields: { payloadData: "json" },
  },
  qc_check: {
    table: "qc_checks",
    key: "qcCheckId",
    fields: { results: "json", decision: "decision" },
  },
  batch_input: {
    table: "batch_inputs",
    key: "batchInputId",
    fields: { quantityBase: "quantity" },
  },
  material_lot: {
    table: "material_lots",
    key: "materialLotId",
    fields: {
      lotNumber: "text",
      quantityBase: "quantity",
      unitCost: "cost",
      expiryDate: "date",
    },
  },
  dispatch: {
    table: "dispatches",
    key: "dispatchId",
    fields: { customerId: "integer" },
  },
  dispatch_line: {
    table: "dispatch_lines",
    key: "dispatchLineId",
    fields: { quantityBase: "quantity" },
  },
  stock_movement: {
    table: "stock_movements",
    key: "movementId",
    fields: { quantityBase: "signedQuantity" },
  },
};

const sortKeys = (v) => {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object" && !(v instanceof Date)) {
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, sortKeys(v[k])]),
    );
  }
  return v;
};
const pad = (n) => String(n).padStart(2, "0");
const need = (ok, message) => {
  if (!ok) throw new Error(message);
};

// turns a value into the text stored in edit_log, refusing bad input
export function asText(kind, value) {
  if (value === null || value === undefined || value === "") {
    need(["optionalText", "date"].includes(kind), "A value is required");
    return null;
  }
  if (kind === "json")
    return JSON.stringify(
      sortKeys(typeof value === "string" ? JSON.parse(value) : value),
    );
  if (kind === "date") {
    const text =
      value instanceof Date
        ? `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(
            value.getDate(),
          )}`
        : String(value);
    need(
      /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text)),
      "Use a date as YYYY-MM-DD",
    );
    return text;
  }
  if (kind === "flag") {
    need([true, false, 0, 1, "0", "1"].includes(value), "Use true or false");
    return Number(value) ? "1" : "0";
  }
  if (kind === "integer") {
    need(
      Number.isInteger(Number(value)) && Number(value) > 0,
      "Use a positive whole number",
    );
    return String(Number(value));
  }
  if (["quantity", "signedQuantity", "cost"].includes(kind)) {
    const n = Number(value);
    need(Number.isFinite(n), "Use a number");
    need(
      kind === "signedQuantity" ? n !== 0 : kind === "cost" ? n >= 0 : n > 0,
      "Number is out of range",
    );
    return n.toFixed(kind === "cost" ? 4 : 3);
  }
  if (kind === "decision")
    need(["released", "rejected"].includes(value), "Unknown decision");
  return String(value);
}

export function forTenant(db, tenantId) {
  need(
    Number.isInteger(tenantId) && tenantId > 0,
    "A valid tenantId is required",
  );

  // every read starts here, so the company filter cannot be forgotten
  const scoped = (table, conn = db) =>
    conn(table).where(`${table}.tenantId`, tenantId);
  const insert = (conn, table, data) => {
    const row = { ...data, tenantId }; // the caller cannot override tenantId
    for (const column of ["tags", "payloadData", "results"]) {
      if (row[column] && typeof row[column] === "object")
        row[column] = JSON.stringify(row[column]);
    }
    return conn(table).insert(row);
  };

  function table(name) {
    need(
      [...EDITABLE, ...INSERT_ONLY, ...GUARDED].includes(name),
      `Not a tenant table: ${name}`,
    );
    const source = VIEWS[name] ?? name;
    const repo = {
      find: (filters = {}) => scoped(source).where({ ...filters }),
      findOne: (filters) =>
        scoped(source)
          .where({ ...filters })
          .first(),
    };
    if (!GUARDED.includes(name)) repo.create = (data) => insert(db, name, data);
    if (EDITABLE.includes(name)) {
      repo.update = (filters, changes) => {
        need(
          filters && Object.keys(filters).length > 0,
          "update needs a filter",
        );
        const { tenantId: _ignored, ...safe } = changes;
        return scoped(name)
          .where({ ...filters })
          .update(safe);
      };
    }
    return repo;
  }

  // one writer per company at a time; released only after the commit
  async function locked(task) {
    const connection = await db.client.acquireConnection();
    const name = `provynx:${tenantId}`;
    try {
      const [[{ ok }]] = await db
        .raw("SELECT GET_LOCK(?, 10) AS ok", [name])
        .connection(connection);
      need(Number(ok) === 1, "The system is busy, please try again");
      try {
        return await db.transaction(task, { connection });
      } finally {
        await db.raw("SELECT RELEASE_LOCK(?)", [name]).connection(connection);
      }
    } finally {
      await db.client.releaseConnection(connection);
    }
  }

  // ---- reading originals and corrections ----
  const original = (entityType, entityId, conn = db) => {
    const entity = ENTITIES[entityType];
    need(entity, `Unknown record type: ${entityType}`);
    return scoped(entity.table, conn).where(entity.key, entityId).first();
  };
  const history = (entityType, entityId, conn = db) =>
    scoped("edit_log", conn).where({ entityType, entityId }).orderBy("editId");
  async function current(entityType, entityId, conn = db) {
    const row = await original(entityType, entityId, conn);
    if (!row) return undefined;
    for (const edit of await history(entityType, entityId, conn))
      row[edit.field] = edit.newValue;
    return row;
  }

  async function batchState(trx, batchId) {
    const batch = await scoped("v_batches", trx).where({ batchId }).first();
    need(batch, "Batch not found");
    return batch;
  }

  // a completed batch takes only entries that happened before completion (late sync)
  async function openBatch(trx, batchId, occurredAt) {
    const batch = await batchState(trx, batchId);
    need(
      !batch.completedAt || new Date(occurredAt) <= new Date(batch.completedAt),
      "This batch is done, so its production data is locked",
    );
    return batch;
  }

  const addStageLog = (data) =>
    locked(async (trx) => {
      await openBatch(trx, data.batchId, data.occurredAt);
      const [stageLogId] = await insert(trx, "batch_stage_logs", data);
      return stageLogId;
    });

  const addBatchInput = (data) =>
    locked(async (trx) => {
      await openBatch(trx, data.batchId, data.occurredAt);
      const [batchInputId] = await insert(trx, "batch_inputs", data);
      return batchInputId;
    });

  const completeBatch = (data) =>
    locked(async (trx) => {
      const batch = await batchState(trx, data.batchId);
      need(!batch.completedAt, "This batch is already done");
      need(
        Number(data.actualYield) >= Number(batch.expectedYield) ||
          data.wastageReason?.trim(),
        "Give a wastage reason when the yield is short",
      );
      const [completionId] = await insert(trx, "batch_completions", data);
      return completionId;
    });

  const recordQcDecision = (data) =>
    locked(async (trx) => {
      const batch = await batchState(trx, data.batchId);
      need(
        batch.status === "quarantined",
        `Batch is already ${batch.status}; correct the decision instead`,
      );
      const [qcCheckId] = await insert(trx, "qc_checks", data);
      return qcCheckId;
    });

  const recallBatch = (data) =>
    locked(async (trx) => {
      const batch = await batchState(trx, data.batchId);
      need(batch.status !== "recalled", "Batch is already recalled");
      need(data.reason?.trim(), "A reason is required");
      const [recallId] = await insert(trx, "batch_recalls", data);
      return recallId;
    });

  const recordLotCheck = (data) =>
    locked(async (trx) => {
      const [lotCheckId] = await insert(trx, "material_lot_checks", data);
      return lotCheckId;
    });

  // a dispatch and its lines are saved together, and only released batches leave
  const createDispatch = ({ lines, ...dispatch }) =>
    locked(async (trx) => {
      need(
        Array.isArray(lines) && lines.length > 0,
        "A dispatch needs at least one line",
      );
      const [dispatchId] = await insert(trx, "dispatches", dispatch);
      for (const line of lines) {
        const batch = await batchState(trx, line.batchId);
        need(
          batch.status === "released",
          `Batch ${batch.batchNumber} is ${batch.status}`,
        );
        await insert(trx, "dispatch_lines", { ...line, dispatchId });
      }
      return dispatchId;
    });

  // a correction: the original stays, and this records what it should have been
  const correct = ({
    entityType,
    entityId,
    field,
    newValue,
    reason,
    editorId,
  }) =>
    locked(async (trx) => {
      const kind = ENTITIES[entityType]?.fields[field];
      need(kind, `${field} cannot be corrected`);
      need(reason?.trim(), "A reason is required");
      const first = await original(entityType, entityId, trx);
      need(first, "Record not found");
      const now = await current(entityType, entityId, trx);
      const value = asText(kind, newValue);
      need(
        value !== asText(kind, now[field]),
        "That is already the current value",
      );

      if (field === "categoryId" || field === "customerId") {
        const parent = field === "categoryId" ? "categories" : "customers";
        need(
          await scoped(parent, trx)
            .where({ [field]: Number(value) })
            .first(),
          "Not found",
        );
      }
      if (entityType === "batch") {
        const next = { ...now, [field]: value };
        need(
          asText("date", next.expiryDate) >
            asText("date", next.manufactureDate),
          "Expiry must be after manufacture",
        );
      }
      const [editId] = await insert(trx, "edit_log", {
        entityType,
        entityId,
        field,
        ogValue: asText(kind, first[field]),
        newValue: value,
        reason,
        editorId,
      });
      return editId;
    });

  return {
    tenantId,
    table,
    original,
    history,
    current,
    correct,
    addStageLog,
    addBatchInput,
    completeBatch,
    recordQcDecision,
    recallBatch,
    recordLotCheck,
    createDispatch,
  };
}
