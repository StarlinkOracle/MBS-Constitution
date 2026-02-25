/**
 * MBS Constitution — Constitution Loader
 *
 * Responsible for:
 * - Loading policy.json
 * - Validating policy structure
 * - Freezing policy in memory (immutable)
 * - Exposing a read-only interface
 * - Providing constitutionVersion
 *
 * If the constitution fails to load → system HALTS.
 */

import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";
import type { Policy } from "../checks/gatekeeper";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface VersionInfo {
  constitutionVersion: string;
  schemaVersion: string;
  policyVersion: string;
  lastUpdated: string;
}

export interface ConstitutionState {
  policy: Readonly<Policy>;
  version: VersionInfo;
  constitutionHash: string;
  loadedAt: string;
  frozen: boolean;
}

// ─── Validation ──────────────────────────────────────────────────────────────

const REQUIRED_POLICY_KEYS: (keyof Policy)[] = [
  "version",
  "allowedActions",
  "forbiddenActions",
  "approvalRequiredActions",
  "season_matrix",
  "seasonRules",
  "capacity_controls",
  "financial_controls",
  "revenue_controls",
  "geo_controls",
  "flowControlRules",
  "budgetChangeLimits",
  "geoExpansionLimits",
  "privacy",
  "publishing",
  "selfImprovement",
  "failureBehavior",
];

function validatePolicyStructure(policy: Record<string, unknown>): string[] {
  const errors: string[] = [];

  for (const key of REQUIRED_POLICY_KEYS) {
    if (!(key in policy)) {
      errors.push(`Missing required policy key: ${key}`);
    }
  }

  if (policy.seasonRules && typeof policy.seasonRules === "object") {
    const sr = policy.seasonRules as Record<string, unknown>;
    if (!Array.isArray(sr.acMonths)) errors.push("seasonRules.acMonths must be an array");
    if (!Array.isArray(sr.furnaceMonths)) errors.push("seasonRules.furnaceMonths must be an array");
  }

  if (policy.flowControlRules && typeof policy.flowControlRules === "object") {
    const fc = policy.flowControlRules as Record<string, unknown>;
    if (typeof fc.enforceCaps !== "boolean") errors.push("flowControlRules.enforceCaps must be boolean");
    if (typeof fc.failClosedOnMissingFlowState !== "boolean")
      errors.push("flowControlRules.failClosedOnMissingFlowState must be boolean");
  }

  if (policy.selfImprovement && typeof policy.selfImprovement === "object") {
    const si = policy.selfImprovement as Record<string, unknown>;
    if (!Array.isArray(si.allowedDomains)) errors.push("selfImprovement.allowedDomains must be an array");
    if (!Array.isArray(si.forbiddenDomains))
      errors.push("selfImprovement.forbiddenDomains must be an array");
  }

  // v1.1.0: Validate new governance sections
  if (policy.season_matrix && typeof policy.season_matrix === "object") {
    const sm = policy.season_matrix as Record<string, unknown>;
    if (!Array.isArray(sm.heatingMonths)) errors.push("season_matrix.heatingMonths must be an array");
    if (!Array.isArray(sm.coolingMonths)) errors.push("season_matrix.coolingMonths must be an array");
    if (!Array.isArray(sm.shoulderMonths)) errors.push("season_matrix.shoulderMonths must be an array");
  }

  if (policy.capacity_controls && typeof policy.capacity_controls === "object") {
    const cc = policy.capacity_controls as Record<string, unknown>;
    if (typeof cc.weeklyLeadCapDefault !== "number") errors.push("capacity_controls.weeklyLeadCapDefault must be a number");
  }

  if (policy.financial_controls && typeof policy.financial_controls === "object") {
    const fc = policy.financial_controls as Record<string, unknown>;
    if (typeof fc.budgetDeltaLimitPercent !== "number") errors.push("financial_controls.budgetDeltaLimitPercent must be a number");
    if (typeof fc.budgetBaselineDollars !== "number") errors.push("financial_controls.budgetBaselineDollars must be a number");
  }

  if (policy.revenue_controls && typeof policy.revenue_controls === "object") {
    const rc = policy.revenue_controls as Record<string, unknown>;
    if (typeof rc.installRevenueMinPercent !== "number") errors.push("revenue_controls.installRevenueMinPercent must be a number");
    if (typeof rc.installRevenueMaxPercent !== "number") errors.push("revenue_controls.installRevenueMaxPercent must be a number");
  }

  if (policy.geo_controls && typeof policy.geo_controls === "object") {
    const gc = policy.geo_controls as Record<string, unknown>;
    if (!Array.isArray(gc.coreInstallZips)) errors.push("geo_controls.coreInstallZips must be an array");
    if (typeof gc.coreZipMinWeight !== "number") errors.push("geo_controls.coreZipMinWeight must be a number");
    if (typeof gc.maxNewZipsPerWeek !== "number") errors.push("geo_controls.maxNewZipsPerWeek must be a number");
  }

  return errors;
}

// ─── Deep Freeze ─────────────────────────────────────────────────────────────

function deepFreeze<T extends object>(obj: T): Readonly<T> {
  Object.freeze(obj);
  for (const value of Object.values(obj)) {
    if (value && typeof value === "object" && !Object.isFrozen(value)) {
      deepFreeze(value as object);
    }
  }
  return obj;
}

// ─── Loader ──────────────────────────────────────────────────────────────────

let _state: ConstitutionState | null = null;

/**
 * Load the constitution from disk.
 * Validates structure, deep-freezes policy, stores as singleton.
 *
 * @param basePath - Root of the mbs-constitution repo
 * @throws Error if constitution cannot be loaded or is invalid
 */
export function loadConstitution(basePath: string): ConstitutionState {
  // Load version.json
  const versionPath = path.join(basePath, "version.json");
  if (!fs.existsSync(versionPath)) {
    throw new Error(`CONSTITUTION HALT: version.json not found at ${versionPath}`);
  }
  const versionRaw = fs.readFileSync(versionPath, "utf-8");
  let versionInfo: VersionInfo;
  try {
    versionInfo = JSON.parse(versionRaw);
  } catch {
    throw new Error("CONSTITUTION HALT: version.json is not valid JSON");
  }

  if (!versionInfo.constitutionVersion) {
    throw new Error("CONSTITUTION HALT: version.json missing constitutionVersion");
  }

  // Load policy.json
  const policyPath = path.join(basePath, "policies", "policy.json");
  if (!fs.existsSync(policyPath)) {
    throw new Error(`CONSTITUTION HALT: policy.json not found at ${policyPath}`);
  }
  const policyRaw = fs.readFileSync(policyPath, "utf-8");
  let policy: Record<string, unknown>;
  try {
    policy = JSON.parse(policyRaw);
  } catch {
    throw new Error("CONSTITUTION HALT: policy.json is not valid JSON");
  }

  // Validate structure
  const errors = validatePolicyStructure(policy);
  if (errors.length > 0) {
    throw new Error(
      `CONSTITUTION HALT: policy.json validation failed:\n  - ${errors.join("\n  - ")}`
    );
  }

  // Deep freeze
  const frozenPolicy = deepFreeze(policy as unknown as Policy);

  // Compute canonical constitution hash
  const constitutionHash = computeConstitutionHash(versionRaw, policyRaw, basePath);

  _state = {
    policy: frozenPolicy,
    version: versionInfo,
    constitutionHash,
    loadedAt: new Date().toISOString(),
    frozen: true,
  };

  return _state;
}

/**
 * Get the current constitution state. Returns null if not loaded.
 */
export function getConstitution(): ConstitutionState | null {
  return _state;
}

/**
 * Get the policy (read-only). Throws if constitution not loaded.
 */
export function getPolicy(): Readonly<Policy> {
  if (!_state) {
    throw new Error("CONSTITUTION HALT: Constitution not loaded. Call loadConstitution() first.");
  }
  return _state.policy;
}

/**
 * Get the constitution version string.
 */
export function getConstitutionVersion(): string {
  if (!_state) {
    throw new Error("CONSTITUTION HALT: Constitution not loaded.");
  }
  return _state.version.constitutionVersion;
}

/**
 * Get the computed constitution hash.
 * This is the canonical hash that must appear in all downstream manifests.
 */
export function getConstitutionHash(): string {
  if (!_state) {
    throw new Error("CONSTITUTION HALT: Constitution not loaded.");
  }
  return _state.constitutionHash;
}

/**
 * Compute a deterministic canonical hash of the constitution.
 * Hash = SHA-256( version.json contents + policy.json contents + sorted schema file contents )
 *
 * This is the canonical method. All downstream systems must use this
 * function (or reproduce its algorithm) to compute constitution_hash.
 *
 * Deterministic: same inputs always produce same hash.
 * No environment assumptions: only reads files under basePath.
 */
export function computeConstitutionHash(
  versionRaw: string,
  policyRaw: string,
  basePath: string
): string {
  const hash = crypto.createHash("sha256");
  hash.update(versionRaw);
  hash.update(policyRaw);

  // Include all schema files in sorted order for determinism
  const schemasDir = path.join(basePath, "schemas");
  if (fs.existsSync(schemasDir)) {
    const schemaFiles = fs.readdirSync(schemasDir).filter(f => f.endsWith(".json")).sort();
    for (const file of schemaFiles) {
      hash.update(fs.readFileSync(path.join(schemasDir, file), "utf-8"));
    }
  }

  return "sha256:" + hash.digest("hex");
}

/**
 * Reset the constitution state (for testing only).
 */
export function _resetForTesting(): void {
  _state = null;
}
