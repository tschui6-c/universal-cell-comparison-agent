import os from 'node:os';

/**
 * Provider-Independent Compute Router
 * Implements Compute Provider Interface across:
 * 1. Local / Cloud Run CPU (ACTIVE)
 * 2. Institution Server Adapter (PENDING EXTERNAL CONFIGURATION)
 * 3. External Cloud GPU Adapter (~USD 100 budget cap; PENDING EXTERNAL CONFIGURATION)
 */

class BaseComputeProvider {
  constructor(id, name, tier) {
    this.id = id;
    this.name = name;
    this.tier = tier;
  }

  getStatus() {
    throw new Error('Not implemented');
  }

  async execute(_taskFn, _options) {
    throw new Error('Not implemented');
  }
}

export class LocalCPUProvider extends BaseComputeProvider {
  constructor() {
    super('local_cpu', 'Local / Cloud Run CPU Worker', 'CPU');
    this.activeJobs = new Map();
  }

  getStatus() {
    const cpus = os.cpus() || [];
    const totalMemMb = Math.round(os.totalmem() / (1024 * 1024));
    const freeMemMb = Math.round(os.freemem() / (1024 * 1024));
    return {
      id: this.id,
      name: this.name,
      type: 'CPU',
      status: 'ACTIVE',
      gpuAvailable: false,
      cpuCores: cpus.length || 1,
      cpuModel: cpus[0]?.model || 'Virtual CPU',
      totalMemoryMb: totalMemMb,
      freeMemoryMb: freeMemMb,
      activeJobCount: this.activeJobs.size,
      estimatedCostPerHourUsd: 0,
    };
  }

  cancelJob(jobId) {
    const job = this.activeJobs.get(jobId);
    if (job) {
      job.cancelled = true;
      return true;
    }
    return false;
  }

  async execute(jobId, taskFn, { timeoutMs = 30000 } = {}) {
    const memBefore = process.memoryUsage().rss;
    const startMs = Date.now();
    const state = { cancelled: false };
    this.activeJobs.set(jobId, state);

    try {
      const result = await Promise.race([
        Promise.resolve().then(() => taskFn(() => state.cancelled)),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error(`Compute job ${jobId} exceeded timeout (${timeoutMs}ms)`)), timeoutMs)
        ),
      ]);
      if (state.cancelled) {
        throw new Error(`Compute job ${jobId} cancelled by user`);
      }
      const durationMs = Date.now() - startMs;
      const memAfter = process.memoryUsage().rss;
      return {
        result,
        telemetry: {
          providerId: this.id,
          durationMs,
          memoryDeltaMb: Math.round(((memAfter - memBefore) / (1024 * 1024)) * 100) / 100,
          cpuCoresAvailable: (os.cpus() || []).length || 1,
          gpuUsed: false,
          estimatedCostUsd: 0,
        },
      };
    } finally {
      this.activeJobs.delete(jobId);
    }
  }
}

export class ExternalGPUCloudProvider extends BaseComputeProvider {
  constructor() {
    super('external_gpu_cloud', 'External GPU Cloud Provider (Provider-Independent Adapter)', 'GPU');
    this.budgetCapUsd = Number(process.env.UCCA_GPU_BUDGET_CAP_USD || 100);
    this.spentUsd = 0;
  }

  isConfigured() {
    return Boolean(
      process.env.UCCA_GPU_ENABLED === 'true' &&
        process.env.UCCA_GPU_PROVIDER &&
        process.env.UCCA_GPU_API_ENDPOINT &&
        process.env.UCCA_GPU_API_KEY
    );
  }

  getStatus() {
    const configured = this.isConfigured();
    return {
      id: this.id,
      name: this.name,
      type: 'GPU',
      status: configured ? 'CONFIGURED_UNVERIFIED' : 'PENDING_EXTERNAL_CONFIGURATION',
      gpuAvailable: configured,
      provider: process.env.UCCA_GPU_PROVIDER || 'Unconfirmed (awaiting provider selection)',
      gpuSku: process.env.UCCA_GPU_SKU || 'Unconfirmed',
      budgetCapUsd: this.budgetCapUsd,
      spentUsd: this.spentUsd,
      remainingBudgetUsd: Math.max(0, this.budgetCapUsd - this.spentUsd),
      requiredEnvVars: [
        'UCCA_GPU_ENABLED=true',
        'UCCA_GPU_PROVIDER',
        'UCCA_GPU_API_ENDPOINT',
        'UCCA_GPU_API_KEY',
        'UCCA_GPU_SKU',
        'UCCA_GPU_HOURLY_USD',
      ],
      intendedWorkloads: [
        'Deep microscopy cell segmentation (Cellpose / StarDist)',
        'Large-scale scRNA-seq foundation embeddings (>100,000 cells)',
        'High-resolution spatial transcriptomics tensor analysis',
      ],
    };
  }

  async execute() {
    throw new Error(
      'External GPU Cloud Provider is PENDING_EXTERNAL_CONFIGURATION. Standard RNA-seq/pathway tasks execute on CPU.'
    );
  }
}

export class InstitutionServerProvider extends BaseComputeProvider {
  constructor() {
    super('institution_server', 'Institution HPC / Slurm / Local Server Adapter', 'HYBRID_ONPREM');
  }

  getStatus() {
    const configured = Boolean(process.env.UCCA_INSTITUTION_HOST && process.env.UCCA_INSTITUTION_TOKEN);
    return {
      id: this.id,
      name: this.name,
      type: 'INSTITUTION_SERVER',
      status: configured ? 'CONFIGURED' : 'PENDING_EXTERNAL_CONFIGURATION',
      requiredEnvVars: ['UCCA_INSTITUTION_HOST', 'UCCA_INSTITUTION_TOKEN', 'UCCA_INSTITUTION_QUEUE'],
    };
  }
}

export class ComputeRouter {
  constructor() {
    this.localCpu = new LocalCPUProvider();
    this.gpuCloud = new ExternalGPUCloudProvider();
    this.institution = new InstitutionServerProvider();
  }

  getInventory() {
    return {
      activeDefault: 'local_cpu',
      providers: [this.localCpu.getStatus(), this.gpuCloud.getStatus(), this.institution.getStatus()],
      routingPolicy:
        'CPU handles parsing, QC, Bulk RNA-seq, standard scRNA-seq (<100k cells), and pathway enrichment. GPU is reserved exclusively for vision segmentation or large deep-learning embeddings.',
    };
  }

  selectProvider({ skillComputeProfile, datasetRowCount = 0, modality = 'bulk_rnaseq' }) {
    const requiresGpu = Boolean(skillComputeProfile?.requiresGpu);
    const largeScale = datasetRowCount > 100000 || modality === 'microscopy_segmentation';

    if (requiresGpu || largeScale) {
      if (this.gpuCloud.isConfigured()) {
        return {
          provider: this.gpuCloud,
          targetId: 'external_gpu_cloud',
          rationale: 'Workload requires GPU acceleration and External GPU provider is configured.',
        };
      }
      if (requiresGpu) {
        return {
          provider: null,
          targetId: 'gpu_unavailable',
          rationale:
            'Skill strictly requires GPU acceleration, but External GPU Cloud Provider is PENDING_EXTERNAL_CONFIGURATION.',
        };
      }
    }

    return {
      provider: this.localCpu,
      targetId: 'local_cpu',
      rationale: 'Statistical and transcriptomic workload executes efficiently on CPU without GPU overhead.',
    };
  }

  cancelJob(jobId) {
    return this.localCpu.cancelJob(jobId);
  }
}

export const computeRouter = new ComputeRouter();
