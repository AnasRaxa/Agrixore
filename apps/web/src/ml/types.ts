import type { ClassKind, CropId, Prediction } from '@agrixore/shared';
import type { CropCheck } from './cropCheck';

export interface ClassInfo {
  index: number;
  id: string;
  crop: CropId | null;
  kind: ClassKind;
  /** "weak": field-photo tests found this class often wrong; the result shows a caution (ml/reports). */
  fieldCheck?: 'weak';
}

export type CropLabel = CropId | 'other';
export type CropProbabilities = Record<CropLabel, number>;
export interface CropHeadThresholds {
  /** "other" probability from which the photo is treated as not a corn, wheat or cotton leaf. */
  otherMin: number;
  /** Probability of a different crop from which the result switches to that crop. */
  switchMin: number;
  /** Probability from which a crop is recognised when the farmer chose "Not sure". */
  detectMin: number;
}
/** Second model output that says which crop the photo shows (ml/scripts/crop_head.py). */
export interface CropHead { output: string; labels: CropLabel[]; temperature: number; thresholds: CropHeadThresholds }

/** Mirrors ARCHITECTURE.md section 7.2. Class ids come from here, never hard-coded in the UI. */
export interface ModelManifest {
  version: string;
  /** true while the model has only been checked on public-dataset photos (no field validation). */
  experimental?: boolean;
  architecture: string;
  modelFile?: string;
  /**
   * resizeShorterSide: when set, preprocessing is "resize the shorter side, then center-crop width x height"
   * exactly like training. When absent the whole photo is squashed to width x height.
   */
  input: { width: number; height: number; layout: 'CHW'; mean: number[]; std: number[]; resizeShorterSide?: number };
  temperature: number;
  classes: ClassInfo[];
  /** Output names. Older manifests have none: the first output is the disease logits. */
  outputs?: { logits: string };
  cropHead?: CropHead;
}

export interface InferenceResult {
  engine: 'onnx' | 'demo';
  modelVersion: string;
  experimental?: boolean;
  predictions: Prediction[];
  latencyMs: number;
  /** Raw disease logits (ONNX only), kept so a result can be shown for another crop without re-running the model. */
  logits?: number[];
  cropCheck: CropCheck;
  /** The top class is marked "weak" in the manifest. */
  caution?: boolean;
}

export type WorkerRequest =
  | { id: number; type: 'init'; baseUrl: string; modelBase: string; manifest: ModelManifest }
  | { id: number; type: 'infer'; bitmap: ImageBitmap };

export type WorkerResponse =
  | { id: number; ok: true; logits?: number[]; cropLogits?: number[]; latencyMs?: number }
  | { id: number; ok: false; error: string };

/** A worker request before an id is attached (Omit does not distribute over unions, so this does). */
export type WorkerCall = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, 'id'> : never) : never;
