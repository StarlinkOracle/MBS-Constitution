/**
 * MBS Constitution — Invariant Tests (updated for v1.1.0)
 */

import {
  validateInvariants,
  checkPolicyFrozen,
  checkConstitutionLoaded,
  type ManifestLike,
} from "../checks/invariants";

let passed = 0;
let failed = 0;

function assert(testName: string, condition: boolean) {
  if (condition) {
    passed++;
    console.log(`  ✓ ${testName}`);
  } else {
    failed++;
    console.log(`  ✗ ${testName}`);
  }
}

console.log("\n═══════════════════════════════════════════════");
console.log("  MBS Constitution — Invariant Test Suite");
console.log("═══════════════════════════════════════════════\n");

// ── INV-001: Constitution version present ────────────────────────────────────

console.log("▸ INV-001: Constitution Version Present");

{
  const manifest: ManifestLike = {
    constitutionVersion: "1.2.0",
    constitutionHash: "sha256:test",
    deterministicHash: "abc123",
    schemaVersion: "1.2.0",
  };
  const result = validateInvariants(manifest, "1.2.0");
  assert("Valid manifest passes all invariants", result.passed);
}

{
  const manifest: ManifestLike = {
    constitutionHash: "sha256:test",
    deterministicHash: "abc123",
    schemaVersion: "1.2.0",
  };
  const result = validateInvariants(manifest, "1.2.0");
  assert("Missing constitutionVersion fails", !result.passed);
  assert("  violation: CONSTITUTION_VERSION_MISSING", result.violations.some((v) => v.includes("CONSTITUTION_VERSION_MISSING")));
}

// ── INV-002: Deterministic hash present ──────────────────────────────────────

console.log("\n▸ INV-002: Deterministic Hash Present");

{
  const manifest: ManifestLike = {
    constitutionVersion: "1.2.0",
    constitutionHash: "sha256:test",
    schemaVersion: "1.2.0",
  };
  const result = validateInvariants(manifest, "1.2.0");
  assert("Missing deterministicHash fails", !result.passed);
  assert("  violation: DETERMINISTIC_HASH_MISSING", result.violations.some((v) => v.includes("DETERMINISTIC_HASH_MISSING")));
}

// ── INV-003: No publish without approval ─────────────────────────────────────

console.log("\n▸ INV-003: No Publish Without Approval");

{
  const manifest: ManifestLike = {
    constitutionVersion: "1.2.0",
    constitutionHash: "sha256:test",
    deterministicHash: "abc123",
    schemaVersion: "1.2.0",
    approvalState: "draft",
  };
  const result = validateInvariants(manifest, "1.2.0", true);
  assert("Publish with draft approval fails", !result.passed);
  assert("  violation: PUBLISH_WITHOUT_APPROVAL", result.violations.some((v) => v.includes("PUBLISH_WITHOUT_APPROVAL")));
}

{
  const manifest: ManifestLike = {
    constitutionVersion: "1.2.0",
    constitutionHash: "sha256:test",
    deterministicHash: "abc123",
    schemaVersion: "1.2.0",
    approvalState: "approved",
  };
  const result = validateInvariants(manifest, "1.2.0", true);
  assert("Publish with approved state passes", result.passed);
}

// ── INV-005: Drift detection ─────────────────────────────────────────────────

console.log("\n▸ INV-005: Constitution Version Drift");

{
  const manifest: ManifestLike = {
    constitutionVersion: "0.9.0",
    constitutionHash: "sha256:test",
    deterministicHash: "abc123",
    schemaVersion: "1.2.0",
  };
  const result = validateInvariants(manifest, "1.2.0");
  assert("Version mismatch detected", !result.passed);
  assert("  violation: CONSTITUTION_VERSION_DRIFT", result.violations.some((v) => v.includes("CONSTITUTION_VERSION_DRIFT")));
}

// ── INV-012: Constitution embedding ──────────────────────────────────────────

console.log("\n▸ INV-012: Constitution Embedding Required");

{
  const manifest: ManifestLike = {
    constitutionVersion: "1.2.0",
    // missing constitutionHash
    deterministicHash: "abc123",
    schemaVersion: "1.2.0",
  };
  const result = validateInvariants(manifest, "1.2.0");
  assert("Missing constitutionHash fails", !result.passed);
  assert("  violation: CONSTITUTION_EMBEDDING_MISSING", result.violations.some((v) => v.includes("CONSTITUTION_EMBEDDING_MISSING")));
}

// ── Runtime: Policy frozen ───────────────────────────────────────────────────

console.log("\n▸ Runtime: Policy Frozen");

{
  const frozenObj = Object.freeze({ version: "1.2.0" });
  assert("Frozen object passes", checkPolicyFrozen(frozenObj));
}

{
  const mutableObj = { version: "1.2.0" };
  assert("Mutable object fails", !checkPolicyFrozen(mutableObj));
}

// ── Runtime: Constitution loaded ─────────────────────────────────────────────

console.log("\n▸ Runtime: Constitution Loaded Check");

{
  const result = checkConstitutionLoaded(null);
  assert("null constitution fails", !result.loaded);
}

{
  const result = checkConstitutionLoaded({ policy: null, version: "1.2.0" });
  assert("null policy fails", !result.loaded);
}

{
  const result = checkConstitutionLoaded({ policy: {}, version: "1.2.0" });
  assert("Valid constitution passes", result.loaded);
}

// ─── Summary ─────────────────────────────────────────────────────────────────

console.log("\n═══════════════════════════════════════════════");
console.log(`  Results: ${passed} passed, ${failed} failed`);
console.log("═══════════════════════════════════════════════\n");

process.exit(failed > 0 ? 1 : 0);
