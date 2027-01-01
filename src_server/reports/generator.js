/**
 * 16-Section Reproducible Scientific Comparison Report Generator (§13)
 * Strictly labels every conclusion by Epistemic Tier:
 *   - DIRECT_OBSERVATION
 *   - STATISTICAL_RESULT
 *   - DATABASE_ANNOTATION
 *   - LITERATURE_EVIDENCE
 *   - AI_HYPOTHESIS
 */
export function generateComparisonReport({
  comparison,
  datasets,
  plan,
  executionResults,
  configVersionTag = 'v1.0.0',
}) {
  const deResults = executionResults.differentialExpression || [];
  const primaryDe = deResults[0] || null;
  const pathwayRes = executionResults.pathwayEnrichment || null;
  const functionalRes = executionResults.functionalComparison || null;
  const metabolicRes = executionResults.metabolicComparison || null;
  const tfRes = executionResults.tfRegulonActivity || null;
  const commRes = executionResults.cellCellCommunication || null;
  const cycleRes = executionResults.cellCycleScoring || null;
  const stateRes = executionResults.cellStateAssessment || null;
  const coexpRes = executionResults.coexpressionHubNetwork || null;
  const enrichmentMeta = executionResults.proteinAndLiterature || { uniprotAnnotations: [], literatureCitations: [] };

  const observations = [];
  const statisticalFindings = [];
  const databaseAnnotations = [];
  const literatureEvidence = enrichmentMeta.literatureCitations || [];
  const hypotheses = [];
  const limitations = [];

  // 1. Direct observations
  for (const ds of datasets) {
    const dim = ds.optimizationReport?.dimensions || {};
    observations.push({
      epistemicTier: 'DIRECT_OBSERVATION',
      sourceDatasetId: ds.id,
      statement: `Dataset "${ds.name}" (${ds.detectedFormat}, ${ds.detectedModality}, SHA-256 ${ds.sha256.slice(0, 12)}...) contains ${dim.features ?? 'N/A'} features across ${dim.observations ?? 'N/A'} observations in ${dim.groups ?? 'N/A'} group(s).`,
    });
  }

  // 2. Statistical findings (strictly traceable to real computed numbers)
  if (primaryDe) {
    statisticalFindings.push({
      epistemicTier: primaryDe.epistemicTier,
      method: primaryDe.method,
      comparisonPair: primaryDe.comparisonPair,
      statement: `Tested ${primaryDe.summary.totalGenesTested} shared genes between ${primaryDe.queryLabel} and ${primaryDe.referenceLabel}: ${primaryDe.summary.significantUp} significantly upregulated and ${primaryDe.summary.significantDown} significantly downregulated (FDR <= ${primaryDe.summary.fdrThreshold}, |log2FC| >= ${primaryDe.summary.log2FcThreshold}).`,
      topUpGenes: primaryDe.summary.topUpGenes,
      topDownGenes: primaryDe.summary.topDownGenes,
    });
    for (const a of primaryDe.assumptions || []) {
      if (a.includes('WARNING')) limitations.push(a);
    }
  }

  if (pathwayRes) {
    const topPws = (pathwayRes.pathways || []).filter((p) => p.significant).slice(0, 6);
    if (topPws.length > 0) {
      statisticalFindings.push({
        epistemicTier: 'STATISTICAL_RESULT',
        method: pathwayRes.method,
        statement: `MSigDB Hallmark 50 + GO/Reactome + Custom GMT enrichment identified ${pathwayRes.enrichedCount} significant gene set(s) (universe M=${pathwayRes.universeSizeM}): ${topPws
          .map((p) => `${p.name} [${p.pathwayId}, NES=${p.nes ?? p.enrichmentScore}, ORA-FDR=${p.fdr?.toExponential(2) ?? 'N/A'}]`)
          .join('; ')}.`,
      });
    } else {
      limitations.push('No MSigDB Hallmark / GO / Reactome / custom GMT gene sets crossed significance thresholds for the current gene universe.');
    }
  }

  if (tfRes?.regulators?.length) {
    const topTfs = tfRes.regulators.filter((r) => r.significant).slice(0, 4);
    if (topTfs.length > 0) {
      statisticalFindings.push({
        epistemicTier: 'STATISTICAL_RESULT',
        method: tfRes.method,
        statement: `Upstream TF Regulon inference detected ${topTfs.length} significantly modulated master regulator(s): ${topTfs
          .map((t) => `${t.tf} (activity=${t.activityScore}, FDR=${t.fdr?.toExponential(2)}, ${t.direction})`)
          .join('; ')}.`,
      });
    }
  }

  if (commRes?.interactions?.length) {
    const topComm = commRes.interactions.slice(0, 3);
    statisticalFindings.push({
      epistemicTier: 'STATISTICAL_RESULT',
      method: commRes.method,
      statement: `Ligand-Receptor communication detected ${commRes.detectedInteractionsCount} directed signaling edge(s) across ${commRes.testedPairsCount} tested pairs; top axis: ${topComm
        .map((c) => `${c.senderLabel} [${c.ligand}] -> ${c.receiverLabel} [${c.receptor}] (score=${c.communicationScore}, p=${c.pValue.toFixed(3)})`)
        .join('; ')}.`,
    });
  }

  if (cycleRes?.confoundingAlert) {
    limitations.push(cycleRes.confoundingMessage);
  }

  if (coexpRes?.hubGenes?.length) {
    const topHubs = coexpRes.hubGenes.slice(0, 5);
    statisticalFindings.push({
      epistemicTier: 'STATISTICAL_RESULT',
      method: coexpRes.method,
      statement: `Database-agnostic Spearman co-expression network discovered ${coexpRes.moduleCount} module(s) and ${coexpRes.edgeCount} significant edge(s); top Hub genes: ${topHubs
        .map((h) => `${h.gene} (kTotal=${h.weightedCentrality}, deg=${h.degree}, ${h.moduleId})`)
        .join(', ')}.`,
    });
  }

  // 3. Database annotations (Cell Ontology + UniProt)
  for (const t of comparison.targets || []) {
    if (t.ontologyId) {
      databaseAnnotations.push({
        epistemicTier: 'DATABASE_ANNOTATION',
        accession: t.ontologyId,
        statement: `Target "${t.label}" (${t.entityLevel}) annotated with ontology term ${t.ontologyId} (${t.species}).`,
      });
    }
  }
  for (const up of enrichmentMeta.uniprotAnnotations || []) {
    databaseAnnotations.push({
      epistemicTier: 'DATABASE_ANNOTATION',
      accession: up.accession,
      statement: `UniProt ${up.accession} (${up.geneSymbol}): ${up.proteinName} — ${up.functionSummary}`,
      sourceUrl: up.sourceUrl,
    });
  }

  // 4. Clearly labeled indirect hypotheses
  if (functionalRes?.modules) {
    for (const mod of functionalRes.modules) {
      if (mod.status === 'COMPUTED_INDIRECT_PROXY' && mod.meanLog2FC !== null && Math.abs(mod.meanLog2FC) >= 0.4) {
        hypotheses.push({
          epistemicTier: 'AI_HYPOTHESIS',
          statement: `${mod.prediction} (mean log2FC = ${mod.meanLog2FC} across ${mod.matchedGeneCount} markers). Requires direct wet-lab functional confirmation.`,
        });
      }
    }
  }
  if (stateRes?.states) {
    for (const st of stateRes.states.filter((x) => x.significant)) {
      hypotheses.push({
        epistemicTier: 'AI_HYPOTHESIS',
        statement: `Cell State "${st.name}" is ${st.direction} (delta z=${st.deltaScore}, rank-AUC ${st.refRankAuc} -> ${st.queryRankAuc}, FDR=${st.fdr?.toExponential(2)}).`,
      });
    }
  }

  // 5. Collect comparability, QC, and unavailable-skill limitations
  for (const dim of plan.comparability?.dimensions || []) {
    if (dim.classification !== 'DIRECTLY_COMPARABLE') {
      limitations.push(
        `Comparability (${dim.dimension}): ${dim.classification} — ${[...dim.biologicalFactors, ...dim.technicalFactors].join(' ')}`
      );
    }
  }
  for (const ds of datasets) {
    for (const w of ds.optimizationReport?.warnings || []) {
      limitations.push(`QC [${ds.name}]: ${w}`);
    }
  }
  for (const sk of plan.skillAssignments || []) {
    if (sk.selectionStatus !== 'SELECTED') {
      limitations.push(`Skill unavailable/skipped [${sk.skillName}]: ${sk.rationale}`);
    }
  }

  return {
    reportId: `rep_${comparison.id}_${Date.now().toString(36)}`,
    generatedAt: new Date().toISOString(),
    sections: {
      '1_researchObjective': {
        title: '1. Research Objective',
        objective: comparison.researchObjective,
        comparisonTitle: comparison.title,
      },
      '2_comparisonTargets': {
        title: '2. Comparison Targets',
        selectionMode: comparison.selectionMode,
        targets: comparison.targets || [],
      },
      '3_datasetInformation': {
        title: '3. Dataset Information',
        datasets: datasets.map((d) => ({
          id: d.id,
          name: d.name,
          format: d.detectedFormat,
          modality: d.detectedModality,
          species: d.speciesInfo?.species || 'Unknown',
          dimensions: d.optimizationReport?.dimensions,
          sensitivityTier: d.sensitivityTier,
          sha256: d.sha256,
        })),
      },
      '4_dataSource': {
        title: '4. Data Source & Origin Provenance',
        sources: datasets.map((d) => ({
          datasetId: d.id,
          name: d.name,
          sourceType: d.sourceType,
          sourceOrigin: d.sourceOrigin || 'User Upload',
          ingestedAt: d.createdAt,
        })),
      },
      '5_dataOptimizationSummary': {
        title: '5. Data Optimization & Standardization Summary',
        reports: datasets.map((d) => ({
          datasetId: d.id,
          name: d.name,
          standardizations: d.optimizationReport?.appliedStandardizations || [],
          transformations: d.optimizationReport?.appliedTransformations || [],
          unitDetection: d.optimizationReport?.identifiedSchema?.unitDetection || null,
        })),
      },
      '6_qualityControl': {
        title: '6. Quality Control Assessment',
        qcByDataset: datasets.map((d) => ({
          datasetId: d.id,
          name: d.name,
          qcMetrics: d.optimizationReport?.qcMetrics || {},
          warnings: d.optimizationReport?.warnings || [],
        })),
      },
      '7_cellIdentification': {
        title: '7. Cell Identification & Confirmation Evidence',
        candidates: comparison.candidates || [],
        confirmedTargets: comparison.targets || [],
      },
      '8_comparabilityAssessment': {
        title: '8. Comparability Assessment',
        overallClassification: plan.comparability?.overallClassification,
        sharedGeneCount: plan.comparability?.sharedGeneCount,
        geneOverlapPct: plan.comparability?.geneOverlapPct,
        dimensions: plan.comparability?.dimensions || [],
      },
      '9_selectedAnalysisSkills': {
        title: '9. Selected & Unavailable Analysis Skills',
        skillAssignments: plan.skillAssignments || [],
      },
      '10_toolsAndVersions': {
        title: '10. Tools, Software & Versions',
        platformVersion: 'UCCA v1.1.0',
        configVersion: configVersionTag,
        tools: (plan.skillAssignments || [])
          .filter((s) => s.selectionStatus === 'SELECTED')
          .map((s) => ({ skill: s.skillName, version: s.version, tools: s.selectedTools })),
      },
      '11_computationalParameters': {
        title: '11. Computational Parameters & Execution Environment',
        parameters: plan.parameters,
        computeTelemetry: executionResults.telemetry || [],
        privacyTier: comparison.privacyTier,
      },
      '12_statisticalResults': {
        title: '12. Statistical Results',
        differentialExpression: deResults,
        pathwayEnrichment: pathwayRes,
        metabolicComparison: metabolicRes,
        tfRegulonActivity: tfRes,
        cellCellCommunication: commRes,
        cellCycleScoring: cycleRes,
        cellStateAssessment: stateRes,
        coexpressionHubNetwork: coexpRes,
      },
      '13_biologicalInterpretation': {
        title: '13. Evidence-Tiered Biological Interpretation',
        epistemicLegend: {
          DIRECT_OBSERVATION: 'Measured directly from uploaded dataset without inferential modeling.',
          STATISTICAL_RESULT: 'Computed via deterministic statistical hypothesis test and FDR correction.',
          DATABASE_ANNOTATION: 'Retrieved from structured biological ontology or protein database.',
          LITERATURE_EVIDENCE: 'Traceable to peer-reviewed scientific publication (PMID).',
          AI_HYPOTHESIS: 'Indirect functional prediction or hypothesis requiring experimental confirmation.',
        },
        directObservations: observations,
        statisticalFindings,
        databaseAnnotations,
        functionalProxyHypotheses: hypotheses,
        functionalModules: functionalRes,
        deepThinking: executionResults.deepThinking || null,
      },
      '14_literatureEvidence': {
        title: '14. Literature & External Knowledge Evidence',
        citations: literatureEvidence,
        uniprotAnnotations: enrichmentMeta.uniprotAnnotations || [],
      },
      '15_limitations': {
        title: '15. Scientific Limitations & Caveats',
        items: limitations.length > 0 ? limitations : ['No major comparability or QC warnings raised; validate key targets independently.'],
      },
      '16_reproducibilityInformation': {
        title: '16. Reproducibility & Audit Bundle',
        comparisonId: comparison.id,
        planId: plan.planId,
        configVersion: configVersionTag,
        datasetChecksums: datasets.map((d) => ({ datasetId: d.id, name: d.name, sha256: d.sha256 })),
        checkpointsResolved: (comparison.checkpoints || []).map((c) => ({
          checkpointId: c.checkpointId,
          stage: c.stage,
          status: c.status,
          resolvedAt: c.resolvedAt,
        })),
        deterministicExecution: true,
      },
    },
  };
}

export function exportDifferentialExpressionCsv(report) {
  const primary = report?.sections?.['12_statisticalResults']?.differentialExpression?.[0];
  if (!primary?.genes?.length) {
    return 'gene,log2FoldChange,pValue,fdr,direction\n';
  }
  const header = 'gene,meanRefLog2,meanQueryLog2,log2FoldChange,pValue,fdr,looStability,direction';
  const rows = primary.genes.map((g) =>
    [
      g.gene,
      g.meanRefLog2Cpm ?? '',
      g.meanQueryLog2Cpm ?? '',
      g.log2FoldChange ?? '',
      g.pValue ?? '',
      g.fdr ?? '',
      g.looStability ?? '',
      g.direction ?? '',
    ].join(',')
  );
  return [header, ...rows].join('\n') + '\n';
}
