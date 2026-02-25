/**
 * MBS Constitution — Integration Harness
 *
 * Validates:
 * - Repo layout is correct
 * - Schema files are valid
 * - Policy loads and validates
 * - Gatekeeper runs correctly
 * - Constitution enforcement is active
 *
 * Run this as a pre-flight check before deploying.
 */

import * as fs from "fs";
import * as path from "path";
import { loadConstitution, getPolicy, getConstitutionVersion } from "../runtime/constitutionLoader";
import { authorize } from "../checks/gatekeeper";
import { validateInvariants } from "../checks/invariants";

const BASE = path.join(__dirname, "..");

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean) {
  if (condition) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}`);
  }
}

console.log("\n═══════════════════════════════════════════════");
console.log("  MBS Constitution — Integration Harness");
console.log("═══════════════════════════════════════════════\n");

// ── 1. Validate repo layout ─────────────────────────────────────────────────

console.log("▸ Repo Layout");

const requiredFiles = [
  "constitution/CONSTITUTION.md",
  "policies/policy.json",
  "version.json",
  "checks/gatekeeper.ts",
  "checks/invariants.ts",
  "runtime/constitutionLoader.ts",
];

const requiredSchemas = [
  "event.lead_created.json",
  "metrics.snapshot.json",
  "flow_state.json",
  "plan.weekly.json",
  "pack.manifest.json",
  "bundle.manifest.json",
  "checks.json",
  "approval.json",
  "alerts.json",
  "proposal.json",
  "geo_weights.json",
  "manifest_envelope.json",
];

for (const file of requiredFiles) {
  check(`${file} exists`, fs.existsSync(path.join(BASE, file)));
}

for (const schema of requiredSchemas) {
  check(`schemas/${schema} exists`, fs.existsSync(path.join(BASE, "schemas", schema)));
}

// ── 2. Load constitution ─────────────────────────────────────────────────────

console.log("\n▸ Constitution Loading");

try {
  const state = loadConstitution(BASE);
  check("Constitution loads successfully", true);
  check("Policy is frozen", Object.isFrozen(state.policy));
  check("Version is present", !!state.version.constitutionVersion);
  console.log(`    Version: ${state.version.constitutionVersion}`);
} catch (e: any) {
  check("Constitution loads successfully", false);
  console.log(`    Error: ${e.message}`);
}

// ── 3. Gatekeeper dry-run ────────────────────────────────────────────────────

console.log("\n▸ Gatekeeper Dry-Run");

try {
  const policy = getPolicy();
  const version = getConstitutionVersion();

  // Allowed action
  const r1 = authorize("metrics.read", {
    currentMonth: 7,
    constitutionVersion: version,
    callerConstitutionVersion: version,
  }, policy);
  check("metrics.read → ALLOW", r1.decision === "ALLOW");

  // Forbidden action
  const r2 = authorize("runtime.modifyCode", {}, policy);
  check("runtime.modifyCode → BLOCK", r2.decision === "BLOCK");

  // Unknown action
  const r3 = authorize("unknown.action", {}, policy);
  check("unknown.action → BLOCK (fail closed)", r3.decision === "BLOCK");

  // Approval required
  const r4 = authorize("publish.content", {
    currentMonth: 7,
    constitutionVersion: version,
    callerConstitutionVersion: version,
  }, policy);
  check("publish.content → NEEDS_APPROVAL", r4.decision === "NEEDS_APPROVAL");
} catch (e: any) {
  check("Gatekeeper runs", false);
  console.log(`    Error: ${e.message}`);
}

// ── 4. Invariant dry-run ─────────────────────────────────────────────────────

console.log("\n▸ Invariant Dry-Run");

try {
  const version = getConstitutionVersion();

  const goodManifest = {
    constitutionVersion: version,
    deterministicHash: "sha256:test",
    schemaVersion: "1.0.0",
    approvalState: "approved",
  };
  const r1 = validateInvariants(goodManifest, version, true);
  check("Good manifest passes invariants", r1.passed);

  const badManifest = {
    schemaVersion: "1.0.0",
  };
  const r2 = validateInvariants(badManifest, version);
  check("Bad manifest fails invariants", !r2.passed);
} catch (e: any) {
  check("Invariants run", false);
  console.log(`    Error: ${e.message}`);
}

// ─── Summary ─────────────────────────────────────────────────────────────────

console.log("\n═══════════════════════════════════════════════");
console.log(`  Integration Results: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.log("  ⚠ Integration check FAILED — do not deploy.");
} else {
  console.log("  ✓ All integration checks passed.");
}
console.log("═══════════════════════════════════════════════\n");

process.exit(failed > 0 ? 1 : 0);
