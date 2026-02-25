/**
 * MBS Constitution — Invariants
 *
 * Runtime invariant checks that must always hold true.
 * If any invariant fails, the system should halt or block the action.
 */

// ─── Types ───────────────────────────────────────────────────────────────────

export interface InvariantResult {
  passed: boolean;
  violations: string[];
  timestamp: string;
}

export interface ManifestLike {
  constitutionVersion?: string;
  deterministicHash?: string;
  approvalState?: string;
  schemaVersion?: string;
  [key: string]: unknown;
}

// ─── Invariant Checks ────────────────────────────────────────────────────────

/**
 * INV-001: All outputs must include constitutionVersion.
 */
export function checkConstitutionVersionPresent(
  manifest: ManifestLike
): { passed: boolean; code: string } {
  const passed =
    typeof manifest.constitutionVersion === "string" &&
    manifest.constitutionVersion.length > 0;
  return {
    passed,
    code: "INV-001:CONSTITUTION_VERSION_MISSING",
  };
}

/**
 * INV-002: All packs/bundles must include deterministicHash.
 */
export function checkDeterministicHashPresent(
  manifest: ManifestLike
): { passed: boolean; code: string } {
  const passed =
    typeof manifest.deterministicHash === "string" &&
    manifest.deterministicHash.length > 0;
  return {
    passed,
    code: "INV-002:DETERMINISTIC_HASH_MISSING",
  };
}

/**
 * INV-003: No publish without approval state.
 */
export function checkApprovalBeforePublish(
  manifest: ManifestLike,
  isPublishAction: boolean
): { passed: boolean; code: string } {
  if (!isPublishAction) return { passed: true, code: "" };
  const passed = manifest.approvalState === "approved";
  return {
    passed,
    code: "INV-003:PUBLISH_WITHOUT_APPROVAL",
  };
}

/**
 * INV-004: Schema version must be present.
 */
export function checkSchemaVersionPresent(
  manifest: ManifestLike
): { passed: boolean; code: string } {
  const passed =
    typeof manifest.schemaVersion === "string" &&
    manifest.schemaVersion.length > 0;
  return {
    passed,
    code: "INV-004:SCHEMA_VERSION_MISSING",
  };
}

/**
 * INV-005: Constitution must match expected version (drift check).
 */
export function checkConstitutionVersionMatch(
  manifest: ManifestLike,
  expectedVersion: string
): { passed: boolean; code: string } {
  const passed = manifest.constitutionVersion === expectedVersion;
  return {
    passed,
    code: "INV-005:CONSTITUTION_VERSION_DRIFT",
  };
}

// ─── Aggregate Check ─────────────────────────────────────────────────────────

/**
 * Run all invariant checks on a manifest.
 */
export function validateInvariants(
  manifest: ManifestLike,
  expectedConstitutionVersion: string,
  isPublishAction: boolean = false
): InvariantResult {
  const violations: string[] = [];
  const timestamp = new Date().toISOString();

  const checks = [
    checkConstitutionVersionPresent(manifest),
    checkDeterministicHashPresent(manifest),
    checkApprovalBeforePublish(manifest, isPublishAction),
    checkSchemaVersionPresent(manifest),
    checkConstitutionVersionMatch(manifest, expectedConstitutionVersion),
  ];

  for (const check of checks) {
    if (!check.passed && check.code) {
      violations.push(check.code);
    }
  }

  return {
    passed: violations.length === 0,
    violations,
    timestamp,
  };
}

// ─── Runtime Protection ──────────────────────────────────────────────────────

/**
 * INV-RUNTIME-001: Verify that a policy object is frozen (immutable).
 */
export function checkPolicyFrozen(policy: object): boolean {
  return Object.isFrozen(policy);
}

/**
 * INV-RUNTIME-002: Verify constitution loaded successfully.
 * Call this on boot — if it returns false, system must HALT.
 */
export function checkConstitutionLoaded(
  constitution: { policy: object | null; version: string | null } | null
): { loaded: boolean; code: string } {
  if (!constitution) {
    return { loaded: false, code: "INV-RUNTIME-002:CONSTITUTION_NOT_LOADED" };
  }
  if (!constitution.policy) {
    return { loaded: false, code: "INV-RUNTIME-002:POLICY_NOT_LOADED" };
  }
  if (!constitution.version) {
    return { loaded: false, code: "INV-RUNTIME-002:VERSION_NOT_LOADED" };
  }
  return { loaded: true, code: "" };
}
