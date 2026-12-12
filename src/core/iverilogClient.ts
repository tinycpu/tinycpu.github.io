import type { VerilogFile } from './verilogSamples';

export interface VerilogDiagnostic {
  file: string;
  line: number;
  severity: 'error' | 'warning';
  message: string;
}

export interface IverilogRunResult {
  success: boolean;
  stage: 'preprocess' | 'compile' | 'done' | 'timeout' | 'exception';
  command: string;
  stdout: string;
  stderr: string;
  vcd: string | null;
  vcdFileName: string | null;
  durationMs: number;
  diagnostics: VerilogDiagnostic[];
}

export function parseIverilogDiagnostics(stderrText: string): VerilogDiagnostic[] {
  if (!stderrText.trim()) return [];
  const list: VerilogDiagnostic[] = [];
  const lines = stderrText.split(/\r?\n/);

  for (const line of lines) {
    // Typical Icarus Verilog format: "tinycpu.v:25: syntax error" or "alu.v:12: warning: ..."
    const m = line.match(/^\/?([^:\s]+\.(?:v|sv|vh)):(\d+):\s*(warning:\s*)?(.*)$/i);
    if (m) {
      const file = m[1];
      const lineNum = parseInt(m[2], 10) || 1;
      const isWarn = Boolean(m[3]) || /^warning\b/i.test(m[4]);
      list.push({
        file,
        line: lineNum,
        severity: isWarn ? 'warning' : 'error',
        message: m[4].trim() || line.trim(),
      });
    }
  }
  return list;
}

let activeWorker: Worker | null = null;
let reqSeq = 0;

function getOrCreateWorker(): Worker {
  if (!activeWorker) {
    activeWorker = new Worker('/iverilog/worker.js', { type: 'module' });
  }
  return activeWorker;
}

export function runIverilogInBrowser(
  files: VerilogFile[],
  options: { generation?: '2005' | '2012'; timeoutMs?: number } = {}
): Promise<IverilogRunResult> {
  const timeoutMs = options.timeoutMs ?? 12000;
  const generation = options.generation ?? '2005';
  const id = ++reqSeq;

  return new Promise((resolve) => {
    const worker = getOrCreateWorker();

    const timer = window.setTimeout(() => {
      // Terminate hung worker (e.g. infinite loop without #delay or missing $finish)
      worker.terminate();
      activeWorker = null;
      resolve({
        success: false,
        stage: 'timeout',
        command: '',
        stdout: '',
        stderr:
          'シミュレーションがタイムアウトしました（12秒）。テストベンチに時間遅延 (#100 等) と $finish; が記述されているか確認してください。',
        vcd: null,
        vcdFileName: null,
        durationMs: timeoutMs,
        diagnostics: [],
      });
    }, timeoutMs);

    const handleMsg = (ev: MessageEvent) => {
      if (!ev.data || ev.data.id !== id) return;
      window.clearTimeout(timer);
      worker.removeEventListener('message', handleMsg);
      worker.removeEventListener('error', handleErr);
      const raw = ev.data.result as Omit<IverilogRunResult, 'diagnostics'>;
      resolve({
        ...raw,
        diagnostics: parseIverilogDiagnostics(raw.stderr || ''),
      });
    };

    const handleErr = (err: ErrorEvent) => {
      window.clearTimeout(timer);
      worker.removeEventListener('message', handleMsg);
      worker.removeEventListener('error', handleErr);
      activeWorker = null;
      resolve({
        success: false,
        stage: 'exception',
        command: '',
        stdout: '',
        stderr: err.message || 'Web Worker 実行中にエラーが発生しました。',
        vcd: null,
        vcdFileName: null,
        durationMs: 0,
        diagnostics: [],
      });
    };

    worker.addEventListener('message', handleMsg);
    worker.addEventListener('error', handleErr);
    worker.postMessage({ id, files, generation });
  });
}
