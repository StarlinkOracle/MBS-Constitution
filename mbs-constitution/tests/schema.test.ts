/**
 * MBS Constitution — Schema Validation Tests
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

// ── Validate known-good documents ────────────────────────────────────────────

console.log("\n▸ Valid Documents");

{
  const valid = schemas["checks.json"]?.({
    schemaVersion: "1.0.0",
    decision: "ALLOW",
    reasonCodes: ["ACTION_ALLOWED"],
    evaluatedPolicyVersion: "1.0.0",
    timestamp: "2026-02-24T00:00:00Z",
    action: "metrics.read",
  });
  assert("Valid check result passes checks.json", valid === true);
}

{
  const valid = schemas["approval.json"]?.({
    schemaVersion: "1.0.0",
    approvalId: "appr-001",
    targetId: "pack-001",
    targetType: "pack",
    decision: "approved",
    approver: "human-operator",
    timestamp: "2026-02-24T00:00:00Z",
  });
  assert("Valid approval passes approval.json", valid === true);
}

{
  const valid = schemas["proposal.json"]?.({
    schemaVersion: "1.0.0",
    constitutionVersion: "1.0.0",
    proposalId: "prop-001",
    domain: "config.learned",
    description: "Adjust learned threshold",
    diff: { before: { threshold: 0.5 }, after: { threshold: 0.6 } },
    rationale: "Performance data suggests higher threshold",
    createdAt: "2026-02-24T00:00:00Z",
    status: "proposed",
    deterministicHash: "sha256:abc123",
  });
  assert("Valid proposal passes proposal.json", valid === true);
}

{
  const valid = schemas["flow_state.json"]?.({
    schemaVersion: "1.0.0",
    timestamp: "2026-02-24T00:00:00Z",
    currentLoad: 5,
    maxCapacity: 10,
    waitlistActive: false,
    waitlistSize: 0,
  });
  assert("Valid flow state passes flow_state.json", valid === true);
}

{
  const valid = schemas["alerts.json"]?.({
    schemaVersion: "1.0.0",
    alertId: "alert-001",
    severity: "critical",
    category: "gatekeeper_block",
    message: "Action blocked by gatekeeper",
    timestamp: "2026-02-24T00:00:00Z",
  });
  assert("Valid alert passes alerts.json", valid === true);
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
    schemaVersion: "1.0.0",
    constitutionVersion: "1.0.0",
    proposalId: "prop-002",
    domain: "runtime.code",  // Not in enum
    description: "Hack the runtime",
    diff: { before: {}, after: {} },
    rationale: "Because",
    createdAt: "2026-02-24T00:00:00Z",
    status: "proposed",
    deterministicHash: "sha256:def456",
  });
  assert("Forbidden domain rejected by proposal.json", valid === false);
}

{
  const valid = schemas["approval.json"]?.({
    schemaVersion: "1.0.0",
    approvalId: "appr-002",
    targetId: "pack-002",
    targetType: "pack",
    decision: "maybe",  // Invalid
    approver: "human",
    timestamp: "2026-02-24T00:00:00Z",
  });
  assert("Invalid decision rejected by approval.json", valid === false);
}

{
  const valid = schemas["flow_state.json"]?.({
    schemaVersion: "1.0.0",
    timestamp: "2026-02-24T00:00:00Z",
    currentLoad: -1,  // Invalid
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
    schemaVersion: "1.0.0",
    decision: "ALLOW",
    reasonCodes: [],
    evaluatedPolicyVersion: "1.0.0",
    timestamp: "2026-02-24T00:00:00Z",
    action: "test",
    extraField: "should fail",
  });
  assert("Extra field rejected by checks.json", valid === false);
}

{
  const valid = schemas["approval.json"]?.({
    schemaVersion: "1.0.0",
    approvalId: "appr-003",
    targetId: "pack-003",
    targetType: "pack",
    decision: "approved",
    approver: "human",
    timestamp: "2026-02-24T00:00:00Z",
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
