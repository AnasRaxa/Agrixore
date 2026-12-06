import { allContent } from '../../ml/content';

/**
 * Open-source libraries and fonts shipped in the app, with the license each package declares
 * (read from its package.json). Update this list when a runtime dependency is added or removed.
 */
export const LICENSES: readonly { name: string; license: string }[] = [
  { name: 'React, React DOM', license: 'MIT' },
  { name: 'React Router', license: 'MIT' },
  { name: 'TanStack Query', license: 'MIT' },
  { name: 'Zustand', license: 'MIT' },
  { name: 'i18next, react-i18next', license: 'MIT' },
  { name: 'Dexie, dexie-react-hooks', license: 'Apache-2.0' },
  { name: 'ONNX Runtime Web', license: 'MIT' },
  { name: 'Workbox', license: 'MIT' },
  { name: 'Lucide icons', license: 'ISC' },
  { name: 'Hanken Grotesk, Noto Naskh Arabic (fonts)', license: 'OFL-1.1' },
];

/** Public photo collections the disease model was trained on (details and license status: ml/DATASETS.md). */
export const MODEL_DATASETS: readonly string[] = [
  'corn_maize_leaf_disease (Hugging Face, Project-AgML)',
  'cotton-leaf-disease-dataset (Kaggle)',
  'Long 2023 Plant Pathology, wheat (Zenodo 7573133)',
];

/**
 * Knowledge-base version: the sum of every topic file's own `version`, so it goes up whenever any file changes.
 * Also reports how many topics an expert has reviewed.
 */
export function contentInfo(items = allContent): { version: number; reviewed: number; total: number } {
  return {
    version: items.reduce((sum, c) => sum + c.version, 0),
    reviewed: items.filter((c) => c.reviewStatus === 'reviewed').length,
    total: items.length,
  };
}
