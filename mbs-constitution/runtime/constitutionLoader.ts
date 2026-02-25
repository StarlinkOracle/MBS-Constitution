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
import type { Policy } from "./gatekeeper";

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
  loadedAt: string;
  frozen: boolean;
}

// ─── Validation ──────────────────────────────────────────────────────────────

const REQUIRED_POLICY_KEYS: (keyof Policy)[] = [
  "version",
  "allowedActions",
  "forbiddenActions",
  "approvalRequiredActions",
  "seasonRules",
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

  _state = {
    policy: frozenPolicy,
    version: versionInfo,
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
 * Reset the constitution state (for testing only).
 */
export function _resetForTesting(): void {
  _state = null;
}
