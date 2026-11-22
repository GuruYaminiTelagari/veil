import type { RemoteConfigPolicy } from './types.ts';

export const DEFAULT_REMOTE_CONFIG: RemoteConfigPolicy = {
  cloudEnabled: true,
  complexityThreshold: 600,
  defaultSensitivity: 'Strict',
  promptVersion: '2026.11.1',
  regionVersion: 'US_EU_APAC_v1',
  maxChunkChars: 1500
};

export type ExecutionRoute =
  | 'HYBRID_OPTIMAL' // Device scans & masks -> Gate -> Cloud Oracle -> Device unseals
  | 'SMALL_BRAIN_LOCAL' // Pure on-device (offline or cloud disabled)
  | 'MAP_REDUCE_HYBRID' // Document exceeds maxChunkChars: local digests -> cloud synthesis
  | 'POUCH_QUEUED'; // Offline and queued for later release

export interface RouteDecision {
  route: ExecutionRoute;
  reason: string;
  useCloudForReasoning: boolean;
  needsMapReduce: boolean;
  scanMode: 'ONLY_ON_DEVICE';
  auditMode: 'ONLY_ON_DEVICE';
  unsealMode: 'ONLY_ON_DEVICE';
  reasoningMode: 'ONLY_ON_DEVICE' | 'PREFER_IN_CLOUD' | 'ONLY_IN_CLOUD';
}

/**
 * Determines the execution route based on Remote Config, network status, and document size.
 * Enforces the core invariant: Sensitive steps are ALWAYS 'ONLY_ON_DEVICE'.
 */
export function decideExecutionRoute(
  docLength: number,
  isOnline: boolean,
  config: RemoteConfigPolicy = DEFAULT_REMOTE_CONFIG,
  forcedMode?: 'NORMAL' | 'FORCE_DEVICE' | 'FORCE_CLOUD'
): RouteDecision {
  // Sensitive steps are NEVER allowed to run in cloud
  const scanMode = 'ONLY_ON_DEVICE' as const;
  const auditMode = 'ONLY_ON_DEVICE' as const;
  const unsealMode = 'ONLY_ON_DEVICE' as const;

  // 1. Forced Mode overrides (for Judge Mode testing)
  if (forcedMode === 'FORCE_DEVICE') {
    return {
      route: 'SMALL_BRAIN_LOCAL',
      reason: 'Judge Mode: Forced local on-device execution (ONLY_ON_DEVICE).',
      useCloudForReasoning: false,
      needsMapReduce: false,
      scanMode,
      auditMode,
      unsealMode,
      reasoningMode: 'ONLY_ON_DEVICE'
    };
  }

  if (forcedMode === 'FORCE_CLOUD') {
    return {
      route: 'HYBRID_OPTIMAL',
      reason: 'Judge Mode: Forced cloud execution (ONLY_IN_CLOUD for reasoning).',
      useCloudForReasoning: true,
      needsMapReduce: false,
      scanMode,
      auditMode,
      unsealMode,
      reasoningMode: 'ONLY_IN_CLOUD'
    };
  }

  // 2. Offline check
  if (!isOnline) {
    if (docLength > config.complexityThreshold) {
      return {
        route: 'POUCH_QUEUED',
        reason: 'Device is offline and document exceeds local complexity limit. Task queued in Pouch Queue.',
        useCloudForReasoning: false,
        needsMapReduce: false,
        scanMode,
        auditMode,
        unsealMode,
        reasoningMode: 'ONLY_ON_DEVICE'
      };
    }
    return {
      route: 'SMALL_BRAIN_LOCAL',
      reason: 'Device is offline. Running in small-brain local inference mode.',
      useCloudForReasoning: false,
      needsMapReduce: false,
      scanMode,
      auditMode,
      unsealMode,
      reasoningMode: 'ONLY_ON_DEVICE'
    };
  }

  // 3. Remote Config Kill Switch
  if (!config.cloudEnabled) {
    return {
      route: 'SMALL_BRAIN_LOCAL',
      reason: 'Remote Config kill switch active (routing.cloud_enabled = false). Cloud disabled.',
      useCloudForReasoning: false,
      needsMapReduce: false,
      scanMode,
      auditMode,
      unsealMode,
      reasoningMode: 'ONLY_ON_DEVICE'
    };
  }

  // 4. Long document check -> Map Reduce
  if (docLength > config.maxChunkChars) {
    return {
      route: 'MAP_REDUCE_HYBRID',
      reason: `Document length (${docLength} chars) exceeds chunk threshold (${config.maxChunkChars}). Running local map digests with cloud synthesis.`,
      useCloudForReasoning: true,
      needsMapReduce: true,
      scanMode,
      auditMode,
      unsealMode,
      reasoningMode: 'PREFER_IN_CLOUD'
    };
  }

  // 5. Default Hybrid Optimal
  return {
    route: 'HYBRID_OPTIMAL',
    reason: 'Standard hybrid pipeline: local vault extraction + cloud reasoning.',
    useCloudForReasoning: true,
    needsMapReduce: false,
    scanMode,
    auditMode,
    unsealMode,
    reasoningMode: 'PREFER_IN_CLOUD'
  };
}
