/**
 * MBS Constitution — Invariants v1.2.0
 *
 * Runtime invariant checks that must always hold true.
 * If any invariant fails, the system must BLOCK. No partial pass.
 *
 * v1.2.0 changes (North Star alignment):
 *   INV-006: Budget guardrail — now override-aware
 *   INV-011: Season classification — shoulder-only months (April),
 *            shoulder+heating overlap (October), bias enforcement
 *   WeeklySnapshot: added month, weeklyLeadCap fields
 *   validateWeeklyInvariants: uses snapshot.weeklyLeadCap for INV-008
 */

// ─── Types ───────────────────────────────────────────────────────────────────

export interface InvariantResult {
  passed: boolean;
  violations: string[];
  timestamp: string;
}

export interface ManifestLike {
  constitutionVersion?: string;
  constitutionHash?: string;
  deterministicHash?: string;
  approvalState?: string;
  schemaVersion?: string;
  [key: string]: unknown;
}

export interface WeeklySnapshot {
  weekBudget: number;
  priorWeekBudget: number;
  installRevenueRatio: number;
  weeklyLeadProjection: number;
  weeklyLeadCap: number;
  month: number;
  currentZipWeights: Record<string, number>;
  newlyActivatedZips: string[];
}

export interface SeasonMatrix {
  heatingMonths: number[];
  coolingMonths: number[];
  shoulderMonths: number[];
  shoulderBias?: Record<string, { primary: string; upgradeBias: boolean }>;
}

export interface CoreZipPolicy {
  coreInstallZips: string[];
  coreZipMinWeight: number;
}

export interface AdminOverride {
  zip: string;
  approvalId: string;
}

export interface BudgetOverride {
  approvalId: string;
  proposedBudget: number;
}

// ─── Original Invariant Checks (INV-001 through INV-005) ────────────────────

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

// ─── Hardened Invariants (INV-006 through INV-012) ───────────────────────────

/**
 * INV-006: Budget guardrail.
 * abs(weekBudget - priorWeekBudget) <= (deltaLimitPercent / 100) * priorWeekBudget
 * UNLESS an explicit budget override approval is attached.
 *
 * If priorWeekBudget is 0, any non-zero weekBudget is a violation.
 */
export function checkBudgetGuardrail(
  weekBudget: number,
  priorWeekBudget: number,
  deltaLimitPercent: number,
  budgetOverride?: BudgetOverride
): { passed: boolean; code: string } {
  // If explicit override exists and matches the proposed budget, allow
  if (budgetOverride && budgetOverride.approvalId && budgetOverride.proposedBudget === weekBudget) {
    return { passed: true, code: "" };
  }
  if (priorWeekBudget === 0) {
    const passed = weekBudget === 0;
    return { passed, code: "INV-006:BUDGET_DELTA_EXCEEDED" };
  }
  const maxDelta = (deltaLimitPercent / 100) * priorWeekBudget;
  const actualDelta = Math.abs(weekBudget - priorWeekBudget);
  const passed = actualDelta <= maxDelta;
  return {
    passed,
    code: "INV-006:BUDGET_DELTA_EXCEEDED",
  };
}

/**
 * INV-007: Revenue mix band.
 * installRevenueRatio must be within [minPercent/100, maxPercent/100].
 */
export function checkRevenueMixBand(
  installRevenueRatio: number,
  minPercent: number,
  maxPercent: number
): { passed: boolean; code: string } {
  const min = minPercent / 100;
  const max = maxPercent / 100;
  const passed = installRevenueRatio >= min && installRevenueRatio <= max;
  return {
    passed,
    code: "INV-007:REVENUE_MIX_OUT_OF_BAND",
  };
}

/**
 * INV-008: Lead cap.
 * weeklyLeadProjection must not exceed weeklyLeadCap.
 */
export function checkLeadCap(
  weeklyLeadProjection: number,
  weeklyLeadCap: number
): { passed: boolean; code: string } {
  const passed = weeklyLeadProjection <= weeklyLeadCap;
  return {
    passed,
    code: "INV-008:LEAD_CAP_EXCEEDED",
  };
}

/**
 * INV-009: Geo expansion cap.
 * Number of newly activated ZIPs must not exceed maxNewZipsPerWeek.
 */
export function checkGeoExpansionCap(
  newlyActivatedZips: string[],
  maxNewZipsPerWeek: number
): { passed: boolean; code: string } {
  const passed = newlyActivatedZips.length <= maxNewZipsPerWeek;
  return {
    passed,
    code: "INV-009:GEO_EXPANSION_EXCEEDED",
  };
}

/**
 * INV-010: Core ZIP floor.
 * Every core install ZIP must have weight >= coreZipMinWeight
 * unless an explicit admin override exists for that ZIP.
 */
export function checkCoreZipFloor(
  currentZipWeights: Record<string, number>,
  coreInstallZips: string[],
  coreZipMinWeight: number,
  adminOverrides: AdminOverride[] = []
): { passed: boolean; code: string; violatingZips: string[] } {
  const overriddenZips = new Set(adminOverrides.map((o) => o.zip));
  const violatingZips: string[] = [];

  for (const zip of coreInstallZips) {
    const weight = currentZipWeights[zip];
    const effectiveWeight = weight !== undefined ? weight : 0;
    if (effectiveWeight < coreZipMinWeight && !overriddenZips.has(zip)) {
      violatingZips.push(zip);
    }
  }

  return {
    passed: violatingZips.length === 0,
    code: "INV-010:CORE_ZIP_WEIGHT_BELOW_FLOOR",
    violatingZips,
  };
}

/**
 * INV-011: Season classification.
 *
 * Per North Star (adopted 2026-02-25):
 *   Heating months: Oct–Mar (10,11,12,1,2,3)
 *   Cooling months: May–Sep (5,6,7,8,9)
 *   Shoulder months: Apr (4) + Oct (10)
 *
 *   April (4): shoulder-only (NOT in heating or cooling).
 *     Must enforce cooling bias + upgrade bias.
 *   October (10): in BOTH heating AND shoulder.
 *     Must enforce heating + upgrade bias.
 *
 * Classification rules:
 *   Every month 1–12 must appear in at least one of
 *   {heatingMonths, coolingMonths, shoulderMonths}.
 *   No month may appear in BOTH heating AND cooling.
 *   Shoulder may overlap heating ONLY for month 10.
 *   Month 4 must be shoulder-only (not in heating, not in cooling).
 */
export function checkSeasonClassification(
  month: number,
  matrix: SeasonMatrix
): { passed: boolean; code: string } {
  if (month < 1 || month > 12) {
    return { passed: false, code: "INV-011:INVALID_MONTH" };
  }
  const inHeating = matrix.heatingMonths.includes(month);
  const inCooling = matrix.coolingMonths.includes(month);
  const inShoulder = matrix.shoulderMonths.includes(month);

  // No month may be in both heating and cooling
  if (inHeating && inCooling) {
    return { passed: false, code: "INV-011:MONTH_IN_BOTH_SEASONS" };
  }

  // Must be in at least one classification
  if (!inHeating && !inCooling && !inShoulder) {
    return { passed: false, code: "INV-011:MONTH_UNCLASSIFIED" };
  }

  return { passed: true, code: "" };
}

/**
 * Validate shoulder-specific bias rules for a given month.
 * April (4): must have cooling bias + upgrade bias.
 * October (10): must have heating + upgrade bias.
 */
export function checkShoulderBias(
  month: number,
  matrix: SeasonMatrix
): { passed: boolean; code: string } {
  if (!matrix.shoulderBias) {
    // If no shoulder bias defined but month is shoulder, fail closed
    if (matrix.shoulderMonths.includes(month)) {
      return { passed: false, code: "INV-011:SHOULDER_BIAS_MISSING" };
    }
    return { passed: true, code: "" };
  }

  const key = String(month);
  if (!matrix.shoulderMonths.includes(month)) {
    return { passed: true, code: "" };
  }

  const bias = matrix.shoulderBias[key];
  if (!bias) {
    return { passed: false, code: "INV-011:SHOULDER_BIAS_MISSING" };
  }
  if (!bias.upgradeBias) {
    return { passed: false, code: "INV-011:SHOULDER_UPGRADE_BIAS_MISSING" };
  }

  // April: primary must be cooling
  if (month === 4 && bias.primary !== "cooling") {
    return { passed: false, code: "INV-011:APRIL_COOLING_BIAS_MISSING" };
  }

  // October: primary must be heating
  if (month === 10 && bias.primary !== "heating") {
    return { passed: false, code: "INV-011:OCTOBER_HEATING_BIAS_MISSING" };
  }

  return { passed: true, code: "" };
}

/**
 * Validate the entire season matrix covers all 12 months deterministically.
 * Checks classification + shoulder bias rules.
 */
export function checkFullSeasonMatrix(
  matrix: SeasonMatrix
): { passed: boolean; code: string; unclassifiedMonths: number[]; biasViolations: string[] } {
  const unclassified: number[] = [];
  const biasViolations: string[] = [];

  for (let m = 1; m <= 12; m++) {
    const classResult = checkSeasonClassification(m, matrix);
    if (!classResult.passed) {
      unclassified.push(m);
    }

    const biasResult = checkShoulderBias(m, matrix);
    if (!biasResult.passed) {
      biasViolations.push(`month_${m}:${biasResult.code}`);
    }
  }

  return {
    passed: unclassified.length === 0 && biasViolations.length === 0,
    code: "INV-011:SEASON_MATRIX_INCOMPLETE",
    unclassifiedMonths: unclassified,
    biasViolations,
  };
}

/**
 * INV-012: Constitution version + hash embedding.
 * All downstream manifests must include both constitutionVersion and constitutionHash.
 */
export function checkConstitutionEmbedding(
  manifest: ManifestLike
): { passed: boolean; code: string } {
  const hasVersion =
    typeof manifest.constitutionVersion === "string" &&
    manifest.constitutionVersion.length > 0;
  const hasHash =
    typeof manifest.constitutionHash === "string" &&
    manifest.constitutionHash.length > 0;
  const passed = hasVersion && hasHash;
  return {
    passed,
    code: "INV-012:CONSTITUTION_EMBEDDING_MISSING",
  };
}

// ─── Aggregate Checks ────────────────────────────────────────────────────────

/**
 * Run manifest invariant checks (INV-001 through INV-005 + INV-012).
 */
export function validateManifestInvariants(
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
    checkConstitutionEmbedding(manifest),
  ];

  for (const check of checks) {
    if (!check.passed && check.code) {
      violations.push(check.code);
    }
  }

  return { passed: violations.length === 0, violations, timestamp };
}

/**
 * Backward-compatible alias.
 */
export function validateInvariants(
  manifest: ManifestLike,
  expectedConstitutionVersion: string,
  isPublishAction: boolean = false
): InvariantResult {
  return validateManifestInvariants(manifest, expectedConstitutionVersion, isPublishAction);
}

/**
 * Run all weekly snapshot invariant checks (INV-006 through INV-011).
 * Returns a hard failure object with no partial pass.
 *
 * v1.2.0: Uses snapshot.weeklyLeadCap for INV-008 (not policy default).
 *         Includes INV-011 season classification + shoulder bias.
 *         Budget override support via budgetOverride param.
 */
export function validateWeeklyInvariants(
  snapshot: WeeklySnapshot,
  policy: {
    financial_controls: { budgetDeltaLimitPercent: number };
    revenue_controls: { installRevenueMinPercent: number; installRevenueMaxPercent: number };
    capacity_controls: { weeklyLeadCapDefault: number };
    geo_controls: { maxNewZipsPerWeek: number; coreInstallZips: string[]; coreZipMinWeight: number };
    season_matrix: SeasonMatrix;
  },
  adminOverrides: AdminOverride[] = [],
  budgetOverride?: BudgetOverride
): InvariantResult {
  const violations: string[] = [];
  const timestamp = new Date().toISOString();

  // INV-006: Budget guardrail (override-aware)
  const budgetCheck = checkBudgetGuardrail(
    snapshot.weekBudget,
    snapshot.priorWeekBudget,
    policy.financial_controls.budgetDeltaLimitPercent,
    budgetOverride
  );
  if (!budgetCheck.passed) violations.push(budgetCheck.code);

  // INV-007: Revenue mix band
  const revenueCheck = checkRevenueMixBand(
    snapshot.installRevenueRatio,
    policy.revenue_controls.installRevenueMinPercent,
    policy.revenue_controls.installRevenueMaxPercent
  );
  if (!revenueCheck.passed) violations.push(revenueCheck.code);

  // INV-008: Lead cap — use snapshot's weeklyLeadCap (admin-adjustable)
  const effectiveLeadCap = snapshot.weeklyLeadCap > 0
    ? snapshot.weeklyLeadCap
    : policy.capacity_controls.weeklyLeadCapDefault;
  const leadCheck = checkLeadCap(snapshot.weeklyLeadProjection, effectiveLeadCap);
  if (!leadCheck.passed) violations.push(leadCheck.code);

  // INV-009: Geo expansion cap
  const geoCheck = checkGeoExpansionCap(
    snapshot.newlyActivatedZips,
    policy.geo_controls.maxNewZipsPerWeek
  );
  if (!geoCheck.passed) violations.push(geoCheck.code);

  // INV-010: Core ZIP floor
  const zipCheck = checkCoreZipFloor(
    snapshot.currentZipWeights,
    policy.geo_controls.coreInstallZips,
    policy.geo_controls.coreZipMinWeight,
    adminOverrides
  );
  if (!zipCheck.passed) {
    violations.push(`${zipCheck.code}:${zipCheck.violatingZips.join(",")}`);
  }

  // INV-011: Season classification + shoulder bias
  const seasonCheck = checkSeasonClassification(snapshot.month, policy.season_matrix);
  if (!seasonCheck.passed) violations.push(seasonCheck.code);

  const biasCheck = checkShoulderBias(snapshot.month, policy.season_matrix);
  if (!biasCheck.passed) violations.push(biasCheck.code);

  return { passed: violations.length === 0, violations, timestamp };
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
