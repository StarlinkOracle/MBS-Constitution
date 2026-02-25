/**
 * MBS Constitution — Schema Validation Tests (v1.1.0)
 *
 * Validates that all JSON schemas are well-formed and enforce constraints.
 */

import Ajv from "ajv";
import addFormats from "ajv-formats";
import * as fs from "fs";
import * as path from "path";

const ajv = new Ajv({ strict: false, allErrors: true });
addFormats(ajv);

let passed = 0;
let failed = 0;

function assert(testName: string, condition: boolean, detail?: string) {
  if (condition) {
    passed++;
    console.log(`  ✓ ${testName}`);
  } else {
    failed++;
    console.log(`  ✗ ${testName}${detail ? ` — ${detail}` : ""}`);
  }
}

const schemasDir = path.join(__dirname, "..", "schemas");

console.log("\n═══════════════════════════════════════════════");
console.log("  MBS Constitution — Schema Validation Tests");
console.log("═══════════════════════════════════════════════\n");

// ── Load and compile all schemas ─────────────────────────────────────────────

console.log("▸ Schema Loading");

const schemaFiles = fs.readdirSync(schemasDir).filter((f) => f.endsWith(".json"));

const schemas: Record<string, ReturnType<typeof ajv.compile>> = {};

for (const file of schemaFiles) {
  const schemaPath = path.join(schemasDir, file);
  const schemaRaw = JSON.parse(fs.readFileSync(schemaPath, "utf-8"));
  try {
    schemas[file] = ajv.compile(schemaRaw);
    assert(`${file} compiles successfully`, true);
  } catch (e: any) {
    assert(`${file} compiles successfully`, false, e.message);
  }
}

// Verify new schemas exist
assert("geo_weights.json present", "geo_weights.json" in schemas);
assert("manifest_envelope.json present", "manifest_envelope.json" in schemas);

// ── Validate known-good documents ────────────────────────────────────────────

console.log("\n▸ Valid Documents");

{
  const valid = schemas["checks.json"]?.({
    schemaVersion: "1.2.0",
    decision: "ALLOW",
    reasonCodes: ["ACTION_ALLOWED"],
    evaluatedPolicyVersion: "1.2.0",
    timestamp: "2026-02-25T00:00:00Z",
    action: "metrics.read",
  });
  assert("Valid check result passes checks.json", valid === true);
}

{
  const valid = schemas["approval.json"]?.({
    schemaVersion: "1.2.0",
    approvalId: "appr-001",
    targetId: "pack-001",
    targetType: "pack",
    decision: "approved",
    approver: "human-operator",
    timestamp: "2026-02-25T00:00:00Z",
  });
  assert("Valid approval passes approval.json", valid === true);
}

{
  const valid = schemas["approval.json"]?.({
    schemaVersion: "1.2.0",
    approvalId: "appr-override-001",
    targetId: "80113",
    targetType: "core_zip_weight_override",
    decision: "approved",
    approver: "admin",
    timestamp: "2026-02-25T00:00:00Z",
    overrideDetails: { zip: "80113", overrideWeight: 0.5 },
  });
  assert("Core ZIP weight override approval passes", valid === true);
}

{
  const valid = schemas["approval.json"]?.({
    schemaVersion: "1.2.0",
    approvalId: "appr-override-002",
    targetId: "budget-wk12",
    targetType: "budget_override",
    decision: "approved",
    approver: "admin",
    timestamp: "2026-02-25T00:00:00Z",
    overrideDetails: { proposedBudget: 750 },
  });
  assert("Budget override approval passes", valid === true);
}

{
  const valid = schemas["approval.json"]?.({
    schemaVersion: "1.2.0",
    approvalId: "appr-override-003",
    targetId: "lead-cap-wk12",
    targetType: "lead_cap_override",
    decision: "approved",
    approver: "admin",
    timestamp: "2026-02-25T00:00:00Z",
    overrideDetails: { newLeadCap: 30 },
  });
  assert("Lead cap override approval passes", valid === true);
}

{
  const valid = schemas["proposal.json"]?.({
    schemaVersion: "1.2.0",
    constitutionVersion: "1.2.0",
    proposalId: "prop-001",
    domain: "config.learned",
    description: "Adjust learned threshold",
    diff: { before: { threshold: 0.5 }, after: { threshold: 0.6 } },
    rationale: "Performance data suggests higher threshold",
    createdAt: "2026-02-25T00:00:00Z",
    status: "proposed",
    deterministicHash: "sha256:abc123",
  });
  assert("Valid proposal passes proposal.json", valid === true);
}

{
  const valid = schemas["flow_state.json"]?.({
    schemaVersion: "1.2.0",
    timestamp: "2026-02-25T00:00:00Z",
    currentLoad: 5,
    maxCapacity: 10,
    waitlistActive: false,
    waitlistSize: 0,
  });
  assert("Valid flow state passes flow_state.json", valid === true);
}

{
  const valid = schemas["alerts.json"]?.({
    schemaVersion: "1.2.0",
    alertId: "alert-001",
    severity: "critical",
    category: "gatekeeper_block",
    message: "Action blocked by gatekeeper",
    timestamp: "2026-02-25T00:00:00Z",
  });
  assert("Valid alert passes alerts.json", valid === true);
}

// ── Metrics Snapshot (v1.1.0 extended fields) ────────────────────────────────

console.log("\n▸ Metrics Snapshot (v1.1.0 Required Fields)");

{
  const valid = schemas["metrics.snapshot.json"]?.({
    schemaVersion: "1.2.0",
    constitutionVersion: "1.2.0",
    constitutionHash: "sha256:abc",
    snapshotId: "snap-001",
    timestamp: "2026-02-25T00:00:00Z",
    period: { start: "2026-02-17T00:00:00Z", end: "2026-02-24T00:00:00Z" },
    month: 7,
    weekBudget: 500,
    priorWeekBudget: 500,
    installRevenueRatio: 0.60,
    weeklyLeadProjection: 15,
    weeklyLeadCap: 20,
    currentZipWeights: { "80113": 1.0, "80111": 0.9 },
    newlyActivatedZips: ["80001"],
    metrics: { leadsTotal: 15, spend: 500, revenue: 3000 },
  });
  assert("Full valid metrics snapshot passes", valid === true);
}

{
  const valid = schemas["metrics.snapshot.json"]?.({
    schemaVersion: "1.2.0",
    snapshotId: "snap-002",
    timestamp: "2026-02-25T00:00:00Z",
    period: { start: "2026-02-17T00:00:00Z", end: "2026-02-24T00:00:00Z" },
    metrics: { leadsTotal: 10, spend: 400, revenue: 2000 },
    // missing: constitutionVersion, constitutionHash, weekBudget, etc.
  });
  assert("Snapshot missing required v1.1.0 fields fails", valid === false);
}

{
  const valid = schemas["metrics.snapshot.json"]?.({
    schemaVersion: "1.2.0",
    constitutionVersion: "1.2.0",
    constitutionHash: "sha256:abc",
    snapshotId: "snap-003",
    timestamp: "2026-02-25T00:00:00Z",
    period: { start: "2026-02-17T00:00:00Z", end: "2026-02-24T00:00:00Z" },
    month: 7,
    weekBudget: 500,
    priorWeekBudget: 500,
    installRevenueRatio: 0.60,
    weeklyLeadProjection: 15,
    weeklyLeadCap: 20,
    currentZipWeights: { "80113": 2.5 }, // EXCEEDS 2.0 max
    newlyActivatedZips: [],
    metrics: { leadsTotal: 15, spend: 500, revenue: 3000 },
  });
  assert("ZIP weight > 2.0 rejected by schema", valid === false);
}

{
  const valid = schemas["metrics.snapshot.json"]?.({
    schemaVersion: "1.2.0",
    constitutionVersion: "1.2.0",
    constitutionHash: "sha256:abc",
    snapshotId: "snap-004",
    timestamp: "2026-02-25T00:00:00Z",
    period: { start: "2026-02-17T00:00:00Z", end: "2026-02-24T00:00:00Z" },
    month: 7,
    weekBudget: 500,
    priorWeekBudget: 500,
    installRevenueRatio: 0.60,
    weeklyLeadProjection: 15,
    weeklyLeadCap: 20,
    currentZipWeights: { "80113": -0.5 }, // BELOW 0.0 min
    newlyActivatedZips: [],
    metrics: { leadsTotal: 15, spend: 500, revenue: 3000 },
  });
  assert("ZIP weight < 0.0 rejected by schema", valid === false);
}

{
  // month out of range
  const valid = schemas["metrics.snapshot.json"]?.({
    schemaVersion: "1.2.0",
    constitutionVersion: "1.2.0",
    constitutionHash: "sha256:abc",
    snapshotId: "snap-005",
    timestamp: "2026-02-25T00:00:00Z",
    period: { start: "2026-02-17T00:00:00Z", end: "2026-02-24T00:00:00Z" },
    month: 13,
    weekBudget: 500,
    priorWeekBudget: 500,
    installRevenueRatio: 0.60,
    weeklyLeadProjection: 15,
    weeklyLeadCap: 20,
    currentZipWeights: {},
    newlyActivatedZips: [],
    metrics: { leadsTotal: 15, spend: 500, revenue: 3000 },
  });
  assert("month=13 rejected by schema (max 12)", valid === false);
}

{
  // month = 0
  const valid = schemas["metrics.snapshot.json"]?.({
    schemaVersion: "1.2.0",
    constitutionVersion: "1.2.0",
    constitutionHash: "sha256:abc",
    snapshotId: "snap-006",
    timestamp: "2026-02-25T00:00:00Z",
    period: { start: "2026-02-17T00:00:00Z", end: "2026-02-24T00:00:00Z" },
    month: 0,
    weekBudget: 500,
    priorWeekBudget: 500,
    installRevenueRatio: 0.60,
    weeklyLeadProjection: 15,
    weeklyLeadCap: 20,
    currentZipWeights: {},
    newlyActivatedZips: [],
    metrics: { leadsTotal: 15, spend: 500, revenue: 3000 },
  });
  assert("month=0 rejected by schema (min 1)", valid === false);
}

// ── Geo Weights Schema ───────────────────────────────────────────────────────

console.log("\n▸ Geo Weights Schema");

{
  const valid = schemas["geo_weights.json"]?.({
    schemaVersion: "1.2.0",
    constitutionVersion: "1.2.0",
    constitutionHash: "sha256:abc",
    timestamp: "2026-02-25T00:00:00Z",
    weights: { "80113": 1.0, "80111": 0.8, "80602": 1.5 },
  });
  assert("Valid geo weights passes", valid === true);
}

{
  const valid = schemas["geo_weights.json"]?.({
    schemaVersion: "1.2.0",
    constitutionVersion: "1.2.0",
    constitutionHash: "sha256:abc",
    timestamp: "2026-02-25T00:00:00Z",
    weights: { "80113": 2.5 }, // exceeds 2.0
  });
  assert("Geo weight > 2.0 rejected", valid === false);
}

{
  const valid = schemas["geo_weights.json"]?.({
    schemaVersion: "1.2.0",
    constitutionVersion: "1.2.0",
    constitutionHash: "sha256:abc",
    timestamp: "2026-02-25T00:00:00Z",
    weights: { "80113": -0.1 }, // below 0.0
  });
  assert("Geo weight < 0.0 rejected", valid === false);
}

{
  const valid = schemas["geo_weights.json"]?.({
    schemaVersion: "1.2.0",
    constitutionVersion: "1.2.0",
    constitutionHash: "sha256:abc",
    timestamp: "2026-02-25T00:00:00Z",
    weights: { "80113": 0.0 }, // exactly 0.0 is valid
  });
  assert("Geo weight = 0.0 passes (schema allows, invariant catches core ZIPs)", valid === true);
}

{
  const valid = schemas["geo_weights.json"]?.({
    schemaVersion: "1.2.0",
    constitutionVersion: "1.2.0",
    constitutionHash: "sha256:abc",
    timestamp: "2026-02-25T00:00:00Z",
    weights: { "80113": 2.0 }, // exactly 2.0 boundary
  });
  assert("Geo weight = 2.0 passes (boundary)", valid === true);
}

// ── Manifest Envelope Schema ─────────────────────────────────────────────────

console.log("\n▸ Manifest Envelope Schema");

{
  const valid = schemas["manifest_envelope.json"]?.({
    schemaVersion: "1.2.0",
    constitutionVersion: "1.2.0",
    constitutionHash: "sha256:abc",
  });
  assert("Valid envelope passes", valid === true);
}

{
  const valid = schemas["manifest_envelope.json"]?.({
    schemaVersion: "1.2.0",
    constitutionVersion: "1.2.0",
    // missing constitutionHash
  });
  assert("Envelope missing constitutionHash fails", valid === false);
}

{
  const valid = schemas["manifest_envelope.json"]?.({
    schemaVersion: "1.2.0",
    // missing constitutionVersion
    constitutionHash: "sha256:abc",
  });
  assert("Envelope missing constitutionVersion fails", valid === false);
}

// ── Validate known-bad documents ─────────────────────────────────────────────

console.log("\n▸ Invalid Documents (should fail)");

{
  const valid = schemas["checks.json"]?.({
    decision: "MAYBE",
    reasonCodes: [],
  });
  assert("Invalid decision value rejected by checks.json", valid === false);
}

{
  const valid = schemas["proposal.json"]?.({
    schemaVersion: "1.2.0",
    constitutionVersion: "1.2.0",
    proposalId: "prop-002",
    domain: "runtime.code",
    description: "Hack the runtime",
    diff: { before: {}, after: {} },
    rationale: "Because",
    createdAt: "2026-02-25T00:00:00Z",
    status: "proposed",
    deterministicHash: "sha256:def456",
  });
  assert("Forbidden domain rejected by proposal.json", valid === false);
}

{
  const valid = schemas["approval.json"]?.({
    schemaVersion: "1.2.0",
    approvalId: "appr-002",
    targetId: "pack-002",
    targetType: "pack",
    decision: "maybe",
    approver: "human",
    timestamp: "2026-02-25T00:00:00Z",
  });
  assert("Invalid decision rejected by approval.json", valid === false);
}

{
  const valid = schemas["flow_state.json"]?.({
    schemaVersion: "1.2.0",
    timestamp: "2026-02-25T00:00:00Z",
    currentLoad: -1,
    maxCapacity: 10,
    waitlistActive: false,
    waitlistSize: 0,
  });
  assert("Negative currentLoad rejected by flow_state.json", valid === false);
}

// ── additionalProperties: false enforcement ──────────────────────────────────

console.log("\n▸ additionalProperties Enforcement");

{
  const valid = schemas["checks.json"]?.({
    schemaVersion: "1.2.0",
    decision: "ALLOW",
    reasonCodes: [],
    evaluatedPolicyVersion: "1.2.0",
    timestamp: "2026-02-25T00:00:00Z",
    action: "test",
    extraField: "should fail",
  });
  assert("Extra field rejected by checks.json", valid === false);
}

{
  const valid = schemas["approval.json"]?.({
    schemaVersion: "1.2.0",
    approvalId: "appr-003",
    targetId: "pack-003",
    targetType: "pack",
    decision: "approved",
    approver: "human",
    timestamp: "2026-02-25T00:00:00Z",
    hackerField: "nope",
  });
  assert("Extra field rejected by approval.json", valid === false);
}

// ── schemaVersion required ───────────────────────────────────────────────────

console.log("\n▸ schemaVersion Required");

for (const [name, validate] of Object.entries(schemas)) {
  if (!validate) continue;
  const valid = validate({});
  assert(`Empty object rejected by ${name}`, valid === false);
}

// ─── Summary ─────────────────────────────────────────────────────────────────

console.log("\n═══════════════════════════════════════════════");
console.log(`  Results: ${passed} passed, ${failed} failed`);
console.log("═══════════════════════════════════════════════\n");

process.exit(failed > 0 ? 1 : 0);
