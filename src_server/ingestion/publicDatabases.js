import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { safeFetchBiologicalUrl } from './urlSecurity.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.resolve(__dirname, '../../tests/fixtures');

export const CONNECTOR_CATALOG = [
  {
    id: 'ncbi_geo',
    name: 'NCBI GEO (Gene Expression Omnibus)',
    status: 'LIVE_READ_ONLY',
    authRequired: false,
    description: 'Queries NCBI E-utilities for GSE series metadata (title, organism, sample count, platform summary).',
    exampleQuery: 'GSE157994',
  },
  {
    id: 'uniprot',
    name: 'UniProtKB REST API',
    status: 'LIVE_READ_ONLY',
    authRequired: false,
    description: 'Retrieves reviewed human/mouse protein accessions, functional annotations, and subcellular locations.',
    exampleQuery: 'ISG15',
  },
  {
    id: 'ensembl',
    name: 'Ensembl REST API',
    status: 'LIVE_READ_ONLY',
    authRequired: false,
    description: 'Resolves HGNC/MGI gene symbols to Ensembl stable IDs, chromosome coordinates, and biotypes.',
    exampleQuery: 'STAT1',
  },
  {
    id: 'reactome',
    name: 'Reactome Content Service',
    status: 'LIVE_READ_ONLY',
    authRequired: false,
    description: 'Fetches biological pathway summaries and reaction hierarchies for curated Reactome IDs.',
    exampleQuery: 'R-HSA-913531',
  },
  {
    id: 'ncbi_pubmed',
    name: 'NCBI PubMed Literature E-utilities',
    status: 'LIVE_READ_ONLY',
    authRequired: false,
    description: 'Searches peer-reviewed biomedical literature and returns traceable PMIDs, titles, journals, and years.',
    exampleQuery: 'ISG15 interferon response',
  },
  {
    id: 'sra_ena',
    name: 'NCBI SRA / EMBL-EBI ENA',
    status: 'ADAPTER_ONLY',
    authRequired: false,
    description: 'Raw FASTQ/BAM sequencing archives require bulk download workers (self-hosted Docker/HPC adapter).',
    exampleQuery: 'SRP282491',
  },
  {
    id: 'expression_atlas',
    name: 'EMBL-EBI Expression Atlas',
    status: 'ADAPTER_ONLY',
    authRequired: false,
    description: 'Baseline and differential atlas connector template; bulk expression download enabled in self-hosted Python worker.',
    exampleQuery: 'E-MTAB-5214',
  },
];

export const BUILTIN_BENCHMARKS = [
  {
    id: 'tumor_drug_response',
    name: 'Clinical Oncology Bulk RNA-seq: Drug-Treated vs Untreated Tumor Cells (Human, n=4/group)',
    filename: 'tumor_drug_response.csv',
    modality: 'bulk_rnaseq',
    species: 'Homo sapiens',
    description:
      'Clinical translational 44-gene tumor drug-response matrix (4 Untreated vs 4 DrugTreated replicates) capturing cell-cycle arrest (MKI67/TOP2A/CDK1), p53/apoptosis activation (CASP3/BAX/CDKN1A), ABC drug-efflux resistance (ABCB1/ABCG2/ABCC1), and stable housekeeping controls.',
    sourceProvenance: 'UCCA Clinical Oncology Reference Benchmark v1.0',
  },
  {
    id: 'bulk_interferon_response',
    name: 'Bulk RNA-seq: Interferon-Stimulated vs Control (Human, n=4/group)',
    filename: 'bulk_interferon_response.csv',
    modality: 'bulk_rnaseq',
    species: 'Homo sapiens',
    description:
      'Reference 40-gene bulk RNA-seq count matrix (4 Control vs 4 IFN-treated replicates) with verified ISG upregulation, cell-cycle downregulation, and stable housekeeping controls.',
    sourceProvenance: 'UCCA Reference Scientific Benchmark Suite v1.0',
  },
  {
    id: 'scrna_pbmc_subset',
    name: 'scRNA-seq: Human PBMC 3-Lineage Subset (24 Single Cells, 3 Clusters)',
    filename: 'scrna_pbmc_subset.csv',
    modality: 'scrna_seq',
    species: 'Homo sapiens',
    description:
      'Single-cell count matrix across 3 anonymous clusters (Cluster_A, Cluster_B, Cluster_C) expressing canonical T cell (CD3D/IL7R), B cell (MS4A1/CD79A), and Monocyte (LYZ/S100A8/CD14) markers.',
    sourceProvenance: 'UCCA Reference Scientific Benchmark Suite v1.0',
  },
  {
    id: 'mouse_orthology_mismatch',
    name: 'Cross-Species Test: Mus musculus Bulk Counts (Orthology Conflict Case)',
    filename: 'mouse_orthology_mismatch.csv',
    modality: 'bulk_rnaseq',
    species: 'Mus musculus',
    description:
      'Mouse interferon-response count table designed to validate cross-species comparability warnings when combined with human datasets.',
    sourceProvenance: 'UCCA Reference Scientific Benchmark Suite v1.0',
  },
];

export function loadBuiltinBenchmark(benchmarkId) {
  const meta = BUILTIN_BENCHMARKS.find((b) => b.id === benchmarkId);
  if (!meta) return null;
  const fullPath = path.join(FIXTURES_DIR, meta.filename);
  if (!fs.existsSync(fullPath)) return null;
  const buffer = fs.readFileSync(fullPath);
  return { meta, buffer };
}

export async function queryPublicDatabase(connectorId, query) {
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) {
    throw new Error('Query string is required.');
  }

  if (connectorId === 'ncbi_geo') {
    const searchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=gds&term=${encodeURIComponent(
      cleanQuery
    )}[ACCN]+OR+${encodeURIComponent(cleanQuery)}&retmax=5&retmode=json`;
    const searchRes = await safeFetchBiologicalUrl(searchUrl, { timeoutMs: 8000 });
    const searchJson = JSON.parse(searchRes.buffer.toString('utf8'));
    const ids = searchJson?.esearchresult?.idlist || [];
    if (ids.length === 0) {
      return { connectorId, query: cleanQuery, records: [], provenance: searchUrl };
    }
    const sumUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=gds&id=${ids.join(',')}&retmode=json`;
    const sumRes = await safeFetchBiologicalUrl(sumUrl, { timeoutMs: 8000 });
    const sumJson = JSON.parse(sumRes.buffer.toString('utf8'));
    const records = ids.map((id) => {
      const item = sumJson?.result?.[id] || {};
      return {
        uid: id,
        accession: item.accession || cleanQuery,
        title: item.title || 'Untitled GEO Entry',
        summary: item.summary || '',
        taxon: item.taxon || 'Unknown',
        nSamples: Number(item.n_samples || 0),
        gdsType: item.gdstype || 'Expression profiling',
        sourceUrl: `https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=${encodeURIComponent(item.accession || cleanQuery)}`,
      };
    });
    return { connectorId, query: cleanQuery, records, provenance: sumUrl };
  }

  if (connectorId === 'uniprot') {
    const url = `https://rest.uniprot.org/uniprotkb/search?query=gene_exact:${encodeURIComponent(
      cleanQuery
    )}+AND+organism_id:9606+AND+reviewed:true&format=json&size=3`;
    const res = await safeFetchBiologicalUrl(url, { timeoutMs: 8000 });
    const json = JSON.parse(res.buffer.toString('utf8'));
    const records = (json.results || []).map((entry) => ({
      accession: entry.primaryAccession,
      proteinName: entry.proteinDescription?.recommendedName?.fullName?.value || entry.uniProtkbId,
      geneSymbol: entry.genes?.[0]?.geneName?.value || cleanQuery,
      organism: entry.organism?.scientificName || 'Homo sapiens',
      sequenceLength: entry.sequence?.length || null,
      functionSummary:
        entry.comments?.find((c) => c.commentType === 'FUNCTION')?.texts?.[0]?.value ||
        'Reviewed UniProt entry; see accession for detailed functional notes.',
      sourceUrl: `https://www.uniprot.org/uniprotkb/${entry.primaryAccession}`,
    }));
    return { connectorId, query: cleanQuery, records, provenance: url };
  }

  if (connectorId === 'ensembl') {
    const url = `https://rest.ensembl.org/lookup/symbol/homo_sapiens/${encodeURIComponent(
      cleanQuery
    )}?content-type=application/json`;
    const res = await safeFetchBiologicalUrl(url, { timeoutMs: 8000 });
    const item = JSON.parse(res.buffer.toString('utf8'));
    return {
      connectorId,
      query: cleanQuery,
      records: [
        {
          ensemblId: item.id,
          displayName: item.display_name,
          species: item.species,
          biotype: item.biotype,
          chromosome: item.seq_region_name,
          start: item.start,
          end: item.end,
          description: item.description,
          sourceUrl: `https://www.ensembl.org/Homo_sapiens/Gene/Summary?g=${item.id}`,
        },
      ],
      provenance: url,
    };
  }

  if (connectorId === 'reactome') {
    const url = `https://reactome.org/ContentService/data/query/${encodeURIComponent(cleanQuery)}`;
    const res = await safeFetchBiologicalUrl(url, { timeoutMs: 8000 });
    const item = JSON.parse(res.buffer.toString('utf8'));
    return {
      connectorId,
      query: cleanQuery,
      records: [
        {
          stId: item.stId || cleanQuery,
          displayName: item.displayName || cleanQuery,
          speciesName: item.speciesName || 'Homo sapiens',
          schemaClass: item.schemaClass || 'Pathway',
          summary: item.summation?.[0]?.text || '',
          sourceUrl: `https://reactome.org/content/detail/${item.stId || cleanQuery}`,
        },
      ],
      provenance: url,
    };
  }

  if (connectorId === 'ncbi_pubmed') {
    const searchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(
      cleanQuery
    )}&retmax=5&sort=relevance&retmode=json`;
    const searchRes = await safeFetchBiologicalUrl(searchUrl, { timeoutMs: 8000 });
    const searchJson = JSON.parse(searchRes.buffer.toString('utf8'));
    const ids = searchJson?.esearchresult?.idlist || [];
    if (ids.length === 0) {
      return { connectorId, query: cleanQuery, records: [], provenance: searchUrl };
    }
    const sumUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${ids.join(',')}&retmode=json`;
    const sumRes = await safeFetchBiologicalUrl(sumUrl, { timeoutMs: 8000 });
    const sumJson = JSON.parse(sumRes.buffer.toString('utf8'));
    const records = ids.map((pmid) => {
      const p = sumJson?.result?.[pmid] || {};
      return {
        pmid,
        title: p.title || 'PubMed Record',
        journal: p.fulljournalname || p.source || '',
        pubDate: p.pubdate || '',
        authors: (p.authors || []).slice(0, 3).map((a) => a.name),
        sourceUrl: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
      };
    });
    return { connectorId, query: cleanQuery, records, provenance: sumUrl };
  }

  return {
    connectorId,
    query: cleanQuery,
    status: 'ADAPTER_ONLY',
    records: [],
    message: `Connector "${connectorId}" is implemented as a self-hosted bulk adapter and requires worker-level download configuration.`,
  };
}
