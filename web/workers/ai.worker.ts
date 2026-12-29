import type {
  WasmMultiverseInstance,
  WorkerAnalyzeRequest,
  WorkerAnalyzeResponse,
} from "../types/chess5d";

interface WasmModule {
  default: () => Promise<unknown>;
  Multiverse: new () => WasmMultiverseInstance;
}

interface DedicatedWorkerScopeLike {
  onmessage: ((event: MessageEvent<WorkerAnalyzeRequest>) => void) | null;
  postMessage: (message: WorkerAnalyzeResponse) => void;
}

const workerScope = self as unknown as DedicatedWorkerScopeLike;

let wasmReady: Promise<WasmModule> | null = null;

async function ensureWasm(): Promise<WasmModule> {
  if (!wasmReady) {
    wasmReady = (async () => {
      const mod = (await import("../wasm/chess_5d_engine")) as unknown as WasmModule;
      await mod.default();
      return mod;
    })();
  }
  return wasmReady;
}

workerScope.onmessage = async (event: MessageEvent<WorkerAnalyzeRequest>) => {
  const { requestId, moves, depth, topN } = event.data;

  try {
    const wasm = await ensureWasm();
    const mv = new wasm.Multiverse();
    try {
      for (const m of moves) {
        mv.make_move(m);
      }
      const analysis = mv.get_ai_analysis(depth, topN);
      workerScope.postMessage({ requestId, analysis });
    } finally {
      mv.free();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    workerScope.postMessage({ requestId, error: message });
  }
};
