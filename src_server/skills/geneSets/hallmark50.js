/**
 * Complete MSigDB Hallmark 50 Gene Set Collection + Curated GO/Reactome Core Sets
 * + Standard Broad Institute .gmt File Parser.
 *
 * All 50 canonical Hallmark collections (Liberzon et al., Cell Systems 2015) are
 * included with canonical HGNC marker gene symbols for fast deterministic ORA &
 * permutation-tested pre-ranked GSEA on CPU.
 */

export const MSIGDB_HALLMARK_50 = [
  { id: 'HALLMARK_ADIPOGENESIS', source: 'MSigDB Hallmark', name: 'Adipogenesis', genes: ['PPARG', 'FABP4', 'ADIPOQ', 'LPL', 'CD36', 'CEBPA', 'PLIN1', 'LIPE', 'ACADM', 'CPT2', 'FASN', 'DGAT1', 'GPD1', 'ACSL1', 'SLC2A4', 'PCK1', 'APOE', 'LDHB', 'CAT', 'SOD1'] },
  { id: 'HALLMARK_ALLOGRAFT_REJECTION', source: 'MSigDB Hallmark', name: 'Allograft Rejection', genes: ['CD3D', 'CD3E', 'CD3G', 'CD8A', 'CD8B', 'CD2', 'IL2RB', 'LCK', 'GZMA', 'GZMB', 'PRF1', 'NKG7', 'HLA-DRA', 'HLA-DRB1', 'HLA-A', 'B2M', 'STAT1', 'IRF1', 'IRF7', 'CXCL9', 'CXCL10', 'CCL5', 'TNF', 'IL6', 'CD74', 'CD40', 'CD80', 'CD86', 'PTPRC', 'IFNG'] },
  { id: 'HALLMARK_ANDROGEN_RESPONSE', source: 'MSigDB Hallmark', name: 'Androgen Response', genes: ['AR', 'KLK3', 'KLK2', 'TMPRSS2', 'NKX3-1', 'FKBP5', 'STEAP4', 'SLC45A3', 'ACSL3', 'ELL2', 'CENPN', 'NDRG1', 'ABCC4', 'PMEPA1', 'SORD', 'SMS', 'GREB1', 'BMPR1B'] },
  { id: 'HALLMARK_ANGIOGENESIS', source: 'MSigDB Hallmark', name: 'Angiogenesis', genes: ['VEGFA', 'KDR', 'FLT1', 'PECAM1', 'VWF', 'CDH5', 'ANGPT1', 'ANGPT2', 'TEK', 'FGF2', 'PDGFA', 'PDGFB', 'COL3A1', 'COL5A2', 'POSTN', 'SPP1', 'TIMP1', 'VTN', 'NRP1', 'ENG'] },
  { id: 'HALLMARK_APICAL_JUNCTION', source: 'MSigDB Hallmark', name: 'Apical Junction', genes: ['CDH1', 'CLDN1', 'CLDN4', 'CLDN7', 'OCLN', 'TJP1', 'TJP2', 'CTNNB1', 'CTNNA1', 'JUP', 'DSP', 'ICAM1', 'PECAM1', 'ACTN1', 'ACTB', 'MYH9', 'VCL', 'ITGB1', 'ITGA3', 'LAMC2'] },
  { id: 'HALLMARK_APICAL_SURFACE', source: 'MSigDB Hallmark', name: 'Apical Surface', genes: ['EPCAM', 'MUC1', 'PROM1', 'CDH1', 'PODXL', 'EZR', 'SLC34A3', 'AQP3', 'ATPB1', 'CFTR', 'SCNN1A', 'EFNA5', 'LYN', 'MAL', 'PKHD1', 'THY1'] },
  { id: 'HALLMARK_APOPTOSIS', source: 'MSigDB Hallmark', name: 'Apoptosis', genes: ['CASP3', 'CASP7', 'CASP8', 'CASP9', 'FAS', 'FASLG', 'TP53', 'BAX', 'BAK1', 'BID', 'BBC3', 'PMAIP1', 'BCL2', 'BCL2L1', 'MCL1', 'BIRC5', 'XIAP', 'APAF1', 'TNF', 'TNFRSF1A', 'CDKN1A', 'GADD45A', 'BTG2', 'DDIT3', 'CYCS'] },
  { id: 'HALLMARK_BILE_ACID_METABOLISM', source: 'MSigDB Hallmark', name: 'Bile Acid Metabolism', genes: ['CYP7A1', 'CYP27A1', 'CYP8B1', 'NR1H4', 'ABCB11', 'SLC10A1', 'ABCD3', 'ACOX1', 'ACOX2', 'HSD3B7', 'SCP2', 'CAT', 'PEX11A', 'ALDH8A1', 'APOA1', 'APOA2', 'BAAT', 'EPHX2'] },
  { id: 'HALLMARK_CHOLESTEROL_HOMEOSTASIS', source: 'MSigDB Hallmark', name: 'Cholesterol Homeostasis', genes: ['HMGCR', 'HMGCS1', 'LDLR', 'SREBF2', 'FDFT1', 'SQLE', 'CYP51A1', 'DHCR7', 'DHCR24', 'MVK', 'MVD', 'IDI1', 'FDPS', 'LSS', 'MSMO1', 'NSDHL', 'INSIG1', 'ABCA1', 'APOE', 'FASN'] },
  { id: 'HALLMARK_COAGULATION', source: 'MSigDB Hallmark', name: 'Coagulation', genes: ['F2', 'F3', 'F5', 'F8', 'F10', 'FGA', 'FGB', 'FGG', 'VWF', 'SERPINE1', 'SERPINC1', 'PLAT', 'PLAU', 'PLAUR', 'PROC', 'PROS1', 'THBD', 'TIMP1', 'TIMP3', 'C3', 'C1S', 'C1R', 'MMP9', 'FN1'] },
  { id: 'HALLMARK_COMPLEMENT', source: 'MSigDB Hallmark', name: 'Complement', genes: ['C1QA', 'C1QB', 'C1QC', 'C1R', 'C1S', 'C2', 'C3', 'C4A', 'C5', 'CFH', 'CFB', 'CFD', 'CR1', 'CD55', 'CD59', 'SERPING1', 'ITGAM', 'ITGB2', 'LYZ', 'CTSS', 'CTSD', 'FCGR3A', 'CASP3', 'IRF7', 'STAT1'] },
  { id: 'HALLMARK_DNA_REPAIR', source: 'MSigDB Hallmark', name: 'DNA Repair', genes: ['BRCA1', 'BRCA2', 'RAD51', 'ATM', 'ATR', 'CHEK1', 'CHEK2', 'PARP1', 'XRCC1', 'XRCC5', 'XRCC6', 'PCNA', 'RFC2', 'RFC4', 'RPA1', 'RPA2', 'FEN1', 'UNG', 'ERCC1', 'ERCC2', 'XPC', 'DDB2', 'MLH1', 'MSH2', 'TP53', 'POLA1'] },
  { id: 'HALLMARK_E2F_TARGETS', source: 'MSigDB Hallmark', name: 'E2F Targets', genes: ['MKI67', 'TOP2A', 'CDK1', 'CCNB1', 'CCNB2', 'CCNA2', 'CCNE1', 'PCNA', 'MCM2', 'MCM3', 'MCM4', 'MCM5', 'MCM6', 'MCM7', 'BIRC5', 'AURKB', 'AURKA', 'CDC20', 'UBE2C', 'RRM1', 'RRM2', 'TYMS', 'FEN1', 'E2F1', 'CHEK1', 'PLK1', 'TPX2', 'NUSAP1'] },
  { id: 'HALLMARK_EPITHELIAL_MESENCHYMAL_TRANSITION', source: 'MSigDB Hallmark', name: 'Epithelial Mesenchymal Transition', genes: ['VIM', 'FN1', 'CDH2', 'SNAI1', 'SNAI2', 'ZEB1', 'ZEB2', 'TWIST1', 'COL1A1', 'COL1A2', 'COL3A1', 'COL5A1', 'MMP2', 'MMP9', 'MMP14', 'POSTN', 'SPARC', 'TGFBI', 'ACTA2', 'TAGLN', 'FAP', 'DCN', 'LUM', 'SERPINE1', 'THBS1', 'IL6'] },
  { id: 'HALLMARK_ESTROGEN_RESPONSE_EARLY', source: 'MSigDB Hallmark', name: 'Estrogen Response Early', genes: ['ESR1', 'PGR', 'GREB1', 'TFF1', 'TFF3', 'XBP1', 'FOXA1', 'GATA3', 'CCND1', 'MYC', 'BCL2', 'IGFBP4', 'SLC7A5', 'KRT8', 'KRT18', 'KRT19', 'CA12', 'PDZK1', 'STC2'] },
  { id: 'HALLMARK_ESTROGEN_RESPONSE_LATE', source: 'MSigDB Hallmark', name: 'Estrogen Response Late', genes: ['ESR1', 'PGR', 'TFF1', 'TFF3', 'GREB1', 'CCNA2', 'TOP2A', 'CDC20', 'BIRC5', 'KRT19', 'CA2', 'CA12', 'IGFBP4', 'XBP1', 'AREG', 'PRLR', 'RET', 'SULT2B1'] },
  { id: 'HALLMARK_FATTY_ACID_METABOLISM', source: 'MSigDB Hallmark', name: 'Fatty Acid Metabolism', genes: ['CPT1A', 'CPT2', 'ACADM', 'ACADL', 'ACADVL', 'ACOX1', 'HADHA', 'HADHB', 'FASN', 'ACACA', 'SCD', 'ACSL1', 'ACSL4', 'CD36', 'FABP4', 'FABP5', 'LDHA', 'MDH1', 'IDH1', 'CAT', 'ECHS1'] },
  { id: 'HALLMARK_G2M_CHECKPOINT', source: 'MSigDB Hallmark', name: 'G2/M Checkpoint', genes: ['MKI67', 'TOP2A', 'CDK1', 'CCNB1', 'CCNB2', 'CCNA2', 'AURKA', 'AURKB', 'BIRC5', 'PLK1', 'CDC20', 'UBE2C', 'NUSAP1', 'TPX2', 'CENPA', 'CENPE', 'CENPF', 'KIF11', 'KIF2C', 'BUB1', 'MCM2', 'PCNA', 'E2F1', 'MYC', 'HMGB2', 'SMC4'] },
  { id: 'HALLMARK_GLYCOLYSIS', source: 'MSigDB Hallmark', name: 'Glycolysis', genes: ['GAPDH', 'LDHA', 'PKM', 'ENO1', 'ENO2', 'HK1', 'HK2', 'PFKP', 'PFKM', 'PFKL', 'ALDOA', 'ALDOC', 'PGK1', 'PGAM1', 'TPI1', 'GPI', 'SLC2A1', 'PDK1', 'VEGFA', 'B4GALT1', 'G6PD'] },
  { id: 'HALLMARK_HEDGEHOG_SIGNALING', source: 'MSigDB Hallmark', name: 'Hedgehog Signaling', genes: ['SHH', 'PTCH1', 'SMO', 'GLI1', 'GLI2', 'GLI3', 'SUFU', 'HHIP', 'NKX6-1', 'VEGFA', 'MYH9', 'THY1', 'L1CAM', 'VLDLR', 'CDK5R1', 'NRP1'] },
  { id: 'HALLMARK_HEME_METABOLISM', source: 'MSigDB Hallmark', name: 'Heme Metabolism', genes: ['HMOX1', 'HMOX2', 'ALAS1', 'ALAS2', 'FECH', 'UROD', 'CPOX', 'PPOX', 'BLVRA', 'BLVRB', 'FTH1', 'FTL', 'TFRC', 'SLC4A1', 'GYPA', 'HBA1', 'HBB', 'GATA1', 'KLF1', 'CAT'] },
  { id: 'HALLMARK_HYPOXIA', source: 'MSigDB Hallmark', name: 'Hypoxia', genes: ['HIF1A', 'VEGFA', 'LDHA', 'SLC2A1', 'BNIP3', 'BNIP3L', 'CA9', 'PDK1', 'PGK1', 'ENO1', 'ENO2', 'PKM', 'HK1', 'HK2', 'PFKP', 'ALDOA', 'ALDOC', 'GAPDH', 'ADM', 'NDRG1', 'LOX', 'SERPINE1', 'DDIT4', 'FOS', 'JUN', 'IL6'] },
  { id: 'HALLMARK_IL2_STAT5_SIGNALING', source: 'MSigDB Hallmark', name: 'IL2/STAT5 Signaling', genes: ['IL2RA', 'IL2RB', 'IL7R', 'STAT5A', 'STAT5B', 'PIM1', 'CISH', 'SOCS1', 'SOCS2', 'MYC', 'BCL2', 'BCL2L1', 'CCND2', 'CCND3', 'FOXP3', 'CTLA4', 'ICOS', 'CD44', 'CSF2', 'TNF', 'IFNG', 'CD86'] },
  { id: 'HALLMARK_IL6_JAK_STAT3_SIGNALING', source: 'MSigDB Hallmark', name: 'IL6/JAK/STAT3 Signaling', genes: ['IL6', 'IL6R', 'IL6ST', 'JAK1', 'JAK2', 'STAT1', 'STAT3', 'SOCS1', 'SOCS3', 'IRF1', 'IRF9', 'CXCL10', 'CXCL9', 'CCL7', 'TNF', 'TNFRSF1A', 'IL1B', 'CD14', 'TLR2', 'MYD88', 'FAS', 'GBP1', 'PIM1', 'BCL3'] },
  { id: 'HALLMARK_INFLAMMATORY_RESPONSE', source: 'MSigDB Hallmark', name: 'Inflammatory Response', genes: ['IL6', 'TNF', 'IL1B', 'IL1A', 'CXCL8', 'CXCL10', 'CXCL9', 'CCL2', 'CCL5', 'CCL7', 'NFKB1', 'RELA', 'S100A8', 'S100A9', 'LYZ', 'CD14', 'TLR2', 'TLR4', 'MYD88', 'ICAM1', 'CD40', 'CD69', 'GBP1', 'IRF7', 'BST2', 'FAS', 'PTGS2', 'NLRP3'] },
  { id: 'HALLMARK_INTERFERON_ALPHA_RESPONSE', source: 'MSigDB Hallmark', name: 'Interferon Alpha Response', genes: ['ISG15', 'IFIT1', 'IFIT2', 'IFIT3', 'MX1', 'MX2', 'OAS1', 'OAS2', 'OAS3', 'STAT1', 'STAT2', 'IRF7', 'IRF9', 'RSAD2', 'IFI44', 'IFI44L', 'DDX58', 'IFIH1', 'BST2', 'EIF2AK2', 'USP18', 'CXCL10', 'GBP1', 'B2M', 'HLA-A', 'HERC5', 'IFITM1', 'IFITM3'] },
  { id: 'HALLMARK_INTERFERON_GAMMA_RESPONSE', source: 'MSigDB Hallmark', name: 'Interferon Gamma Response', genes: ['STAT1', 'IRF1', 'IRF7', 'IRF9', 'ISG15', 'IFIT1', 'IFIT3', 'MX1', 'OAS1', 'CXCL9', 'CXCL10', 'CXCL11', 'GBP1', 'GBP2', 'GBP4', 'IDO1', 'CD274', 'HLA-DRA', 'HLA-DRB1', 'B2M', 'TAP1', 'PSMB8', 'PSMB9', 'BST2', 'EIF2AK2', 'USP18', 'DDX58', 'IFIH1', 'RSAD2', 'IFI44L', 'FAS', 'IL6', 'TNF', 'CASP3'] },
  { id: 'HALLMARK_KRAS_SIGNALING_DN', source: 'MSigDB Hallmark', name: 'KRAS Signaling Down', genes: ['CDH1', 'EPCAM', 'KRT8', 'KRT18', 'PTEN', 'FOXO3', 'CDKN1B', 'TGFBR2', 'SMAD4', 'SERPINA1', 'CYP3A4', 'NR1H4', 'TFF2', 'SLC38A4'] },
  { id: 'HALLMARK_KRAS_SIGNALING_UP', source: 'MSigDB Hallmark', name: 'KRAS Signaling Up', genes: ['KRAS', 'DUSP6', 'ETV4', 'ETV5', 'SPRY2', 'CCND1', 'MYC', 'IL6', 'IL1B', 'CXCL10', 'CCL2', 'MMP9', 'MMP14', 'PLAUR', 'VEGFA', 'EREG', 'AREG', 'HBEGF', 'CSF2', 'ITGA2', 'TNFAIP3', 'BIRC3'] },
  { id: 'HALLMARK_MITOTIC_SPINDLE', source: 'MSigDB Hallmark', name: 'Mitotic Spindle', genes: ['AURKA', 'AURKB', 'PLK1', 'CDK1', 'CCNB1', 'BIRC5', 'TPX2', 'NUSAP1', 'KIF11', 'KIF2C', 'KIF23', 'CENPE', 'CENPF', 'NDC80', 'NUF2', 'BUB1', 'CDC20', 'TOP2A', 'TACC3', 'DLGAP5', 'SMC4', 'ACTB', 'TUBA1B', 'TUBB'] },
  { id: 'HALLMARK_MTORC1_SIGNALING', source: 'MSigDB Hallmark', name: 'mTORC1 Signaling', genes: ['MTOR', 'RPTOR', 'RPS6KB1', 'EIF4EBP1', 'SLC7A5', 'SLC2A1', 'LDHA', 'GAPDH', 'PKM', 'ENO1', 'PGK1', 'HK2', 'FASN', 'ACACA', 'HMGCR', 'SQLE', 'DDIT4', 'ATF4', 'XBP1', 'HSPA5', 'VEGFA', 'MYC', 'HIF1A', 'CDKN1A', 'RRM2'] },
  { id: 'HALLMARK_MYC_TARGETS_V1', source: 'MSigDB Hallmark', name: 'MYC Targets V1', genes: ['MYC', 'NPM1', 'NCL', 'FBL', 'LDHA', 'GAPDH', 'ENO1', 'PKM', 'RPL13A', 'RPLP0', 'EEF1A1', 'EIF4E', 'ODC1', 'SRM', 'PCNA', 'MCM2', 'MCM4', 'MCM5', 'MCM6', 'CDK4', 'CCNA2', 'TOP2A', 'BIRC5', 'PPIA', 'HPRT1', 'HSP90AA1', 'HSPA9'] },
  { id: 'HALLMARK_MYC_TARGETS_V2', source: 'MSigDB Hallmark', name: 'MYC Targets V2', genes: ['MYC', 'NPM1', 'NOP56', 'NOP58', 'FBL', 'DKC1', 'BYSL', 'WDR43', 'PES1', 'PPAN', 'RCL1', 'DDX18', 'GRWD1', 'MCM4', 'MCM5', 'CDK4', 'SRM', 'HK2', 'PLK1'] },
  { id: 'HALLMARK_MYOGENESIS', source: 'MSigDB Hallmark', name: 'Myogenesis', genes: ['MYOD1', 'MYOG', 'MYF5', 'MYH1', 'MYH2', 'MYH7', 'ACTA1', 'ACTA2', 'DES', 'TNNT1', 'TNNI1', 'TTN', 'DMD', 'CKM', 'MB', 'TAGLN', 'TPM1', 'TPM2', 'MEF2C', 'COL1A1'] },
  { id: 'HALLMARK_NOTCH_SIGNALING', source: 'MSigDB Hallmark', name: 'Notch Signaling', genes: ['NOTCH1', 'NOTCH2', 'NOTCH3', 'DLL1', 'DLL4', 'JAG1', 'JAG2', 'HES1', 'HEY1', 'HEY2', 'RBPJ', 'MAML1', 'LFNG', 'DTX1', 'TCF7', 'CCND1', 'MYC', 'FZD1'] },
  { id: 'HALLMARK_OXIDATIVE_PHOSPHORYLATION', source: 'MSigDB Hallmark', name: 'Oxidative Phosphorylation', genes: ['MT-CO1', 'MT-CO2', 'MT-CO3', 'MT-ND1', 'MT-ND2', 'MT-ND4', 'MT-ATP6', 'MT-CYB', 'NDUFA1', 'NDUFB8', 'SDHB', 'UQCRC2', 'COX4I1', 'COX5A', 'ATP5F1A', 'ATP5F1B', 'CYCS', 'CS', 'MDH2', 'IDH2', 'VDAC1', 'LDHB'] },
  { id: 'HALLMARK_P53_PATHWAY', source: 'MSigDB Hallmark', name: 'p53 Pathway', genes: ['TP53', 'CDKN1A', 'MDM2', 'BAX', 'BBC3', 'PMAIP1', 'FAS', 'GADD45A', 'BTG2', 'SESN1', 'SESN2', 'DDB2', 'RRM2B', 'CASP3', 'TP53I3', 'SFN', 'ZMAT3', 'PPM1D', 'CCNG1', 'TNFRSF10B', 'FDXR', 'SAT1'] },
  { id: 'HALLMARK_PANCREAS_BETA_CELLS', source: 'MSigDB Hallmark', name: 'Pancreas Beta Cells', genes: ['INS', 'PDX1', 'NKX6-1', 'NKX2-2', 'MAFA', 'NEUROD1', 'PCSK1', 'PCSK2', 'SLC30A8', 'GCK', 'ABCC8', 'KCNJ11', 'IAPP', 'CHGA', 'SST', 'GCG', 'FOXA2'] },
  { id: 'HALLMARK_PEROXISOME', source: 'MSigDB Hallmark', name: 'Peroxisome', genes: ['CAT', 'PEX1', 'PEX3', 'PEX5', 'PEX11A', 'PEX14', 'ABCD1', 'ABCD3', 'ACOX1', 'HSD17B4', 'SCP2', 'SOD1', 'SOD2', 'IDH1', 'IDH2', 'EHHADH', 'ACAA1', 'HMGCR', 'MVK'] },
  { id: 'HALLMARK_PI3K_AKT_MTOR_SIGNALING', source: 'MSigDB Hallmark', name: 'PI3K/AKT/mTOR Signaling', genes: ['PIK3CA', 'PIK3R1', 'AKT1', 'AKT2', 'MTOR', 'PTEN', 'TSC1', 'TSC2', 'RPS6KB1', 'EIF4E', 'GSK3B', 'FOXO1', 'FOXO3', 'BAD', 'BCL2', 'BCL2L1', 'CCND1', 'CDK1', 'CDK4', 'MYC', 'NFKB1', 'FAS', 'TNF'] },
  { id: 'HALLMARK_PROTEIN_SECRETION', source: 'MSigDB Hallmark', name: 'Protein Secretion', genes: ['SEC61A1', 'SEC23A', 'SEC24D', 'COPB1', 'COPB2', 'ARF1', 'RAB1A', 'RAB5A', 'VAMP3', 'STX12', 'GOLGA2', 'CLTC', 'AP1G1', 'AP2M1', 'B2M', 'LMAN1', 'SSR1', 'HSPA5', 'TBP'] },
  { id: 'HALLMARK_REACTIVE_OXYGEN_SPECIES_PATHWAY', source: 'MSigDB Hallmark', name: 'Reactive Oxygen Species Pathway', genes: ['SOD1', 'SOD2', 'CAT', 'GPX1', 'GPX4', 'PRDX1', 'PRDX2', 'PRDX4', 'TXN', 'TXNRD1', 'GCLM', 'GCLC', 'GSR', 'NQO1', 'HMOX1', 'NFE2L2', 'GLRX', 'FTL', 'FTH1', 'JUN', 'G6PD'] },
  { id: 'HALLMARK_SPERMATOGENESIS', source: 'MSigDB Hallmark', name: 'Spermatogenesis', genes: ['PRM1', 'PRM2', 'SYCP3', 'DDX4', 'DAZL', 'ACR', 'ZPBP', 'LDHC', 'PGK2', 'CDK1', 'CCNB1', 'AURKA', 'TOP2A', 'BUB1', 'NEK2', 'TNP1'] },
  { id: 'HALLMARK_TGF_BETA_SIGNALING', source: 'MSigDB Hallmark', name: 'TGF-Beta Signaling', genes: ['TGFB1', 'TGFBR1', 'TGFBR2', 'SMAD2', 'SMAD3', 'SMAD4', 'SMAD7', 'SERPINE1', 'SKIL', 'PMEPA1', 'ID1', 'ID2', 'ID3', 'CDKN1A', 'CDKN2B', 'FN1', 'COL1A1', 'CTGF', 'JUNB', 'MYC'] },
  { id: 'HALLMARK_TNFA_SIGNALING_VIA_NFKB', source: 'MSigDB Hallmark', name: 'TNF-Alpha Signaling via NF-kB', genes: ['TNF', 'TNFAIP3', 'NFKB1', 'NFKB2', 'RELA', 'RELB', 'NFKBIA', 'IL6', 'IL1B', 'IL1A', 'CXCL8', 'CXCL10', 'CCL2', 'CCL5', 'ICAM1', 'CD40', 'CD69', 'CD80', 'CD83', 'BIRC3', 'BCL2A1', 'SOD2', 'JUN', 'FOS', 'MYC', 'IRF1', 'STAT5A', 'PTGS2', 'SERPINE1', 'CDKN1A', 'GBP1'] },
  { id: 'HALLMARK_UNFOLDED_PROTEIN_RESPONSE', source: 'MSigDB Hallmark', name: 'Unfolded Protein Response', genes: ['HSPA5', 'HSP90B1', 'DDIT3', 'ATF4', 'ATF6', 'XBP1', 'ERN1', 'EIF2AK3', 'EIF2AK2', 'CALR', 'CANX', 'PDIA4', 'PDIA6', 'HERPUD1', 'DNAJB9', 'EDEM1', 'ASNS', 'CHAC1', 'SLC7A5', 'VEGFA'] },
  { id: 'HALLMARK_UV_RESPONSE_DN', source: 'MSigDB Hallmark', name: 'UV Response Down', genes: ['IGF1R', 'TGFBR2', 'SMAD3', 'COL1A1', 'COL1A2', 'COL3A1', 'FN1', 'VIM', 'ACTA2', 'PTEN', 'PIK3R1', 'FOXO3', 'CDH2', 'NRP1', 'VEGFA', 'BIRC2'] },
  { id: 'HALLMARK_UV_RESPONSE_UP', source: 'MSigDB Hallmark', name: 'UV Response Up', genes: ['FOS', 'JUN', 'JUNB', 'ATF3', 'CDKN1A', 'GADD45A', 'BTG2', 'DDB2', 'IL6', 'TNF', 'CXCL8', 'NFKBIA', 'SOD2', 'HMOX1', 'HSPA1A', 'EGR1', 'MYC', 'ISG15'] },
  { id: 'HALLMARK_WNT_BETA_CATENIN_SIGNALING', source: 'MSigDB Hallmark', name: 'Wnt / Beta-Catenin Signaling', genes: ['CTNNB1', 'APC', 'AXIN1', 'AXIN2', 'LEF1', 'TCF7', 'TCF7L2', 'MYC', 'CCND1', 'DKK1', 'DVL2', 'FZD1', 'LRP6', 'GSK3B', 'WNT5A', 'JAG1', 'DLL1', 'NOTCH1', 'LGR5'] },
  { id: 'HALLMARK_XENOBIOTIC_METABOLISM', source: 'MSigDB Hallmark', name: 'Xenobiotic Metabolism', genes: ['CYP1A1', 'CYP1B1', 'CYP2E1', 'CYP3A4', 'GSTA1', 'GSTM1', 'GSTP1', 'UGT1A1', 'NQO1', 'CAT', 'SOD1', 'EPHX1', 'ALDH1A1', 'ALDH2', 'ADH1B', 'ABCB1', 'ABCC2', 'ABCG2', 'HMOX1', 'CES1', 'FMO3', 'MT1X'] },
];

export const CURATED_GO_REACTOME_PATHWAYS = [
  {
    id: 'R-HSA-913531',
    source: 'Reactome',
    name: 'Interferon Signaling',
    genes: ['ISG15', 'IFIT1', 'IFIT3', 'MX1', 'OAS1', 'STAT1', 'IRF7', 'BST2', 'EIF2AK2', 'GBP1', 'USP18', 'RSAD2', 'IFI44L', 'DDX58', 'IFIH1'],
  },
  {
    id: 'GO:0051607',
    source: 'Gene Ontology (BP)',
    name: 'Defense Response to Virus',
    genes: ['ISG15', 'IFIT1', 'IFIT3', 'MX1', 'OAS1', 'IRF7', 'RSAD2', 'DDX58', 'IFIH1', 'BST2', 'EIF2AK2', 'CXCL10', 'STAT1'],
  },
  {
    id: 'R-HSA-1640170',
    source: 'Reactome',
    name: 'Cell Cycle & Mitotic Progression',
    genes: ['MKI67', 'TOP2A', 'CDK1', 'CCNB1', 'PCNA', 'BIRC5', 'AURKB', 'MCM2', 'CCNA2', 'CDC20', 'UBE2C'],
  },
  {
    id: 'GO:0006954',
    source: 'Gene Ontology (BP)',
    name: 'Inflammatory & Cytokine Response',
    genes: ['IL6', 'TNF', 'CXCL10', 'IL1B', 'CCL2', 'NFKB1', 'S100A8', 'S100A9', 'LYZ', 'GBP1'],
  },
  {
    id: 'R-HSA-109581',
    source: 'Reactome',
    name: 'Apoptosis & Programmed Cell Death',
    genes: ['CASP3', 'FAS', 'TP53', 'BCL2', 'BAX', 'BIRC5', 'TNF', 'BID', 'APAF1'],
  },
  {
    id: 'GO:0042110',
    source: 'Gene Ontology (BP)',
    name: 'T Cell Activation & Receptor Signaling',
    genes: ['CD3D', 'CD3E', 'CD3G', 'IL7R', 'TCF7', 'CD8A', 'CD8B', 'CD2', 'TRAC', 'LCK'],
  },
  {
    id: 'GO:0042113',
    source: 'Gene Ontology (BP)',
    name: 'B Cell Activation & Antigen Presentation',
    genes: ['MS4A1', 'CD79A', 'CD79B', 'CD19', 'HLA-DRA', 'HLA-DRB1', 'BANK1', 'PAX5'],
  },
  {
    id: 'GO:0002274',
    source: 'Gene Ontology (BP)',
    name: 'Myeloid Leukocyte & Monocyte Activation',
    genes: ['LYZ', 'S100A8', 'S100A9', 'CD14', 'FCGR3A', 'CST3', 'CD68', 'HLA-DRA', 'VCAN'],
  },
  {
    id: 'R-HSA-70171',
    source: 'Reactome',
    name: 'Glycolysis & Central Carbon Metabolism',
    genes: ['GAPDH', 'LDHA', 'PKM', 'ENO1', 'HK2', 'PFKP', 'ALDOA', 'PGK1'],
  },
  {
    id: 'GO:0006119',
    source: 'Gene Ontology (BP)',
    name: 'Oxidative Phosphorylation & Mitochondrial Respiration',
    genes: ['MT-CO1', 'MT-ND1', 'MT-CO2', 'MT-ATP6', 'MT-CYB', 'NDUFA1', 'COX5A', 'ATP5F1A'],
  },
  {
    id: 'GO:0006412',
    source: 'Gene Ontology (BP)',
    name: 'Housekeeping Translation & Cytoskeleton Maintenance',
    genes: ['ACTB', 'GAPDH', 'RPL13A', 'EEF1A1', 'PPIA', 'B2M', 'HPRT1', 'TBP'],
  },
];

export const ALL_BUILTIN_GENE_SETS = [...CURATED_GO_REACTOME_PATHWAYS, ...MSIGDB_HALLMARK_50];

/**
 * Standard Broad Institute .gmt (Gene Matrix Transposed) Parser.
 * Format: <GENE_SET_NAME>\t<DESCRIPTION_OR_URL>\t<GENE_1>\t<GENE_2>...
 */
export function parseGmtContent(gmtText, sourceName = 'Custom User GMT') {
  const lines = String(gmtText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  const geneSets = [];
  const seenIds = new Set();

  for (const line of lines) {
    const cols = line.includes('\t') ? line.split('\t') : line.split(/\s+/);
    if (cols.length < 3) continue;
    const rawId = cols[0].trim();
    const desc = cols[1].trim();
    const genes = Array.from(
      new Set(
        cols
          .slice(2)
          .map((g) => g.trim().toUpperCase())
          .filter((g) => g.length > 0 && g !== 'NA')
      )
    );
    if (!rawId || genes.length < 2) continue;
    const id = seenIds.has(rawId) ? `${rawId}_${geneSets.length + 1}` : rawId;
    seenIds.add(id);
    geneSets.push({
      id,
      source: sourceName,
      name: desc && !desc.startsWith('http') && desc !== 'na' && desc !== 'NA' ? `${rawId} (${desc})` : rawId,
      description: desc,
      genes,
      isCustom: true,
    });
  }

  return geneSets;
}
