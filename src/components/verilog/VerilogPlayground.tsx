import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  VERILOG_SAMPLES,
  TINYCPU_DEFAULT_SIGNALS,
  createTinyCpuVerilogFiles,
  type VerilogFile,
} from '../../core/verilogSamples';
import {
  runIverilogInBrowser,
  type IverilogRunResult,
} from '../../core/iverilogClient';
import { parseVcd, type ParsedVcd } from '../../core/vcdParser';
import { CodeEditor } from '../playground/CodeEditor';
import { VcdWaveformViewer } from './VcdWaveformViewer';

const FROM_CPU_ID = 'from-cpu';

interface Props {
  isActive: boolean;
  injectedMemRequest?: { verilogMem: string; nonce: number; label?: string } | null;
  onShowToast?: (msg: string) => void;
}

export const VerilogPlayground: React.FC<Props> = ({
  isActive,
  injectedMemRequest,
  onShowToast,
}) => {
  const [presetId, setPresetId] = useState<string>(VERILOG_SAMPLES[0].id);
  const [files, setFiles] = useState<VerilogFile[]>(() =>
    VERILOG_SAMPLES[0].files.map((f) => ({ ...f }))
  );
  const [activeFileIdx, setActiveFileIdx] = useState<number>(0);
  const [injectedLabel, setInjectedLabel] = useState<string>('');
  const [preferredSignals, setPreferredSignals] = useState<string[] | undefined>(
    VERILOG_SAMPLES[0].defaultSignals
  );

  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [runResult, setRunResult] = useState<IverilogRunResult | null>(null);
  const [parsedVcd, setParsedVcd] = useState<ParsedVcd | null>(null);
  const [rawVcd, setRawVcd] = useState<string | null>(null);

  const executeSimulation = useCallback(async (targetFiles: VerilogFile[]) => {
    setIsSimulating(true);
    try {
      const res = await runIverilogInBrowser(targetFiles, {
        generation: '2005',
        timeoutMs: 12000,
      });
      setRunResult(res);
      if (res.success && res.vcd) {
        setRawVcd(res.vcd);
        setParsedVcd(parseVcd(res.vcd));
      } else if (!res.success) {
        // Jump to first file containing an error if possible
        const firstErr = res.diagnostics.find((d) => d.severity === 'error');
        if (firstErr) {
          const errIdx = targetFiles.findIndex((f) => f.name === firstErr.file);
          if (errIdx >= 0) setActiveFileIdx(errIdx);
        }
      }
    } finally {
      setIsSimulating(false);
    }
  }, []);

  // Respond to injected TinyCPU program from the CPU Simulator tab, or run initial preset
  const lastInjectedNonceRef = React.useRef<number | null>(null);

  useEffect(() => {
    if (!isActive) return;

    if (
      injectedMemRequest &&
      injectedMemRequest.nonce !== lastInjectedNonceRef.current
    ) {
      lastInjectedNonceRef.current = injectedMemRequest.nonce;
      const nextFiles = createTinyCpuVerilogFiles(injectedMemRequest.verilogMem);
      setPresetId(FROM_CPU_ID);
      setInjectedLabel(injectedMemRequest.label ?? '');
      setFiles(nextFiles);
      const ramIdx = nextFiles.findIndex((f) => f.name === 'ram.v');
      setActiveFileIdx(ramIdx >= 0 ? ramIdx : 0);
      setPreferredSignals(TINYCPU_DEFAULT_SIGNALS);
      void executeSimulation(nextFiles);
      return;
    }

    if (!runResult && !isSimulating) {
      void executeSimulation(files);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, injectedMemRequest]);

  const handleSelectPreset = (id: string) => {
    const sample = VERILOG_SAMPLES.find((s) => s.id === id);
    if (!sample) return;
    const cloned = sample.files.map((f) => ({ ...f }));
    setPresetId(sample.id);
    setFiles(cloned);
    setActiveFileIdx(0);
    setPreferredSignals(sample.defaultSignals);
    void executeSimulation(cloned);
  };

  const handleFileContentChange = (newText: string) => {
    setFiles((prev) =>
      prev.map((f, idx) => (idx === activeFileIdx ? { ...f, content: newText } : f))
    );
  };

  const handleAddNewFile = () => {
    const rawName = window.prompt(
      '追加する Verilog ファイル名を入力してください（例: submod.v）',
      `module${files.length + 1}.v`
    );
    if (!rawName) return;
    const cleanName = rawName.trim().replace(/[^A-Za-z0-9_.-]/g, '');
    if (!cleanName) return;
    if (files.some((f) => f.name === cleanName)) {
      onShowToast?.(`"${cleanName}" は既に存在します`);
      return;
    }
    const modName = cleanName.replace(/\.[^.]+$/, '');
    const nextFiles = [
      ...files,
      {
        name: cleanName,
        content: `module ${modName}();\n  \nendmodule\n`,
      },
    ];
    setFiles(nextFiles);
    setActiveFileIdx(nextFiles.length - 1);
  };

  const handleDeleteFile = (idx: number) => {
    if (files.length <= 1) return;
    const target = files[idx];
    if (!window.confirm(`ファイル "${target.name}" を削除しますか？`)) return;
    const nextFiles = files.filter((_, i) => i !== idx);
    setFiles(nextFiles);
    setActiveFileIdx((cur) => Math.max(0, Math.min(cur, nextFiles.length - 1)));
  };

  const currentFile = files[activeFileIdx] ?? files[0];

  const activeFileErrorLines = useMemo(() => {
    if (!runResult || !currentFile) return [];
    return runResult.diagnostics
      .filter((d) => d.file === currentFile.name && d.severity === 'error')
      .map((d) => d.line);
  }, [runResult, currentFile]);

  const errorCountByFile = useMemo(() => {
    const map: Record<string, number> = {};
    for (const d of runResult?.diagnostics ?? []) {
      if (d.severity === 'error') {
        map[d.file] = (map[d.file] ?? 0) + 1;
      }
    }
    return map;
  }, [runResult]);

  const currentSample = VERILOG_SAMPLES.find((s) => s.id === presetId);

  return (
    <div className="vlog-root">
      {/* Control Ribbon */}
      <section className="pg-control-bar">
        <div className="pg-mode-group">
          <label className="pg-sample-label">
            授業 Verilog 例題:
            <select
              value={presetId}
              onChange={(e) => handleSelectPreset(e.target.value)}
              className="pg-select"
            >
              {presetId === FROM_CPU_ID && (
                <option value={FROM_CPU_ID}>[TinyCPU シミュレータから転送] {injectedLabel || 'プログラム'}</option>
              )}
              {VERILOG_SAMPLES.map((s) => (
                <option key={s.id} value={s.id}>
                  [{s.category}] {s.title}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="pg-transport">
          <button
            type="button"
            className="pg-btn pg-btn-success"
            onClick={() => void executeSimulation(files)}
            disabled={isSimulating}
            title="ブラウザ内の WebAssembly 版 Icarus Verilog (ivlpp → ivl → vvp) でコンパイル・実行します (Ctrl+Enter)"
          >
            {isSimulating
              ? '⏳ iverilog シミュレーション実行中...'
              : '▶ iverilog コンパイル & 実行'}
          </button>

          <button
            type="button"
            className="pg-btn pg-btn-secondary"
            onClick={handleAddNewFile}
          >
            + .v ファイル追加
          </button>
        </div>

        <div className="pg-metrics">
          <span className="pg-metric-chip">
            エンジン: <strong>Icarus Verilog 14 (Wasm)</strong>
          </span>
          {runResult && (
            <span className="pg-metric-chip">
              実行時間: <strong>{runResult.durationMs} ms</strong>
            </span>
          )}
          {parsedVcd && (
            <span className="pg-metric-chip">
              波形信号数: <strong>{parsedVcd.signals.length}</strong>
            </span>
          )}
        </div>
      </section>

      {currentSample && (
        <div className="pg-sample-desc">
          <strong>{currentSample.title}:</strong> {currentSample.description}
        </div>
      )}
      {presetId === FROM_CPU_ID && (
        <div className="pg-sample-desc">
          <strong>TinyCPU シミュレータから転送したプログラム{injectedLabel ? `（${injectedLabel}）` : ''}:</strong>{' '}
          シミュレータで入力したプログラムの機械語を ram.v の初期値に書き込み、TinyCPU の Verilog 記述（tinycpu.v ほか）を iverilog で実行しています。
        </div>
      )}

      {/* Upper Split: Multi-file Verilog Editor + iverilog/vvp Console */}
      <div className="vlog-top-grid">
        {/* Left: Multi-file Editor */}
        <section className="pg-panel vlog-editor-panel">
          <div className="vlog-file-tabs">
            {files.map((f, idx) => {
              const errCnt = errorCountByFile[f.name] ?? 0;
              return (
                <div
                  key={f.name}
                  className={`vlog-file-tab ${idx === activeFileIdx ? 'active' : ''} ${
                    errCnt > 0 ? 'has-error' : ''
                  }`}
                  onClick={() => setActiveFileIdx(idx)}
                >
                  <span className="mono">{f.name}</span>
                  {errCnt > 0 && <span className="vlog-err-dot">{errCnt}</span>}
                  {files.length > 1 && (
                    <button
                      type="button"
                      className="vlog-tab-close"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteFile(idx);
                      }}
                      title={`${f.name} を削除`}
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="vlog-cm-box">
            {currentFile && (
              <CodeEditor
                value={currentFile.content}
                onChange={handleFileContentChange}
                language="tinyc"
                activeLine={null}
                errorLines={activeFileErrorLines}
                onBuildShortcut={() => void executeSimulation(files)}
              />
            )}
          </div>
        </section>

        {/* Right: iverilog & vvp Console Output */}
        <section className="pg-panel vlog-console-panel">
          <div className="pg-panel-header">
            <span className="pg-section-title">
              iverilog / vvp コンソール ($display &amp; コンパイルログ)
            </span>
            {runResult && (
              <span
                className="mono"
                style={{
                  fontSize: '0.76rem',
                  color: runResult.success ? '#34d399' : '#f87171',
                }}
              >
                {runResult.success ? '✓ 正常終了' : `✖ エラー (${runResult.stage})`}
              </span>
            )}
          </div>

          <div className="vlog-console-body mono">
            {runResult?.command && (
              <pre className="vlog-cmd-log">{runResult.command}</pre>
            )}

            {runResult?.stderr && (
              <pre
                className={
                  runResult.success ? 'vlog-warn-log' : 'vlog-err-log'
                }
              >
                {runResult.stderr}
              </pre>
            )}

            {runResult?.stdout ? (
              <pre className="vlog-stdout-log">{runResult.stdout}</pre>
            ) : (
              runResult?.success && (
                <div className="pg-muted">(コンソール出力なし)</div>
              )
            )}
          </div>

          {runResult && runResult.diagnostics.length > 0 && (
            <div className="pg-diagnostics">
              {runResult.diagnostics.map((d, i) => (
                <div
                  key={i}
                  className={`pg-diag-item ${
                    d.severity === 'error' ? 'error' : 'warning'
                  }`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => {
                    const fIdx = files.findIndex((f) => f.name === d.file);
                    if (fIdx >= 0) setActiveFileIdx(fIdx);
                  }}
                >
                  [{d.file}:{d.line}] {d.message}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Lower Full-Width Pane: GTKWave-style Timing Chart (VCD Viewer) */}
      <section className="pg-panel vlog-wave-panel">
        <div className="pg-panel-header">
          <span className="pg-section-title">
            タイミングチャート (GTKWave 風 VCD 波形ビューア — dump.vcd)
          </span>
          <span className="pg-muted" style={{ fontSize: '0.76rem' }}>
            波形クリック: カーソル移動 ｜ マウスホイール: 拡大・縮小 ｜ Shift+ドラッグ: 左右スクロール
          </span>
        </div>

        <VcdWaveformViewer
          vcd={parsedVcd}
          rawVcdText={rawVcd}
          preferredSignals={preferredSignals}
          onLoadExternalVcd={(txt, fname) => {
            setRawVcd(txt);
            setPreferredSignals(undefined);
            setParsedVcd(parseVcd(txt));
            onShowToast?.(`${fname} を波形ビューアに読み込みました`);
          }}
        />
      </section>
    </div>
  );
};
