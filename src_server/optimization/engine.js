import XLSX from 'xlsx';

const DEFAULT_ALIASES = {
  gene_symbol: ['gene', 'gene_symbol', 'gene_name', 'symbol', 'hgnc_symbol', 'feature', 'feature_name', 'gene_id', 'ensembl_id', 'protein', 'protein_id', 'metabolite'],
  cell_id: ['cell_id', 'barcode', 'cell', 'cell_barcode', 'obs_id'],
  sample_id: ['sample', 'sample_id', 'gsm', 'replicate', 'run_id'],
  group: ['group', 'condition', 'treatment', 'phenotype', 'cell_type', 'cluster', 'label', 'cohort', 'state', 'cell_line'],
  batch: ['batch', 'plate', 'lane', 'donor', 'patient', 'sequencing_run'],
  species: ['species', 'organism', 'taxon'],
  spatial_x: ['x', 'spatial_x', 'coord_x', 'pxl_col_in_fullres'],
  spatial_y: ['y', 'spatial_y', 'coord_y', 'pxl_row_in_fullres'],
};

function parseDelimitedText(text, delimiter) {
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0 && !l.trim().startsWith('#'));
  if (lines.length < 2) return { headers: [], rows: [] };

  const parseLine = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = parseLine(lines[0]);
  const rows = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseLine(lines[i]);
    if (cols.length === 1 && cols[0] === '') continue;
    rows.push(cols);
  }
  return { headers, rows };
}

function detectFormat(filename, buffer) {
  const lower = (filename || '').toLowerCase();

  // HDF5 / H5AD binary magic header: \x89HDF\r\n\x1a\n
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x48 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46
  ) {
    return lower.endsWith('.h5ad') ? 'H5AD' : 'HDF5';
  }
  // PNG magic
  if (buffer.length >= 24 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'MICROSCOPY_PNG';
  }
  // JPEG magic
  if (buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'MICROSCOPY_JPEG';
  }
  // TIFF magic (II* or MM*)
  if (
    buffer.length >= 4 &&
    ((buffer[0] === 0x49 && buffer[1] === 0x49 && buffer[2] === 0x2a) ||
      (buffer[0] === 0x4d && buffer[1] === 0x4d && buffer[3] === 0x2a))
  ) {
    return 'MICROSCOPY_TIFF';
  }

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) return 'XLSX';
  if (lower.endsWith('.tsv')) return 'TSV';
  if (lower.endsWith('.csv')) return 'CSV';
  if (lower.endsWith('.json')) return 'JSON';
  if (lower.endsWith('.fa') || lower.endsWith('.fasta') || lower.endsWith('.fna')) return 'FASTA';
  if (lower.endsWith('.h5ad')) return 'H5AD';
  if (lower.endsWith('.h5') || lower.endsWith('.hdf5')) return 'HDF5';

  const head = buffer.subarray(0, Math.min(2048, buffer.length)).toString('utf8').trimStart();
  if (head.startsWith('>')) return 'FASTA';
  if (head.startsWith('{') || head.startsWith('[')) return 'JSON';
  if (head.includes('\t') && head.split('\t').length > head.split(',').length) return 'TSV';
  if (head.includes(',')) return 'CSV';
  return 'TXT';
}

function parseFasta(text) {
  const sequences = [];
  let current = null;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('>')) {
      if (current) sequences.push(current);
      current = { header: line.slice(1).trim(), seq: '' };
    } else if (current) {
      current.seq += line.replace(/\s+/g, '');
    }
  }
  if (current) sequences.push(current);
  const lengths = sequences.map((s) => s.seq.length);
  const gcCount = sequences.reduce((acc, s) => acc + (s.seq.match(/[GCgc]/g)?.length || 0), 0);
  const totalBases = lengths.reduce((a, b) => a + b, 0);
  return {
    sequenceCount: sequences.length,
    totalBases,
    meanLength: sequences.length ? Math.round(totalBases / sequences.length) : 0,
    gcContentPct: totalBases ? Math.round((gcCount / totalBases) * 10000) / 100 : 0,
    sampleHeaders: sequences.slice(0, 10).map((s) => s.header),
  };
}

function parseImageHeader(format, buffer) {
  if (format === 'MICROSCOPY_PNG' && buffer.length >= 24) {
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    const bitDepth = buffer[24] || 8;
    return { width, height, aspectRatio: height ? Math.round((width / height) * 1000) / 1000 : null, bitDepth };
  }
  if (format === 'MICROSCOPY_JPEG') {
    let i = 2;
    while (i + 9 < buffer.length) {
      if (buffer[i] !== 0xff) break;
      const marker = buffer[i + 1];
      const len = buffer.readUInt16BE(i + 2);
      if (marker === 0xc0 || marker === 0xc2) {
        const height = buffer.readUInt16BE(i + 5);
        const width = buffer.readUInt16BE(i + 7);
        return { width, height, aspectRatio: height ? Math.round((width / height) * 1000) / 1000 : null };
      }
      i += 2 + len;
    }
  }
  return { width: null, height: null, aspectRatio: null };
}

function detectSpeciesFromGenes(geneNames) {
  const sample = geneNames.slice(0, 200).filter(Boolean);
  if (sample.length === 0) return { species: 'Unknown', taxonId: null, confidence: 0 };

  let ensemblHuman = 0;
  let ensemblMouse = 0;
  let humanUpper = 0;
  let mouseTitle = 0;

  for (const g of sample) {
    const clean = String(g).trim();
    if (/^ENSG\d+/.test(clean)) ensemblHuman += 1;
    else if (/^ENSMUSG\d+/.test(clean)) ensemblMouse += 1;
    else if (/^[A-Z][A-Z0-9-]{1,14}$/.test(clean) && !/^\d+$/.test(clean)) humanUpper += 1;
    else if (/^[A-Z][a-z][a-z0-9-]{1,14}$/.test(clean)) mouseTitle += 1;
  }

  const total = sample.length;
  if (ensemblHuman > ensemblMouse && ensemblHuman / total >= 0.4) {
    return { species: 'Homo sapiens', taxonId: 'NCBI:txid9606', confidence: 0.96 };
  }
  if (ensemblMouse > ensemblHuman && ensemblMouse / total >= 0.4) {
    return { species: 'Mus musculus', taxonId: 'NCBI:txid10090', confidence: 0.96 };
  }
  if (humanUpper / total >= 0.55) {
    return { species: 'Homo sapiens', taxonId: 'NCBI:txid9606', confidence: Math.min(0.95, humanUpper / total) };
  }
  if (mouseTitle / total >= 0.55) {
    return { species: 'Mus musculus', taxonId: 'NCBI:txid10090', confidence: Math.min(0.95, mouseTitle / total) };
  }
  return { species: 'Unknown (Manual Verification Needed)', taxonId: null, confidence: 0.3 };
}

function detectNumericScale(values) {
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length === 0) return { unit: 'unknown', isIntegerLike: false, hasNegatives: false, maxVal: 0 };

  let minVal = Infinity;
  let maxVal = -Infinity;
  let intCount = 0;
  let negCount = 0;
  let zeroCount = 0;

  for (const v of finite) {
    if (v < minVal) minVal = v;
    if (v > maxVal) maxVal = v;
    if (Math.abs(v - Math.round(v)) < 1e-6) intCount += 1;
    if (v < 0) negCount += 1;
    if (v === 0) zeroCount += 1;
  }

  const intFrac = intCount / finite.length;
  const zeroFrac = zeroCount / finite.length;

  let unit = 'unknown';
  if (negCount > 0) {
    unit = maxVal <= 15 && minVal >= -15 ? 'z_score_or_log_ratio' : 'signed_continuous';
  } else if (intFrac > 0.95 && maxVal >= 10) {
    unit = 'raw_counts';
  } else if (maxVal <= 25 && intFrac < 0.8) {
    unit = 'log_normalized';
  } else if (maxVal > 25 && intFrac < 0.95) {
    unit = 'cpm_tpm_fpkm';
  } else {
    unit = 'non_negative_counts';
  }

  return {
    unit,
    isIntegerLike: intFrac > 0.95,
    hasNegatives: negCount > 0,
    minVal: Math.round(minVal * 1000) / 1000,
    maxVal: Math.round(maxVal * 1000) / 1000,
    sparsityPct: Math.round(zeroFrac * 10000) / 100,
  };
}

function inferGroupFromSampleName(sampleName) {
  // E.g. Control_1 -> Control, IFN_Treated_3 -> IFN_Treated, Tumor-A-rep2 -> Tumor-A
  const cleaned = String(sampleName)
    .replace(/([_-]?(rep|replicate|sample|s|r)?\d+)$/i, '')
    .replace(/[_-]+$/, '');
  return cleaned || sampleName;
}

function mapColumnSemantics(headers, configAliases = DEFAULT_ALIASES) {
  const aliases = { ...DEFAULT_ALIASES, ...(configAliases || {}) };
  const mappings = [];
  const uncertainMappings = [];

  for (const col of headers) {
    const norm = String(col).trim().toLowerCase().replace(/[\s-]+/g, '_');
    let matchedConcept = null;
    let confidence = 0;
    let method = 'unmatched';

    for (const [concept, list] of Object.entries(aliases)) {
      if (list.includes(norm)) {
        matchedConcept = concept;
        confidence = 0.97;
        method = 'exact_dictionary_ontology';
        break;
      }
      if (list.some((alias) => norm.includes(alias) && alias.length >= 4)) {
        matchedConcept = concept;
        confidence = 0.72;
        method = 'substring_heuristic';
      }
    }

    mappings.push({
      originalColumn: col,
      canonicalConcept: matchedConcept || 'numeric_measurement_or_custom',
      confidence,
      method,
    });

    if (matchedConcept && confidence < 0.85) {
      uncertainMappings.push({
        originalColumn: col,
        proposedConcept: matchedConcept,
        confidence,
        alternatives: Object.keys(aliases).filter((k) => k !== matchedConcept).slice(0, 4),
        reason: `Column "${col}" matched "${matchedConcept}" via heuristic (${Math.round(confidence * 100)}% confidence); user confirmation recommended.`,
      });
    }
  }

  return { mappings, uncertainMappings };
}

/**
 * Full Data Optimization & Standardization Engine (§4)
 * Inspects raw buffer without mutating original bytes, extracts standardized
 * biological representation, runs modality-specific QC, and produces an Optimization Report.
 */
export function inspectAndOptimizeDataset({
  filename,
  buffer,
  sourceType = 'FILE_UPLOAD',
  userAnnotations = {},
  config = {},
}) {
  const detectedFormat = detectFormat(filename, buffer);
  const warnings = [];
  const missingInfo = [];
  const appliedStandardizations = [];
  const appliedTransformations = [];
  const configAliases = config?.semanticMapping?.aliases || DEFAULT_ALIASES;

  // Handle binary non-tabular formats honestly without silent coercion to CSV
  if (detectedFormat === 'H5AD' || detectedFormat === 'HDF5') {
    warnings.push(
      'Binary H5AD/HDF5 container detected and preserved immutably without CSV flattening. Full sparse-matrix AnnData extraction requires the self-hosted Python worker (Scanpy/AnnData) or pre-exported tabular matrix.'
    );
    return {
      detectedFormat,
      detectedModality: detectedFormat === 'H5AD' ? 'scrna_seq' : 'hdf5_container',
      speciesInfo: { species: userAnnotations.species || 'Unknown', taxonId: null, confidence: 0 },
      standardizedData: {
        orientation: 'h5ad_container',
        preservedAsImmutableBinary: true,
        genes: [],
        samples: [],
        groups: {},
        matrix: {},
      },
      optimizationReport: {
        originalFile: { filename, sizeBytes: buffer.length, sourceType },
        detectedFormat,
        detectedModality: detectedFormat === 'H5AD' ? 'scrna_seq' : 'hdf5_container',
        dimensions: { rows: null, columns: null, sizeBytes: buffer.length },
        identifiedSchema: { containerType: detectedFormat, sparsePreserved: true },
        appliedStandardizations: ['Validated HDF5/H5AD magic header; preserved raw container immutably.'],
        appliedTransformations: [],
        warnings,
        missingInfo: ['In-browser sparse HDF5 parsing unavailable on zero-build Node runtime; upload CSV/TSV/XLSX or run self-hosted Python AnnData worker.'],
        uncertainMappings: [],
        qcMetrics: { status: 'CONTAINER_VALIDATED_PARTIAL_QC' },
        requiresConfirmation: true,
      },
    };
  }

  if (detectedFormat.startsWith('MICROSCOPY_')) {
    const imgMeta = parseImageHeader(detectedFormat, buffer);
    return {
      detectedFormat,
      detectedModality: 'microscopy_image',
      speciesInfo: { species: userAnnotations.species || 'Unspecified', taxonId: null, confidence: 0 },
      standardizedData: {
        orientation: 'microscopy_image',
        imageMeta: imgMeta,
        genes: [],
        samples: [],
        groups: {},
        matrix: {},
      },
      optimizationReport: {
        originalFile: { filename, sizeBytes: buffer.length, sourceType },
        detectedFormat,
        detectedModality: 'microscopy_image',
        dimensions: imgMeta,
        identifiedSchema: { type: 'raster_microscopy_image', ...imgMeta },
        appliedStandardizations: ['Verified microscopy image header and extracted pixel dimensions.'],
        appliedTransformations: [],
        warnings: [
          'Basic image metadata extracted. Deep cellular segmentation (Cellpose/CellProfiler) requires GPU/CV container deployment.',
        ],
        missingInfo: ['Pixel-to-micron calibration scale (um/px) not embedded in image header.'],
        uncertainMappings: [],
        qcMetrics: { status: imgMeta.width && imgMeta.height ? 'PASS' : 'WARNING', ...imgMeta },
        requiresConfirmation: false,
      },
    };
  }

  if (detectedFormat === 'FASTA') {
    const fastaSummary = parseFasta(buffer.toString('utf8'));
    return {
      detectedFormat,
      detectedModality: 'sequence_fasta',
      speciesInfo: { species: userAnnotations.species || 'Unspecified', taxonId: null, confidence: 0 },
      standardizedData: {
        orientation: 'fasta_sequences',
        fastaSummary,
        genes: [],
        samples: [],
        groups: {},
        matrix: {},
      },
      optimizationReport: {
        originalFile: { filename, sizeBytes: buffer.length, sourceType },
        detectedFormat,
        detectedModality: 'sequence_fasta',
        dimensions: { sequenceCount: fastaSummary.sequenceCount, totalBases: fastaSummary.totalBases },
        identifiedSchema: { type: 'FASTA_sequences' },
        appliedStandardizations: ['Parsed FASTA headers and sequence lengths without modifying base calls.'],
        appliedTransformations: [],
        warnings: fastaSummary.sequenceCount === 0 ? ['No valid FASTA records found.'] : [],
        missingInfo: ['Expression abundance table not present in FASTA file; RNA-seq differential expression will be unavailable.'],
        uncertainMappings: [],
        qcMetrics: { status: fastaSummary.sequenceCount > 0 ? 'PASS' : 'FAIL', ...fastaSummary },
        requiresConfirmation: false,
      },
    };
  }

  // Tabular parsing: CSV, TSV, TXT, XLSX, JSON
  let headers = [];
  let rows = [];

  if (detectedFormat === 'XLSX') {
    const wb = XLSX.read(buffer, { type: 'buffer' });
    const firstSheet = wb.SheetNames[0];
    const sheet = wb.Sheets[firstSheet];
    const aoa = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    if (aoa.length >= 2) {
      headers = aoa[0].map((v) => String(v ?? '').trim());
      rows = aoa.slice(1).map((r) => headers.map((_, idx) => String(r[idx] ?? '').trim()));
    }
    appliedStandardizations.push(`Extracted first worksheet "${firstSheet}" from Excel workbook.`);
  } else if (detectedFormat === 'JSON') {
    const parsed = JSON.parse(buffer.toString('utf8'));
    const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed.data) ? parsed.data : [];
    if (arr.length > 0 && typeof arr[0] === 'object') {
      headers = Object.keys(arr[0]);
      rows = arr.map((item) => headers.map((h) => String(item[h] ?? '')));
    }
    appliedStandardizations.push('Parsed JSON array into structured tabular representation.');
  } else {
    const text = buffer.toString('utf8');
    const delimiter = detectedFormat === 'TSV' ? '\t' : ',';
    const parsed = parseDelimitedText(text, delimiter);
    headers = parsed.headers;
    rows = parsed.rows;
    appliedStandardizations.push(`Parsed ${detectedFormat} matrix (${rows.length} rows x ${headers.length} columns).`);
  }

  if (headers.length < 2 || rows.length === 0) {
    throw new Error('INVALID_DATASET: Tabular file must contain a header row and at least one data row with >= 2 columns.');
  }

  const { mappings, uncertainMappings } = mapColumnSemantics(headers, configAliases);
  const firstColConcept = mappings[0]?.canonicalConcept;
  const hasCellIdCol = mappings.some((m) => m.canonicalConcept === 'cell_id');
  const groupColIdx = mappings.findIndex((m) => m.canonicalConcept === 'group');
  const batchColIdx = mappings.findIndex((m) => m.canonicalConcept === 'batch');
  const hasSpatialX = mappings.some((m) => m.canonicalConcept === 'spatial_x');
  const hasSpatialY = mappings.some((m) => m.canonicalConcept === 'spatial_y');

  // Determine orientation: cells_x_genes (scRNA-seq) vs genes_x_samples (Bulk RNA-seq / Proteomics / Metabolomics)
  const isCellsByGenes = hasCellIdCol || (groupColIdx >= 0 && firstColConcept !== 'gene_symbol');

  let genes = [];
  let samples = [];
  let sampleGroups = {};
  let sampleBatches = {};
  let matrix = {}; // Canonical internal form: gene -> array of numbers aligned to `samples`
  let missingCount = 0;
  let totalNumericCells = 0;
  let duplicateIdCount = 0;
  const allNumericValues = [];

  if (isCellsByGenes) {
    // Rows are cells/observations, numeric columns are genes
    const metadataIndices = new Set(
      mappings
        .map((m, idx) => ({ m, idx }))
        .filter(({ m, idx }) => idx === 0 || ['cell_id', 'sample_id', 'group', 'batch', 'species', 'spatial_x', 'spatial_y'].includes(m.canonicalConcept))
        .map(({ idx }) => idx)
    );

    const geneIndices = [];
    for (let c = 0; c < headers.length; c += 1) {
      if (!metadataIndices.has(c)) {
        geneIndices.push(c);
      }
    }

    genes = geneIndices.map((c) => headers[c].trim());
    const seenCells = new Set();
    for (const g of genes) matrix[g] = [];

    for (let r = 0; r < rows.length; r += 1) {
      const row = rows[r];
      const cellId = String(row[0] || `Cell_${r + 1}`).trim();
      if (seenCells.has(cellId)) {
        duplicateIdCount += 1;
        continue;
      }
      seenCells.add(cellId);
      samples.push(cellId);
      const grp = groupColIdx >= 0 && row[groupColIdx] ? String(row[groupColIdx]).trim() : inferGroupFromSampleName(cellId);
      sampleGroups[cellId] = grp;
      if (batchColIdx >= 0 && row[batchColIdx]) {
        sampleBatches[cellId] = String(row[batchColIdx]).trim();
      }
      for (let gi = 0; gi < geneIndices.length; gi += 1) {
        const rawVal = row[geneIndices[gi]];
        totalNumericCells += 1;
        if (rawVal === '' || rawVal === undefined || rawVal === 'NA' || rawVal === 'NaN' || rawVal === 'null') {
          missingCount += 1;
          matrix[genes[gi]].push(NaN);
        } else {
          const num = Number(rawVal);
          if (Number.isFinite(num)) {
            matrix[genes[gi]].push(num);
            allNumericValues.push(num);
          } else {
            missingCount += 1;
            matrix[genes[gi]].push(NaN);
          }
        }
      }
    }
    appliedStandardizations.push('Detected cells-by-genes orientation (single-cell / observation matrix).');
  } else {
    // Rows are genes/features, columns 1..N are samples
    samples = headers.slice(1).map((h) => h.trim());
    for (const s of samples) {
      sampleGroups[s] = userAnnotations.sampleGroups?.[s] || inferGroupFromSampleName(s);
    }

    const seenGenes = new Set();
    for (let r = 0; r < rows.length; r += 1) {
      const row = rows[r];
      const rawGene = String(row[0] || '').trim();
      if (!rawGene) continue;
      if (seenGenes.has(rawGene)) {
        duplicateIdCount += 1;
        continue;
      }
      seenGenes.add(rawGene);
      genes.push(rawGene);
      const vals = [];
      for (let c = 1; c < headers.length; c += 1) {
        const rawVal = row[c];
        totalNumericCells += 1;
        if (rawVal === '' || rawVal === undefined || rawVal === 'NA' || rawVal === 'NaN' || rawVal === 'null') {
          missingCount += 1;
          vals.push(NaN);
        } else {
          const num = Number(rawVal);
          if (Number.isFinite(num)) {
            vals.push(num);
            allNumericValues.push(num);
          } else {
            missingCount += 1;
            vals.push(NaN);
          }
        }
      }
      matrix[rawGene] = vals;
    }
    appliedStandardizations.push('Detected genes-by-samples orientation (expression/abundance matrix).');
  }

  // Modality detection
  const lowerName = (filename || '').toLowerCase();
  let detectedModality = 'bulk_rnaseq';
  if (userAnnotations.modality) {
    detectedModality = userAnnotations.modality;
  } else if (hasSpatialX && hasSpatialY) {
    detectedModality = 'spatial_transcriptomics';
  } else if (lowerName.includes('proteo') || lowerName.includes('protein')) {
    detectedModality = 'proteomics';
  } else if (lowerName.includes('metab')) {
    detectedModality = 'metabolomics';
  } else if (isCellsByGenes || lowerName.includes('scrna') || lowerName.includes('pbmc') || lowerName.includes('single')) {
    detectedModality = 'scrna_seq';
  } else {
    detectedModality = 'bulk_rnaseq';
  }

  const speciesInfo = userAnnotations.species
    ? { species: userAnnotations.species, taxonId: userAnnotations.species === 'Homo sapiens' ? 'NCBI:txid9606' : null, confidence: 1.0 }
    : detectSpeciesFromGenes(genes);

  const unitInfo = detectNumericScale(allNumericValues);

  // Quality Control Metrics
  const groupCounts = {};
  for (const s of samples) {
    const g = sampleGroups[s] || 'Unassigned';
    groupCounts[g] = (groupCounts[g] || 0) + 1;
  }

  const sampleLibrarySizes = samples.map((s, idx) => {
    let sum = 0;
    let detected = 0;
    let mitoSum = 0;
    for (const g of genes) {
      const v = matrix[g][idx];
      if (Number.isFinite(v) && v > 0) {
        sum += v;
        detected += 1;
        if (/^MT-/i.test(g)) mitoSum += v;
      }
    }
    return {
      sampleId: s,
      group: sampleGroups[s],
      librarySize: Math.round(sum * 100) / 100,
      detectedFeatures: detected,
      mitoPct: sum > 0 ? Math.round((mitoSum / sum) * 10000) / 100 : 0,
    };
  });

  const allZeroGenes = genes.filter((g) => matrix[g].every((v) => !Number.isFinite(v) || v === 0));
  const missingRate = totalNumericCells > 0 ? missingCount / totalNumericCells : 0;

  if (duplicateIdCount > 0) {
    warnings.push(`Detected ${duplicateIdCount} duplicate identifier(s); first occurrence retained without altering original raw file.`);
    appliedTransformations.push(`Deduplicated ${duplicateIdCount} repeated feature/cell IDs in standardized view.`);
  }
  if (missingCount > 0) {
    warnings.push(`Detected ${missingCount} missing/non-numeric value(s) (${(missingRate * 100).toFixed(2)}%); values preserved as NaN without silent imputation.`);
  }
  if (allZeroGenes.length > 0) {
    warnings.push(`${allZeroGenes.length} feature(s) have zero expression across all observations.`);
  }
  if (unitInfo.hasNegatives && detectedModality === 'bulk_rnaseq') {
    warnings.push('Negative values detected; data appear pre-transformed (e.g., z-score or log-ratio) rather than raw counts.');
  }
  const minGroupSize = Math.min(...Object.values(groupCounts));
  if (detectedModality === 'bulk_rnaseq' && minGroupSize < 2) {
    warnings.push(`Underpowered design: at least one group has only ${minGroupSize} replicate. Parametric p-values will be withheld.`);
  }
  if (Object.keys(sampleBatches).length === 0) {
    missingInfo.push('Batch/donor annotation column not provided; batch-effect confounding cannot be ruled out automatically.');
  }
  if (speciesInfo.confidence < 0.7) {
    warnings.push('Species could not be determined with high confidence from gene symbols; confirm species before cross-dataset comparison.');
  }

  // Batch confounding check when batch column exists
  let batchConfounded = false;
  if (Object.keys(sampleBatches).length > 0) {
    const groupToBatches = {};
    for (const s of samples) {
      const grp = sampleGroups[s];
      const b = sampleBatches[s];
      if (!b) continue;
      if (!groupToBatches[grp]) groupToBatches[grp] = new Set();
      groupToBatches[grp].add(b);
    }
    const batchSets = Object.values(groupToBatches);
    if (batchSets.length >= 2) {
      const allBatches = new Set(Object.values(sampleBatches));
      const overlaps = Array.from(allBatches).filter((b) => batchSets.every((set) => set.has(b)));
      if (overlaps.length === 0) {
        batchConfounded = true;
        warnings.push('CRITICAL: Experimental groups appear completely confounded with batch labels (no shared batch across groups).');
      }
    }
  }

  const qcScore =
    missingRate > 0.2 || allZeroGenes.length === genes.length
      ? 'POOR'
      : warnings.length > 2 || batchConfounded
      ? 'FAIR_WITH_WARNINGS'
      : 'GOOD';

  const requiresConfirmation =
    uncertainMappings.length > 0 || speciesInfo.confidence < 0.7 || batchConfounded || minGroupSize < 2;

  return {
    detectedFormat,
    detectedModality,
    speciesInfo,
    standardizedData: {
      orientation: isCellsByGenes ? 'cells_x_genes' : 'genes_x_samples',
      genes,
      samples,
      sampleGroups,
      sampleBatches,
      groupCounts,
      unitInfo,
      matrix,
    },
    optimizationReport: {
      originalFile: { filename, sizeBytes: buffer.length, sourceType },
      detectedFormat,
      detectedModality,
      speciesInfo,
      dimensions: {
        features: genes.length,
        observations: samples.length,
        groups: Object.keys(groupCounts).length,
      },
      identifiedSchema: {
        orientation: isCellsByGenes ? 'cells_x_genes' : 'genes_x_samples',
        columns: mappings.slice(0, 30),
        unitDetection: unitInfo,
      },
      appliedStandardizations,
      appliedTransformations,
      warnings,
      missingInfo,
      uncertainMappings,
      qcMetrics: {
        qualityGrade: qcScore,
        missingValues: missingCount,
        missingRatePct: Math.round(missingRate * 10000) / 100,
        duplicateIds: duplicateIdCount,
        allZeroFeatures: allZeroGenes.length,
        groupCounts,
        batchConfounded,
        sampleLibrarySizes: sampleLibrarySizes.slice(0, 40),
      },
      requiresConfirmation,
    },
  };
}
