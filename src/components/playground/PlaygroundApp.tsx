import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  CpuState,
  STATE_NAMES,
  TinyCpuSimulator,
  toSigned16,
  disassembleWord,
  type CpuSnapshot,
  type ControlSignals,
} from '../../core/tinycpu';
import { assembleTinyAsm, type AssembleResult } from '../../core/tinyasm';
import { compileTinyC, type CompileResult } from '../../core/tinyc';
import { SAMPLE_PROGRAMS } from '../../core/samples';
import {
  CpuDatapathSvg,
  formatVal12,
  formatVal16,
  type NumberFormat,
} from './CpuDatapathSvg';
import { CodeEditor } from './CodeEditor';

type ExecGranularity = 'instruction' | 'clock';
type MiddleTab = 'trace' | 'ram' | 'listing';

const SIGNAL_GROUPS: { title: string; keys: (keyof ControlSignals)[] }[] = [
  {
    title: 'バス出力ドライバ',
    keys: ['pc2abus', 'ir2abus', 'ir2dbus', 'qtop2dbus', 'alu2dbus', 'ram2dbus', 'in2dbus'],
  },
  {
    title: 'レジスタ / RAM ラッチ',
    keys: ['pcinc', 'abus2pc', 'dbus2ir', 'dbus2qtop', 'dbus2ram', 'dbus2obuf'],
  },
  {
    title: 'スタック / ステート制御',
    keys: ['push', 'pop', 'cont', 'halt'],
  },
];

export const PlaygroundApp: React.FC = () => {
  const cpuRef = useRef<TinyCpuSimulator>(new TinyCpuSimulator());

  const [sampleId, setSampleId] = useState<string>('collatz');
  const [lang, setLang] = useState<'tinyc' | 'tinyasm'>('tinyc');
  const [cCode, setCCode] = useState<string>(SAMPLE_PROGRAMS[0].code);
  const [asmCode, setAsmCode] = useState<string>('');

  const [compileRes, setCompileRes] = useState<CompileResult | null>(null);
  const [assembleRes, setAssembleRes] = useState<AssembleResult | null>(null);
  const [snapshot, setSnapshot] = useState<CpuSnapshot>(() => cpuRef.current.getSnapshot());

  const [execMode, setExecMode] = useState<ExecGranularity>('instruction');
  const [numFormat, setNumFormat] = useState<NumberFormat>('dec');
  const [middleTab, setMiddleTab] = useState<MiddleTab>('trace');

  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [speedHz, setSpeedHz] = useState<number>(8); // steps per second
  const [breakpoints, setBreakpoints] = useState<Set<number>>(new Set());

  const [inputText, setInputText] = useState<string>('6');
  const [queueText, setQueueText] = useState<string>('');
  const [ramFilter, setRamFilter] = useState<'used' | 'all'>('used');
  const [ramBaseAddr, setRamBaseAddr] = useState<string>('0');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2400);
  }, []);

  const parseInputNumber = (raw: string): number => {
    const t = raw.trim();
    if (!t) return 0;
    if (t.toLowerCase().startsWith('0x')) {
      const n = parseInt(t, 16);
      return Number.isNaN(n) ? 0 : n & 0xffff;
    }
    const n = parseInt(t, 10);
    return Number.isNaN(n) ? 0 : n & 0xffff;
  };

  const applyInputsToCpu = useCallback((inStr: string, qStr: string) => {
    const cpu = cpuRef.current;
    const trimmedQ = qStr.trim();
    if (trimmedQ.length > 0) {
      const vals = trimmedQ
        .split(/[\s,]+/)
        .filter(Boolean)
        .map((s) => parseInputNumber(s));
      cpu.setInputQueue(vals);
      if (vals.length > 0) {
        cpu.setInput(vals[0]);
      }
    } else {
      cpu.setInputQueue([]);
      cpu.setInput(parseInputNumber(inStr));
    }
  }, []);

  // Build & load helper
  const buildAndLoad = useCallback(
    (
      targetLang: 'tinyc' | 'tinyasm',
      sourceC: string,
      sourceAsm: string,
      inStr: string,
      qStr: string
    ) => {
      setIsRunning(false);
      if (targetLang === 'tinyc') {
        const cRes = compileTinyC(sourceC);
        setCompileRes(cRes);
        if (!cRes.success) {
          setAssembleRes(null);
          return;
        }
        setAsmCode(cRes.asm);
        const aRes = assembleTinyAsm(cRes.asm);
        setAssembleRes(aRes);
        if (aRes.success) {
          cpuRef.current.loadProgram(aRes.words);
          applyInputsToCpu(inStr, qStr);
          setSnapshot(cpuRef.current.getSnapshot());
        }
      } else {
        setCompileRes(null);
        const aRes = assembleTinyAsm(sourceAsm);
        setAssembleRes(aRes);
        if (aRes.success) {
          cpuRef.current.loadProgram(aRes.words);
          applyInputsToCpu(inStr, qStr);
          setSnapshot(cpuRef.current.getSnapshot());
        }
      }
    },
    [applyInputsToCpu]
  );

  // Initialize from URL parameters on mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlMode = params.get('mode');
    if (urlMode === 'clock' || urlMode === 'instruction') {
      setExecMode(urlMode);
    }

    const urlCode = params.get('code');
    const urlLang = params.get('lang');
    const urlIn = params.get('in');
    const urlSample = params.get('sample');

    if (urlCode) {
      const targetLang = urlLang === 'tinyasm' ? 'tinyasm' : 'tinyc';
      const initIn = urlIn ?? '6';
      setLang(targetLang);
      setInputText(initIn);
      if (targetLang === 'tinyc') {
        setCCode(urlCode);
        buildAndLoad('tinyc', urlCode, '', initIn, '');
      } else {
        setAsmCode(urlCode);
        buildAndLoad('tinyasm', cCode, urlCode, initIn, '');
      }
      return;
    }

    const foundSample =
      SAMPLE_PROGRAMS.find((s) => s.id === urlSample) ?? SAMPLE_PROGRAMS[0];
    setSampleId(foundSample.id);
    setLang(foundSample.language);
    const initIn = urlIn ?? String(foundSample.defaultInput);
    const initQ = foundSample.inputQueue ? foundSample.inputQueue.join(', ') : '';
    setInputText(initIn);
    setQueueText(initQ);

    if (foundSample.language === 'tinyc') {
      setCCode(foundSample.code);
      buildAndLoad('tinyc', foundSample.code, '', initIn, initQ);
    } else {
      setAsmCode(foundSample.code);
      buildAndLoad('tinyasm', cCode, foundSample.code, initIn, initQ);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectSample = (id: string) => {
    const found = SAMPLE_PROGRAMS.find((s) => s.id === id);
    if (!found) return;
    setSampleId(found.id);
    setLang(found.language);
    const initIn = String(found.defaultInput);
    const initQ = found.inputQueue ? found.inputQueue.join(', ') : '';
    setInputText(initIn);
    setQueueText(initQ);
    setBreakpoints(new Set());

    if (found.language === 'tinyc') {
      setCCode(found.code);
      buildAndLoad('tinyc', found.code, '', initIn, initQ);
    } else {
      setAsmCode(found.code);
      buildAndLoad('tinyasm', cCode, found.code, initIn, initQ);
    }
  };

  const handleBuildClick = () => {
    buildAndLoad(lang, cCode, asmCode, inputText, queueText);
    showToast(lang === 'tinyc' ? 'コンパイル & メモリロード完了' : 'アセンブル & メモリロード完了');
  };

  const handleReset = () => {
    setIsRunning(false);
    cpuRef.current.reset(true);
    applyInputsToCpu(inputText, queueText);
    setSnapshot(cpuRef.current.getSnapshot());
  };

  const handleStepClock = useCallback(() => {
    const snap = cpuRef.current.stepClock(true);
    setSnapshot(snap);
    if (snap.halted) {
      setIsRunning(false);
    }
    return snap;
  }, []);

  const handleStepInstruction = useCallback(() => {
    const snap = cpuRef.current.stepInstruction();
    setSnapshot(snap);
    if (snap.halted) {
      setIsRunning(false);
    }
    return snap;
  }, []);

  const handlePrimaryStep = () => {
    setIsRunning(false);
    if (execMode === 'clock') {
      handleStepClock();
    } else {
      handleStepInstruction();
    }
  };

  // Auto-run timer loop
  useEffect(() => {
    if (!isRunning) return;
    const intervalMs = Math.max(8, Math.round(1000 / speedHz));
    const timer = window.setInterval(() => {
      const cpu = cpuRef.current;
      if (cpu.halted) {
        setIsRunning(false);
        return;
      }

      // If multiple steps per tick needed for turbo speeds (> 60 Hz)
      const batch = speedHz > 60 ? Math.ceil(speedHz / 60) : 1;
      let latestSnap = cpu.getSnapshot();

      for (let i = 0; i < batch; i++) {
        latestSnap =
          execMode === 'clock' ? cpu.stepClock(true) : cpu.stepInstruction();
        const checkAddr =
          latestSnap.cs === CpuState.FETCHA ? latestSnap.pcout : latestSnap.currentInstrAddr;
        if (
          latestSnap.halted ||
          (breakpoints.has(checkAddr) &&
            (execMode === 'instruction' || latestSnap.cs === CpuState.FETCHA))
        ) {
          setIsRunning(false);
          break;
        }
      }
      setSnapshot(latestSnap);
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [isRunning, speedHz, execMode, breakpoints]);

  // Update CPU input port live when user edits inputText / toggles switch bits
  const handleInputChange = (newText: string) => {
    setInputText(newText);
    if (!queueText.trim()) {
      cpuRef.current.setInput(parseInputNumber(newText));
      setSnapshot(cpuRef.current.getSnapshot());
    }
  };

  const handleQueueChange = (newQ: string) => {
    setQueueText(newQ);
    applyInputsToCpu(inputText, newQ);
    setSnapshot(cpuRef.current.getSnapshot());
  };

  const handleToggleInputBit = (bit: number) => {
    const cur = snapshot.inPort & 0xffff;
    const toggled = (cur ^ (1 << bit)) & 0xffff;
    setQueueText('');
    setInputText(String(toSigned16(toggled)));
    cpuRef.current.setInputQueue([]);
    cpuRef.current.setInput(toggled);
    setSnapshot(cpuRef.current.getSnapshot());
  };

  const toggleBreakpoint = (addr: number) => {
    setBreakpoints((prev) => {
      const next = new Set(prev);
      if (next.has(addr)) next.delete(addr);
      else next.add(addr);
      return next;
    });
  };

  // Reverse label lookup map: address -> label names
  const labelsByAddr = useMemo(() => {
    const map = new Map<number, string[]>();
    if (!assembleRes) return map;
    for (const [name, addr] of Object.entries(assembleRes.labels)) {
      const list = map.get(addr) ?? [];
      list.push(name);
      map.set(addr, list);
    }
    return map;
  }, [assembleRes]);

  // Determine highlighted address & editor active line
  const highlightedAddr =
    snapshot.cs === CpuState.IDLE || snapshot.cs === CpuState.FETCHA
      ? snapshot.pcout
      : snapshot.currentInstrAddr;

  const activeEditorLine = useMemo(() => {
    if (!assembleRes) return null;
    const asmLine = assembleRes.addrToLine[highlightedAddr];
    if (!asmLine) return null;
    if (lang === 'tinyasm') return asmLine;
    if (compileRes && compileRes.asmLineToC[asmLine]) {
      return compileRes.asmLineToC[asmLine];
    }
    return null;
  }, [assembleRes, compileRes, highlightedAddr, lang]);

  const editorDiagnostics = useMemo(() => {
    const list: { line: number; severity: 'error' | 'warning'; message: string }[] = [];
    if (lang === 'tinyc' && compileRes) {
      for (const d of compileRes.diagnostics) {
        list.push({ line: d.line, severity: d.severity, message: `[TINYC 行${d.line}] ${d.message}` });
      }
    }
    if (assembleRes) {
      for (const d of assembleRes.diagnostics) {
        const mappedLine =
          lang === 'tinyc' && compileRes?.asmLineToC[d.line]
            ? compileRes.asmLineToC[d.line]
            : d.line;
        list.push({
          line: mappedLine,
          severity: d.severity,
          message: `[TINYASM 行${d.line}] ${d.message}`,
        });
      }
    }
    return list;
  }, [lang, compileRes, assembleRes]);

  const errorLineNums = useMemo(
    () =>
      editorDiagnostics
        .filter((d) => d.severity === 'error')
        .map((d) => d.line),
    [editorDiagnostics]
  );

  const handleSwitchToEditGeneratedAsm = () => {
    if (!asmCode.trim()) return;
    setLang('tinyasm');
    buildAndLoad('tinyasm', cCode, asmCode, inputText, queueText);
    showToast('生成されたTINYASMコードをエディタに読み込みました');
  };

  const handleShareUrl = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('lang', lang);
    url.searchParams.set('mode', execMode);
    url.searchParams.set('in', inputText);
    url.searchParams.set('code', lang === 'tinyc' ? cCode : asmCode);
    url.searchParams.delete('sample');
    navigator.clipboard?.writeText(url.toString());
    showToast('共有用URLをクリップボードにコピーしました');
  };

  // RAM table rows
  const ramRows = useMemo(() => {
    const mem = cpuRef.current.mem;
    const rows: { addr: number; val: number; labels: string[] }[] = [];
    if (ramFilter === 'used') {
      const maxProg = assembleRes ? assembleRes.words.length : 0;
      const seen = new Set<number>();
      for (let a = 0; a < Math.max(maxProg, 16); a++) {
        seen.add(a);
      }
      for (let a = 0; a < 4096; a++) {
        if (mem[a] !== 0 || labelsByAddr.has(a)) {
          seen.add(a);
        }
      }
      const sorted = Array.from(seen).sort((x, y) => x - y);
      for (const a of sorted) {
        rows.push({ addr: a, val: mem[a], labels: labelsByAddr.get(a) ?? [] });
      }
    } else {
      const start = Math.max(0, Math.min(4032, parseInputNumber(ramBaseAddr) & 0xfff));
      for (let a = start; a < Math.min(4096, start + 64); a++) {
        rows.push({ addr: a, val: mem[a], labels: labelsByAddr.get(a) ?? [] });
      }
    }
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot, assembleRes, ramFilter, ramBaseAddr, labelsByAddr]);

  const currentSample = SAMPLE_PROGRAMS.find((s) => s.id === sampleId);

  return (
    <div className="pg-root">
      {/* Top Header & Navigation */}
      <header className="pg-topbar">
        <div className="pg-brand">
          <a href="/" className="pg-home-link" title="ドキュメントトップへ戻る">
            ← TINYCPU Docs
          </a>
          <h1 className="pg-title">TINYCPU Playground</h1>
          <span className="pg-badge">16-bit Stack Machine IDE &amp; Cycle Visualizer</span>
        </div>

        <div className="pg-top-actions">
          <label className="pg-sample-label">
            例題プログラム:
            <select
              value={sampleId}
              onChange={(e) => handleSelectSample(e.target.value)}
              className="pg-select"
            >
              {SAMPLE_PROGRAMS.map((s) => (
                <option key={s.id} value={s.id}>
                  [{s.language.toUpperCase()}] {s.title}
                </option>
              ))}
            </select>
          </label>

          <button type="button" className="pg-btn pg-btn-ghost" onClick={handleShareUrl}>
            URL共有
          </button>
        </div>
      </header>

      {/* Main Control Ribbon */}
      <section className="pg-control-bar">
        {/* Granularity Mode Switcher */}
        <div className="pg-mode-group">
          <span className="pg-group-label">表示・実行モード:</span>
          <div className="pg-segmented">
            <button
              type="button"
              className={execMode === 'instruction' ? 'active' : ''}
              onClick={() => setExecMode('instruction')}
              title="1命令 (3〜4クロック) 単位でテンポよくステップ実行します"
            >
              命令ステップモード
            </button>
            <button
              type="button"
              className={execMode === 'clock' ? 'active' : ''}
              onClick={() => setExecMode('clock')}
              title="1クロック立ち上がりごとに IDLE→FETCHA→FETCHB→EXECA(→EXECB) と制御信号・バス遷移を観察します"
            >
              クロック詳細モード
            </button>
          </div>
        </div>

        {/* Transport Controls */}
        <div className="pg-transport">
          <button
            type="button"
            className="pg-btn pg-btn-secondary"
            onClick={handleReset}
            title="CPUとRAMを初期ロード状態にリセットします"
          >
            ⟲ Reset
          </button>

          <button
            type="button"
            className="pg-btn pg-btn-primary"
            onClick={handlePrimaryStep}
            disabled={snapshot.halted && snapshot.cs === CpuState.IDLE}
          >
            {execMode === 'clock' ? '⏭ Step (+1 クロック)' : '⏭ Step (+1 命令)'}
          </button>

          <button
            type="button"
            className="pg-btn pg-btn-secondary"
            onClick={() => {
              setIsRunning(false);
              if (execMode === 'clock') handleStepInstruction();
              else handleStepClock();
            }}
            disabled={snapshot.halted && snapshot.cs === CpuState.IDLE}
            title={
              execMode === 'clock'
                ? '現在の命令が完了するまで進めます'
                : '1クロックだけ細かく進めます'
            }
          >
            {execMode === 'clock' ? '+1 命令完了まで' : '+1 クロック'}
          </button>

          <button
            type="button"
            className={`pg-btn ${isRunning ? 'pg-btn-warning' : 'pg-btn-success'}`}
            onClick={() => setIsRunning((r) => !r)}
            disabled={snapshot.halted && !isRunning}
          >
            {isRunning ? '⏸ Pause (一時停止)' : '▶ Run (連続実行)'}
          </button>

          <label className="pg-speed-ctrl">
            <span>速度: {speedHz} Hz</span>
            <input
              type="range"
              min={1}
              max={120}
              value={speedHz}
              onChange={(e) => setSpeedHz(Number(e.target.value))}
            />
          </label>
        </div>

        {/* Status Metrics & Number Format */}
        <div className="pg-metrics">
          <span className="pg-metric-chip">
            Clock: <strong>{snapshot.clockCount}</strong>
          </span>
          <span className="pg-metric-chip">
            実行命令数: <strong>{snapshot.instructionCount}</strong>
          </span>
          <span className="pg-metric-chip">
            状態: <strong>{STATE_NAMES[snapshot.cs]}</strong>
            {snapshot.halted ? ' (HALT)' : ''}
          </span>

          <div className="pg-segmented pg-segmented-sm">
            {(['dec', 'hex', 'bin'] as NumberFormat[]).map((fmt) => (
              <button
                key={fmt}
                type="button"
                className={numFormat === fmt ? 'active' : ''}
                onClick={() => setNumFormat(fmt)}
              >
                {fmt.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </section>

      {currentSample && (
        <div className="pg-sample-desc">
          <strong>{currentSample.title}:</strong> {currentSample.description}
        </div>
      )}

      {/* 3-Column Workspace */}
      <main className="pg-grid">
        {/* ================= LEFT COLUMN: EDITOR ================= */}
        <section className="pg-panel pg-panel-editor">
          <div className="pg-panel-header">
            <div className="pg-tabs">
              <button
                type="button"
                className={lang === 'tinyc' ? 'active' : ''}
                onClick={() => {
                  setLang('tinyc');
                  buildAndLoad('tinyc', cCode, asmCode, inputText, queueText);
                }}
              >
                TINYC (コンパイラ)
              </button>
              <button
                type="button"
                className={lang === 'tinyasm' ? 'active' : ''}
                onClick={() => {
                  const targetAsm = asmCode || compileRes?.asm || '';
                  setAsmCode(targetAsm);
                  setLang('tinyasm');
                  buildAndLoad('tinyasm', cCode, targetAsm, inputText, queueText);
                }}
              >
                TINYASM (アセンブラ)
              </button>
            </div>

            <button
              type="button"
              className="pg-btn pg-btn-accent"
              onClick={handleBuildClick}
              title="Ctrl+Enter / Cmd+Enter でも実行できます"
            >
              {lang === 'tinyc' ? '⚡ コンパイル & ロード' : '⚡ アセンブル & ロード'}
            </button>
          </div>

          <div className="pg-editor-body">
            <CodeEditor
              value={lang === 'tinyc' ? cCode : asmCode}
              onChange={(val) => (lang === 'tinyc' ? setCCode(val) : setAsmCode(val))}
              language={lang}
              activeLine={activeEditorLine}
              errorLines={errorLineNums}
              onBuildShortcut={handleBuildClick}
            />
          </div>

          {lang === 'tinyc' && compileRes?.success && (
            <div className="pg-generated-asm-preview">
              <div className="pg-sub-header">
                <span>コンパイル結果 (生成された TINYASM コード)</span>
                <button
                  type="button"
                  className="pg-link-btn"
                  onClick={handleSwitchToEditGeneratedAsm}
                >
                  TINYASMタブで直接編集 →
                </button>
              </div>
              <pre className="pg-asm-readonly">{compileRes.asm}</pre>
            </div>
          )}

          {/* Diagnostics Box */}
          <div className="pg-diagnostics">
            {editorDiagnostics.length === 0 ? (
              <div className="pg-diag-ok">
                ✓ エラーなし（{assembleRes?.words.length ?? 0} ワード / 4096 ワード使用）
              </div>
            ) : (
              editorDiagnostics.map((d, i) => (
                <div
                  key={i}
                  className={`pg-diag-item ${d.severity === 'error' ? 'error' : 'warning'}`}
                >
                  {d.severity === 'error' ? '✖ ' : '⚠ '}
                  {d.message}
                </div>
              ))
            )}
          </div>
        </section>

        {/* ================= MIDDLE COLUMN: MACHINE TRACE & RAM ================= */}
        <section className="pg-panel pg-panel-middle">
          <div className="pg-panel-header">
            <div className="pg-tabs">
              <button
                type="button"
                className={middleTab === 'trace' ? 'active' : ''}
                onClick={() => setMiddleTab('trace')}
              >
                機械語トレース
              </button>
              <button
                type="button"
                className={middleTab === 'ram' ? 'active' : ''}
                onClick={() => setMiddleTab('ram')}
              >
                RAM (4096w)
              </button>
              <button
                type="button"
                className={middleTab === 'listing' ? 'active' : ''}
                onClick={() => setMiddleTab('listing')}
              >
                tinyasm / mac2mem
              </button>
            </div>
          </div>

          {middleTab === 'trace' && (
            <div className="pg-table-scroll">
              <div className="pg-trace-hint">
                行クリックでブレークポイント (●) を設定できます。現在位置がハイライトされます。
              </div>
              <table className="pg-table">
                <thead>
                  <tr>
                    <th style={{ width: '30px' }}>BP</th>
                    <th style={{ width: '58px' }}>番地</th>
                    <th style={{ width: '68px' }}>機械語</th>
                    <th>ラベル / 命令・データ</th>
                    <th style={{ width: '64px' }}>現在値</th>
                  </tr>
                </thead>
                <tbody>
                  {(assembleRes?.lines ?? [])
                    .filter((l) => l.address !== null)
                    .map((line) => {
                      const addr = line.address!;
                      const isCur = addr === highlightedAddr;
                      const hasBp = breakpoints.has(addr);
                      const liveWord = cpuRef.current.mem[addr] ?? line.word ?? 0;
                      const lbls = labelsByAddr.get(addr);
                      const wasModified = snapshot.lastModifiedRamAddr === addr;

                      return (
                        <tr
                          key={addr}
                          onClick={() => toggleBreakpoint(addr)}
                          className={`${isCur ? 'row-active-pc' : ''} ${
                            wasModified ? 'row-ram-modified' : ''
                          }`}
                        >
                          <td className="bp-cell">{hasBp ? '🔴' : '·'}</td>
                          <td className="mono">
                            {addr.toString(16).toUpperCase().padStart(3, '0')}
                          </td>
                          <td className="mono">
                            {liveWord.toString(16).toUpperCase().padStart(4, '0')}
                          </td>
                          <td className="mono asm-col">
                            {lbls && lbls.length > 0 && (
                              <span className="lbl-tag">{lbls.join(', ')}:</span>
                            )}{' '}
                            {line.rawLine.replace(/^\s*[A-Za-z_]\w*\s*:/, '').trim()}
                          </td>
                          <td className="mono val-col">{toSigned16(liveWord)}</td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}

          {middleTab === 'ram' && (
            <div className="pg-table-scroll">
              <div className="pg-ram-toolbar">
                <div className="pg-segmented pg-segmented-sm">
                  <button
                    type="button"
                    className={ramFilter === 'used' ? 'active' : ''}
                    onClick={() => setRamFilter('used')}
                  >
                    使用領域・非ゼロのみ
                  </button>
                  <button
                    type="button"
                    className={ramFilter === 'all' ? 'active' : ''}
                    onClick={() => setRamFilter('all')}
                  >
                    指定番地から64語
                  </button>
                </div>
                {ramFilter === 'all' && (
                  <input
                    type="text"
                    value={ramBaseAddr}
                    onChange={(e) => setRamBaseAddr(e.target.value)}
                    placeholder="開始番地 (例: 0x000)"
                    className="pg-input-sm"
                  />
                )}
              </div>

              <table className="pg-table">
                <thead>
                  <tr>
                    <th>Addr</th>
                    <th>ラベル</th>
                    <th>Hex</th>
                    <th>Signed Dec</th>
                    <th>逆アセンブル</th>
                  </tr>
                </thead>
                <tbody>
                  {ramRows.map((r) => (
                    <tr
                      key={r.addr}
                      className={`${
                        snapshot.lastModifiedRamAddr === r.addr ? 'row-ram-modified' : ''
                      } ${r.addr === snapshot.pcout ? 'row-active-pc' : ''}`}
                    >
                      <td className="mono">
                        0x{r.addr.toString(16).toUpperCase().padStart(3, '0')}
                      </td>
                      <td className="mono">
                        {r.labels.length ? (
                          <span className="lbl-tag">{r.labels.join(', ')}</span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="mono">
                        0x{r.val.toString(16).toUpperCase().padStart(4, '0')}
                      </td>
                      <td className="mono">{toSigned16(r.val)}</td>
                      <td className="mono">{disassembleWord(r.val, labelsByAddr)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {middleTab === 'listing' && (
            <div className="pg-listing-pane">
              <div className="pg-listing-block">
                <div className="pg-sub-header">
                  <span>tinyasm アセンブル結果</span>
                  <button
                    type="button"
                    className="pg-link-btn"
                    onClick={() => {
                      navigator.clipboard?.writeText(assembleRes?.listing ?? '');
                      showToast('アセンブル結果をコピーしました');
                    }}
                  >
                    コピー
                  </button>
                </div>
                <pre>{assembleRes?.listing ?? ''}</pre>
              </div>

              <div className="pg-listing-block">
                <div className="pg-sub-header">
                  <span>mac2mem 出力 (ram.v 初期化用 Verilog 記述)</span>
                  <button
                    type="button"
                    className="pg-link-btn"
                    onClick={() => {
                      navigator.clipboard?.writeText(assembleRes?.verilogMem ?? '');
                      showToast('Verilog メモリ初期化コードをコピーしました');
                    }}
                  >
                    コピー
                  </button>
                </div>
                <pre>{assembleRes?.verilogMem ?? ''}</pre>
              </div>
            </div>
          )}
        </section>

        {/* ================= RIGHT COLUMN: CPU VISUALIZER, STACK, I/O ================= */}
        <section className="pg-panel pg-panel-visualizer">
          <div className="pg-panel-header">
            <span className="pg-section-title">TINYCPU 内部回路 &amp; データバス動作</span>
            <span className="pg-pc-summary mono">
              PC={formatVal12(snapshot.pcout, 'hex')} | IR={formatVal16(snapshot.irout, 'hex')}
            </span>
          </div>

          <CpuDatapathSvg
            snapshot={snapshot}
            format={numFormat}
            labelsByAddr={labelsByAddr}
          />

          {/* I/O Panel (FPGA Board Switches & Virtual LCD) */}
          <div className="pg-io-grid">
            {/* IN Port */}
            <div className="pg-subcard">
              <div className="pg-subcard-title">入力ポート (IN 命令)</div>
              <div className="pg-in-row">
                <label>
                  現在値:
                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => handleInputChange(e.target.value)}
                    className="pg-input-sm"
                    placeholder="例: 6 または 0x0006"
                  />
                </label>
                <span className="mono pg-in-hex">
                  ({formatVal16(snapshot.inPort, 'hex')})
                </span>
              </div>

              <label className="pg-queue-label">
                連続入力キュー (カンマ区切り・任意):
                <input
                  type="text"
                  value={queueText}
                  onChange={(e) => handleQueueChange(e.target.value)}
                  className="pg-input-full"
                  placeholder="複数回 IN を呼ぶ場合 (例: 48, 18)"
                />
              </label>

              <div className="pg-dip-switches" title="クリックで各ビットをON/OFFできます">
                {Array.from({ length: 8 }, (_, idx) => 7 - idx).map((bit) => {
                  const on = ((snapshot.inPort >>> bit) & 1) === 1;
                  return (
                    <button
                      key={bit}
                      type="button"
                      onClick={() => handleToggleInputBit(bit)}
                      className={`dip-btn ${on ? 'on' : ''}`}
                    >
                      <span>b{bit}</span>
                      <strong>{on ? '1' : '0'}</strong>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* OUT Port & LCD */}
            <div className="pg-subcard">
              <div className="pg-subcard-title">出力バッファ obuf0 (OUT 命令 / LCD)</div>
              <div className="pg-lcd-screen">
                <div className="pg-lcd-main">
                  <span>OUT:</span>
                  <strong>{toSigned16(snapshot.out)}</strong>
                  <small>({formatVal16(snapshot.out, 'hex')})</small>
                </div>
                <div className="pg-lcd-sub mono">
                  PC:{snapshot.pcout.toString(16).toUpperCase().padStart(3, '0')}{' '}
                  IR:{snapshot.irout.toString(16).toUpperCase().padStart(4, '0')}{' '}
                  TOP:{snapshot.qtop.toString(16).toUpperCase().padStart(4, '0')}
                </div>
              </div>

              <div className="pg-out-history">
                <span className="pg-out-hist-label">
                  出力履歴 ({snapshot.outHistory.length} 件):
                </span>
                <div className="pg-out-chips">
                  {snapshot.outHistory.length === 0 ? (
                    <span className="pg-muted">まだ OUT 出力はありません</span>
                  ) : (
                    snapshot.outHistory.map((item, idx) => (
                      <span
                        key={idx}
                        className="pg-out-chip"
                        title={`Clock ${item.clock}, PC=0x${item.pc
                          .toString(16)
                          .toUpperCase()
                          .padStart(3, '0')}, Hex=${formatVal16(item.value, 'hex')}`}
                      >
                        {numFormat === 'hex'
                          ? formatVal16(item.value, 'hex')
                          : toSigned16(item.value)}
                      </span>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Split: 8-Stage Hardware Stack & 17 Control Signals */}
          <div className="pg-hw-details-grid">
            {/* 8-element Stack */}
            <div className="pg-subcard">
              <div className="pg-subcard-title">
                8段データスタック (stack0: q[0]〜q[7])
              </div>
              <div className="pg-stack-list">
                {snapshot.stack.map((val, idx) => {
                  const isActiveSlot = idx < snapshot.stackDepth;
                  return (
                    <div
                      key={idx}
                      className={`pg-stack-row ${idx === 0 ? 'top' : ''} ${
                        isActiveSlot ? 'occupied' : ''
                      }`}
                    >
                      <span className="stack-idx">
                        q[{idx}] {idx === 0 ? '(qtop)' : idx === 1 ? '(qnext)' : ''}
                      </span>
                      <span className="mono stack-hex">{formatVal16(val, 'hex')}</span>
                      <span className="mono stack-dec">{toSigned16(val)}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 17 Control Signals */}
            <div className="pg-subcard">
              <div className="pg-subcard-title">制御信号デコーダ (17 signals)</div>
              <div className="pg-signals-groups">
                {SIGNAL_GROUPS.map((grp) => (
                  <div key={grp.title} className="pg-sig-group">
                    <div className="pg-sig-group-label">{grp.title}</div>
                    <div className="pg-sig-badges">
                      {grp.keys.map((k) => {
                        const on = snapshot.signals[k];
                        return (
                          <span key={k} className={`sig-badge ${on ? 'on' : ''}`}>
                            {k}={on ? '1' : '0'}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      {toastMsg && <div className="pg-toast">{toastMsg}</div>}
    </div>
  );
};
