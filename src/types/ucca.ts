export type NavTab =
  | 'dashboard'
  | 'new_comparison'
  | 'deep_thinking'
  | 'datasets'
  | 'reports'
  | 'privacy'
  | 'developer';

export interface SystemOverview {
  platform: string;
  version: string;
  computeInventory: {
    activeDefault: string;
    routingPolicy: string;
    providers: Array<{
      id: string;
      name: string;
      type: string;
      status: string;
      gpuAvailable?: boolean;
      cpuCores?: number;
      totalMemoryMb?: number;
      freeMemoryMb?: number;
      budgetCapUsd?: number;
      remainingBudgetUsd?: number;
      provider?: string;
      requiredEnvVars?: string[];
      intendedWorkloads?: string[];
    }>;
  };
  storageStatus: { driver: string; status: string };
  skillRegistry: any[];
  geneSetLibrary?: {
    hallmark50Count: number;
    goReactomeCount: number;
    supportsCustomGmt: boolean;
  };
  databaseConnectors: any[];
  deepThinkingPresets?: Array<{
    id: string;
    label: string;
    genes: string[];
    context: string;
  }>;
  benchmarks: Array<{
    id: string;
    name: string;
    filename: string;
    modality: string;
    species: string;
    description: string;
    sourceProvenance: string;
  }>;
  authenticatedUser: {
    uid: string;
    email: string;
    name: string;
    role: 'researcher' | 'developer';
  } | null;
}

export interface ComparisonRecord {
  id: string;
  ownerId: string;
  title: string;
  researchObjective: string;
  state: string;
  stageIndex: number;
  selectionMode: 'MANUAL' | 'AUTOMATIC' | 'HYBRID';
  privacyTier: 'USER_LOCAL' | 'INSTITUTION_SERVER' | 'PRIVATE_CLOUD' | 'EXTERNAL_SERVICE';
  configVersion?: string;
  datasetIds: string[];
  customGeneSets?: Array<{ id: string; source: string; name: string; genes: string[] }>;
  candidates?: any[];
  targets?: any[];
  availabilityRecords?: any[];
  comparabilityAssessments?: any;
  plan?: any;
  checkpoints?: Array<{
    checkpointId: string;
    stage: string;
    title: string;
    prompt: string;
    status: string;
    payload?: any;
    userFeedback?: any;
    createdAt: string;
    resolvedAt?: string | null;
  }>;
  feedbackHistory?: Array<{
    feedbackId: string;
    stage: string;
    rating: number;
    category: string;
    comment: string;
    createdAt: string;
  }>;
  executionSummary?: {
    totalDurationMs: number;
    skillsExecutedCount: number;
    primarySignificantGenes: number;
    enrichedPathwaysCount: number;
    completedAt: string;
  };
  results?: any;
  report?: any;
  executionLogs?: Array<{ timestamp: string; state: string; message: string; details?: any }>;
  createdAt: string;
  updatedAt: string;
}

export interface DatasetRecord {
  id: string;
  ownerId: string;
  comparisonId?: string;
  name: string;
  sourceType: string;
  sourceOrigin?: string;
  sensitivityTier: string;
  sha256: string;
  sizeBytes?: number;
  detectedFormat: string;
  detectedModality: string;
  speciesInfo?: { species: string; taxonId?: string | null; confidence: number };
  optimizationReport?: any;
  createdAt: string;
}
