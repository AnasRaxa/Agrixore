import type { CropChoice, Prediction } from '@agrixore/shared';
import { checkCrop } from './cropCheck';
import { demoClassify } from './demo';
import { cropProbabilities, predictionsFor } from './postprocess';
import type { InferenceResult, ModelManifest, WorkerCall, WorkerRequest, WorkerResponse } from './types';

const BASE = import.meta.env.BASE_URL;
const MODEL_BASE = `${BASE}models/v1/`;

type Engine = { kind: 'demo' } | { kind: 'onnx'; worker: Worker; manifest: ModelManifest };
let enginePromise: Promise<Engine> | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (r: WorkerResponse) => void }>();

function isManifest(value: unknown): value is ModelManifest {
  const m = value as ModelManifest;
  return !!m && Array.isArray(m.classes) && !!m.input && typeof m.version === 'string' && typeof m.temperature === 'number';
}

export async function readManifest(): Promise<ModelManifest | null> {
  try {
    const res = await fetch(`${MODEL_BASE}manifest.json`, { cache: 'no-cache' });
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null;
    const json: unknown = await res.json();
    return isManifest(json) ? json : null;
  } catch {
    return null;
  }
}

function call(worker: Worker, request: WorkerCall, transfer: Transferable[] = []): Promise<WorkerResponse> {
  const id = nextId++;
  return new Promise((resolve) => {
    pending.set(id, { resolve });
    worker.postMessage({ ...request, id } as WorkerRequest, transfer);
  });
}

async function loadEngine(): Promise<Engine> {
  const manifest = await readManifest();
  // Invented results are for local development only. A real app must fail and let the farmer retry.
  if (!manifest) {
    if (import.meta.env.DEV) return { kind: 'demo' };
    throw new Error('Model could not be loaded');
  }
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
    pending.get(event.data.id)?.resolve(event.data);
    pending.delete(event.data.id);
  };
  const res = await call(worker, { type: 'init', baseUrl: BASE, modelBase: MODEL_BASE, manifest });
  if (!res.ok) throw new Error(res.error);
  return { kind: 'onnx', worker, manifest };
}

export function getEngine(): Promise<Engine> {
  enginePromise ??= loadEngine().catch((error) => {
    enginePromise = null;
    throw error;
  });
  return enginePromise;
}

/** Is the top class one that field-photo tests found weak? (manifest `fieldCheck: "weak"`) */
function isWeak(manifest: ModelManifest, top: Prediction | undefined): boolean {
  return !!top && manifest.classes.some((c) => c.id === top.classId && c.fieldCheck === 'weak');
}

/**
 * Classifies a decoded photo on-device. The crop check (when the model has a crop head) may use another crop
 * than the one chosen, see ml/cropCheck.ts. `seed` only matters in demo mode.
 */
export async function classify(bitmap: ImageBitmap, crop: CropChoice, seed: number): Promise<InferenceResult> {
  const engine = await getEngine();
  if (engine.kind === 'demo') {
    bitmap.close();
    return { ...demoClassify(crop, seed), cropCheck: checkCrop(crop, null, null) };
  }
  const res = await call(engine.worker, { type: 'infer', bitmap }, [bitmap]);
  if (!res.ok || !res.logits) throw new Error(res.ok ? 'No predictions' : res.error);
  const { manifest } = engine;
  const head = manifest.cropHead;
  const probs = head && res.cropLogits ? cropProbabilities(res.cropLogits, head) : null;
  const cropCheck = checkCrop(crop, probs, head?.thresholds ?? null);
  const predictions = predictionsFor(res.logits, manifest, cropCheck.crop);
  return {
    engine: 'onnx',
    modelVersion: manifest.version,
    experimental: manifest.experimental,
    predictions,
    latencyMs: res.latencyMs ?? 0,
    logits: res.logits,
    cropCheck,
    caution: isWeak(manifest, predictions[0]),
  };
}

/**
 * Results for another crop from saved logits, without running the model again.
 * Returns null when the saved scan came from a different model version than the installed one.
 */
export async function predictionsForCrop(logits: number[], modelVersion: string, crop: CropChoice): Promise<{ predictions: Prediction[]; caution: boolean } | null> {
  const engine = await getEngine();
  if (engine.kind !== 'onnx' || engine.manifest.version !== modelVersion) return null;
  const predictions = predictionsFor(logits, engine.manifest, crop);
  return { predictions, caution: isWeak(engine.manifest, predictions[0]) };
}
