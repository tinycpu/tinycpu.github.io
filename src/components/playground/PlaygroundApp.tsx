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
import {
  parseMachineCode,
  generateStandaloneIverilog,
  type MachineCodeParseResult,
} from '../../core/machineCode';
import { SAMPLE_PROGRAMS, type InputLanguage } from '../../core/samples';
import {
  CpuDatapathSvg,
  formatVal12,
  formatVal16,
  type NumberFormat,
} from './CpuDatapathSvg';
import { CodeEditor } from './CodeEditor';
import { VerilogPlayground } from '../verilog/VerilogPlayground';

type TopWorkspaceMode = 'cpu' | 'verilog';
type ExecGranularity = 'instruction' | 'clock';
type MiddleTab = 'trace' | 'ram' | 'iverilog';

const SIGNAL_GROUPS: { title: string; keys: (keyof ControlSignals)[] }[] = [
  {
    title: 'バス出力 (abus / dbus)',
    keys: ['pc2abus', 'ir2abus', 'ram2dbus', 'ir2dbus', 'stack2dbus', 'alu2dbus'],
  },
  {
    title: 'レジスタ / メモリ書き込み',
    keys: ['pcinc', 'abus2pc', 'dbus2ir', 'dbus2stack', 'dbus2ram', 'dbus2out'],
  },
  {
    title: 'スタック / ステート制御',
    keys: ['push', 'pop', 'halt'],
  },
];

interface TraceRow {
  address: number;
  initialWord: number;
  text: string;
}

export const PlaygroundApp: React.FC = () => {
  const cpuRef = useRef<TinyCpuSimulator>(new TinyCpuSimulator());

  const [workspaceMode, setWorkspaceMode] = useState<TopWorkspaceMode>('cpu');
  const [injectedVerilogReq, setInjectedVerilogReq] = useState<{
    verilogMem: string;
    nonce: number;
    label?: string;
  } | null>(null);

  const [sampleId, setSampleId] = useState<string>('collatz');
  const [lang, setLang] = useState<InputLanguage>('tinyc');
  const [cCode, setCCode] = useState<string>(SAMPLE_PROGRAMS[0].code);
  const [asmCode, setAsmCode] = useState<string>('');
  const [macCode, setMacCode] = useState<string>('');

  const [compileRes, setCompileRes] = useState<CompileResult | null>(null);
  const [assembleRes, setAssembleRes] = useState<AssembleResult | null>(null);
  const [macRes, setMacRes] = useState<MachineCodeParseResult | null>(null);
  const [snapshot, setSnapshot] = useState<CpuSnapshot>(() => cpuRef.current.getSnapshot());

  const [execMode, setExecMode] = useState<ExecGranularity>('instruction');
  const [numFormat, setNumFormat] = useState<NumberFormat>('dec');
  const [middleTab, setMiddleTab] = useState<MiddleTab>('trace');
  const [previewSubTab, setPreviewSubTab] = useState<'asm' | 'mac'>('asm');
  const [showRefModal, setShowRefModal] = useState<boolean>(false);

  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [speedHz, setSpeedHz] = useState<number>(8);
  const [breakpoints, setBreakpoints] = useState<Set<number>>(new Set());

  const [ramFilter, setRamFilter] = useState<'used' | 'all'>('used');
  const [ramBaseAddr, setRamBaseAddr] = useState<string>('0');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2400);
  }, []);

  const parseNum = (raw: string): number => {
    const t = raw.trim();
    if (!t) return 0;
    if (t.toLowerCase().startsWith('0x')) {
      const n = parseInt(t, 16);
      return Number.isNaN(n) ? 0 : n & 0xffff;
    }
    const n = parseInt(t, 10);
    return Number.isNaN(n) ? 0 : n & 0xffff;
  };

  // Build & Load pipeline for any of the 3 input languages
  const buildAndLoad = useCallback(
    (targetLang: InputLanguage, srcC: string, srcAsm: string, srcMac: string) => {
      setIsRunning(false);
      if (targetLang === 'tinyc') {
        const cRes = compileTinyC(srcC);
        setCompileRes(cRes);
        setMacRes(null);
        if (!cRes.success) {
          setAssembleRes(null);
          return;
        }
        setAsmCode(cRes.asm);
        const aRes = assembleTinyAsm(cRes.asm);
        setAssembleRes(aRes);
        if (aRes.success) {
          setMacCode(aRes.machineCodeText);
          cpuRef.current.loadProgram(aRes.words);
          setSnapshot(cpuRef.current.getSnapshot());
        }
      } else if (targetLang === 'tinyasm') {
        setCompileRes(null);
        setMacRes(null);
        const aRes = assembleTinyAsm(srcAsm);
        setAssembleRes(aRes);
        if (aRes.success) {
          setMacCode(aRes.machineCodeText);
          cpuRef.current.loadProgram(aRes.words);
          setSnapshot(cpuRef.current.getSnapshot());
        }
      } else {
        setCompileRes(null);
        setAssembleRes(null);
        const mRes = parseMachineCode(srcMac);
        setMacRes(mRes);
        if (mRes.success) {
          cpuRef.current.loadProgram(mRes.words);
          setSnapshot(cpuRef.current.getSnapshot());
        }
      }
    },
    []
  );

  // Initialize from URL parameters on mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlTab = params.get('tab');
    if (urlTab === 'verilog' || urlTab === 'iverilog') {
      setWorkspaceMode('verilog');
    }
    const urlMode = params.get('mode');
    if (urlMode === 'clock' || urlMode === 'instruction') {
      setExecMode(urlMode);
    }

    const urlCode = params.get('code');
    const urlLang = params.get('lang') as InputLanguage | null;
    const urlSample = params.get('sample');

    if (urlCode) {
      const targetLang: InputLanguage =
        urlLang === 'tinyasm' || urlLang === 'machine' ? urlLang : 'tinyc';
      setLang(targetLang);
      if (targetLang === 'tinyc') {
        setCCode(urlCode);
        buildAndLoad('tinyc', urlCode, '', '');
      } else if (targetLang === 'tinyasm') {
        setAsmCode(urlCode);
        buildAndLoad('tinyasm', '', urlCode, '');
      } else {
        setMacCode(urlCode);
        buildAndLoad('machine', '', '', urlCode);
      }
      return;
    }

    const foundSample =
      SAMPLE_PROGRAMS.find((s) => s.id === urlSample) ?? SAMPLE_PROGRAMS[0];
    setSampleId(foundSample.id);
    setLang(foundSample.language);

    if (foundSample.language === 'tinyc') {
      setCCode(foundSample.code);
      buildAndLoad('tinyc', foundSample.code, '', '');
    } else if (foundSample.language === 'tinyasm') {
      setAsmCode(foundSample.code);
      buildAndLoad('tinyasm', '', foundSample.code, '');
    } else {
      setMacCode(foundSample.code);
      buildAndLoad('machine', '', '', foundSample.code);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectSample = (id: string) => {
    const found = SAMPLE_PROGRAMS.find((s) => s.id === id);
    if (!found) return;
    setSampleId(found.id);
    setLang(found.language);
    setBreakpoints(new Set());

    if (found.language === 'tinyc') {
      setCCode(found.code);
      buildAndLoad('tinyc', found.code, '', '');
    } else if (found.language === 'tinyasm') {
      setAsmCode(found.code);
      buildAndLoad('tinyasm', '', found.code, '');
    } else {
      setMacCode(found.code);
      buildAndLoad('machine', '', '', found.code);
    }
  };

  const handleSwitchTab = (nextLang: InputLanguage) => {
    if (nextLang === lang) return;
    let nextAsm = asmCode;
    let nextMac = macCode;

    if (nextLang === 'tinyasm' && !nextAsm.trim() && compileRes?.asm) {
      nextAsm = compileRes.asm;
      setAsmCode(nextAsm);
    }
    if (nextLang === 'machine' && !nextMac.trim() && assembleRes?.machineCodeText) {
      nextMac = assembleRes.machineCodeText;
      setMacCode(nextMac);
    }

    setLang(nextLang);
    buildAndLoad(nextLang, cCode, nextAsm, nextMac);
  };

  const handleBuildClick = () => {
    buildAndLoad(lang, cCode, asmCode, macCode);
    const labelMap: Record<InputLanguage, string> = {
      tinyc: 'TINYC コンパイル → アセンブル → メモリロード完了',
      tinyasm: 'TINYASM アセンブル → メモリロード完了',
      machine: '機械語コードのメモリロード完了',
    };
    showToast(labelMap[lang]);
  };

  const handleReset = () => {
    setIsRunning(false);
    cpuRef.current.reset(true);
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

      const batch = speedHz > 60 ? Math.ceil(speedHz / 60) : 1;
      let latestSnap = cpu.getSnapshot();

      for (let i = 0; i < batch; i++) {
        latestSnap =
          execMode === 'clock' ? cpu.stepClock(true) : cpu.stepInstruction();
        const checkAddr =
          latestSnap.cs === CpuState.FETCH ? latestSnap.pcout : latestSnap.currentInstrAddr;
        if (
          latestSnap.halted ||
          (breakpoints.has(checkAddr) &&
            (execMode === 'instruction' || latestSnap.cs === CpuState.FETCH))
        ) {
          setIsRunning(false);
          break;
        }
      }
      setSnapshot(latestSnap);
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [isRunning, speedHz, execMode, breakpoints]);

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

  const highlightedAddr =
    snapshot.cs === CpuState.IDLE || snapshot.cs === CpuState.FETCH
      ? snapshot.pcout
      : snapshot.currentInstrAddr;

  const activeEditorLine = useMemo(() => {
    if (lang === 'machine') {
      return macRes?.addrToLine[highlightedAddr] ?? null;
    }
    if (!assembleRes) return null;
    const asmLine = assembleRes.addrToLine[highlightedAddr];
    if (!asmLine) return null;
    if (lang === 'tinyasm') return asmLine;
    if (compileRes && compileRes.asmLineToC[asmLine]) {
      return compileRes.asmLineToC[asmLine];
    }
    return null;
  }, [lang, assembleRes, compileRes, macRes, highlightedAddr]);

  const editorDiagnostics = useMemo(() => {
    const list: { line: number; severity: 'error' | 'warning'; message: string }[] = [];
    if (lang === 'tinyc' && compileRes) {
      for (const d of compileRes.diagnostics) {
        list.push({ line: d.line, severity: d.severity, message: `[TINYC 行${d.line}] ${d.message}` });
      }
    }
    if ((lang === 'tinyc' || lang === 'tinyasm') && assembleRes) {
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
    if (lang === 'machine' && macRes) {
      for (const d of macRes.diagnostics) {
        list.push({
          line: d.line,
          severity: d.severity,
          message: `[機械語 行${d.line}] ${d.message}`,
        });
      }
    }
    return list;
  }, [lang, compileRes, assembleRes, macRes]);

  const errorLineNums = useMemo(
    () => editorDiagnostics.filter((d) => d.severity === 'error').map((d) => d.line),
    [editorDiagnostics]
  );

  // Unified Trace Rows across TINYC / TINYASM / Machine Code
  const traceRows: TraceRow[] = useMemo(() => {
    if (lang === 'machine' && macRes) {
      return macRes.entries.map((e) => ({
        address: e.address,
        initialWord: e.word,
        text: e.comment ? `${disassembleWord(e.word)}  // ${e.comment}` : disassembleWord(e.word),
      }));
    }
    if (assembleRes) {
      return assembleRes.lines
        .filter((l) => l.address !== null)
        .map((l) => ({
          address: l.address!,
          initialWord: l.word ?? 0,
          text: l.rawLine.replace(/^\s*[A-Za-z_]\w*\s*:/, '').trim(),
        }));
    }
    return [];
  }, [lang, assembleRes, macRes]);

  const verilogMemText = assembleRes?.verilogMem ?? macRes?.verilogMem ?? '';
  const standaloneVerilog = useMemo(
    () => (verilogMemText ? generateStandaloneIverilog(verilogMemText) : ''),
    [verilogMemText]
  );

  const handleDownloadVerilog = () => {
    if (!standaloneVerilog) return;
    const blob = new Blob([standaloneVerilog], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'tinycpu_sim.v';
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('tinycpu_sim.v をダウンロードしました (iverilog tinycpu_sim.v && vvp a.out)');
  };

  const handleShareUrl = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('lang', lang);
    url.searchParams.set('mode', execMode);
    const activeCode = lang === 'tinyc' ? cCode : lang === 'tinyasm' ? asmCode : macCode;
    url.searchParams.set('code', activeCode);
    url.searchParams.delete('sample');
    navigator.clipboard?.writeText(url.toString());
    showToast('プログラム共有URLをクリップボードにコピーしました');
  };

  const ramRows = useMemo(() => {
    const mem = cpuRef.current.mem;
    const rows: { addr: number; val: number; labels: string[] }[] = [];
    if (ramFilter === 'used') {
      const maxProg =
        lang === 'machine'
          ? macRes?.words.length ?? 0
          : assembleRes?.words.length ?? 0;
      const seen = new Set<number>();
      for (let a = 0; a < Math.max(maxProg, 16); a++) {
        seen.add(a);
      }
      for (let a = 0; a < 4096; a++) {
        if (mem[a] !== 0 || labelsByAddr.has(a)) {
          seen.add(a);
        }
      }
      for (const a of Array.from(seen).sort((x, y) => x - y)) {
        rows.push({ addr: a, val: mem[a], labels: labelsByAddr.get(a) ?? [] });
      }
    } else {
      const start = Math.max(0, Math.min(4032, parseNum(ramBaseAddr) & 0xfff));
      for (let a = start; a < Math.min(4096, start + 64); a++) {
        rows.push({ addr: a, val: mem[a], labels: labelsByAddr.get(a) ?? [] });
      }
    }
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot, assembleRes, macRes, lang, ramFilter, ramBaseAddr, labelsByAddr]);

  const currentSample = SAMPLE_PROGRAMS.find((s) => s.id === sampleId);
  const currentEditorValue =
    lang === 'tinyc' ? cCode : lang === 'tinyasm' ? asmCode : macCode;

  const loadedWordCount =
    lang === 'machine' ? macRes?.entries.length ?? 0 : assembleRes?.words.length ?? 0;

  const handleSendToIverilog = () => {
    if (!verilogMemText.trim()) {
      showToast('有効なプログラムをコンパイルまたはロードしてから実行してください');
      return;
    }
    setIsRunning(false);
    const langLabel = lang === 'tinyc' ? 'TINYC' : lang === 'tinyasm' ? 'TINYASM' : '機械語';
    setInjectedVerilogReq({
      verilogMem: verilogMemText,
      nonce: Date.now(),
      label: currentSample ? `${langLabel}・例題「${currentSample.title}」ベース` : langLabel,
    });
    setWorkspaceMode('verilog');
    showToast('プログラムを ram.v に設定して iverilog シミュレーションを開始しました');
  };

  return (
    <div className="pg-root">
      {/* Top Bar */}
      <header className="pg-topbar">
        <div className="pg-brand">
          <h1 className="pg-title">TinyCPU &amp; Verilog Playground</h1>
          <div className="pg-workspace-switcher">
            <button
              type="button"
              className={workspaceMode === 'cpu' ? 'active' : ''}
              onClick={() => setWorkspaceMode('cpu')}
            >
              🖥 TinyCPU シミュレータ (TINYC / TINYASM / 機械語)
            </button>
            <button
              type="button"
              className={workspaceMode === 'verilog' ? 'active' : ''}
              onClick={() => setWorkspaceMode('verilog')}
            >
              ⚡ Verilog &amp; 波形ビューア (iverilog + GTKWave風 VCD)
            </button>
          </div>
        </div>

        {workspaceMode === 'cpu' ? (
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
                    [{s.language === 'machine' ? '機械語' : s.language.toUpperCase()}] {s.title}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              className="pg-btn pg-btn-accent"
              onClick={handleSendToIverilog}
              title="現在のプログラムを ram.v に書き込んで本物の iverilog でシミュレーションし、タイミングチャートを表示します"
            >
              ⚡ iverilog &amp; 波形で見る →
            </button>

            <button
              type="button"
              className="pg-btn pg-btn-secondary"
              onClick={() => setShowRefModal((v) => !v)}
            >
              {showRefModal ? '✕ 早見表を閉じる' : '📖 命令セット早見表'}
            </button>

            <button type="button" className="pg-btn pg-btn-ghost" onClick={handleShareUrl}>
              URL共有
            </button>
          </div>
        ) : (
          <div className="pg-top-actions">
            <button
              type="button"
              className="pg-btn pg-btn-secondary"
              onClick={() => setWorkspaceMode('cpu')}
            >
              ← TinyCPU ブロック図シミュレータへ戻る
            </button>
          </div>
        )}
      </header>

      <div style={{ display: workspaceMode === 'verilog' ? 'block' : 'none' }}>
        <VerilogPlayground
          isActive={workspaceMode === 'verilog'}
          injectedMemRequest={injectedVerilogReq}
          onShowToast={showToast}
        />
      </div>

      {workspaceMode === 'cpu' && (
        <>

      {/* Collapsible Quick Reference Drawer */}
      {showRefModal && (
        <section className="pg-ref-drawer">
          <div className="pg-ref-grid">
            <div>
              <h3>機械語命令セット (9命令・各2クロック: FETCH → EXEC)</h3>
              <table className="pg-mini-table">
                <thead>
                  <tr>
                    <th>命令</th>
                    <th>16進</th>
                    <th>動作</th>
                  </tr>
                </thead>
                <tbody>
                  <tr><td className="mono">HALT</td><td className="mono">0000</td><td>IDLEへ遷移し停止 (halt=1)</td></tr>
                  <tr><td className="mono">PUSHI X</td><td className="mono">1XXX</td><td>12bit符号付き即値 X を符号拡張してプッシュ</td></tr>
                  <tr><td className="mono">PUSH X</td><td className="mono">2XXX</td><td>メモリ X 番地の値をプッシュ</td></tr>
                  <tr><td className="mono">POP X</td><td className="mono">3XXX</td><td>qtop をメモリ X 番地に書き込みポップ</td></tr>
                  <tr><td className="mono">JMP X</td><td className="mono">4XXX</td><td>X 番地へ無条件分岐</td></tr>
                  <tr><td className="mono">JZ X</td><td className="mono">5XXX</td><td>qtop==0 なら X 番地へ分岐（常にポップ）</td></tr>
                  <tr><td className="mono">JNZ X</td><td className="mono">6XXX</td><td>qtop!=0 なら X 番地へ分岐（常にポップ）</td></tr>
                  <tr><td className="mono">OUT</td><td className="mono">E000</td><td>qtop を outbuf0 に書き込みポップ</td></tr>
                  <tr><td className="mono">OP f</td><td className="mono">F000+f</td><td>ALU演算 (ADD=F000..LT=F00F, NEG=F010..NOT=F012)</td></tr>
                </tbody>
              </table>
            </div>

            <div>
              <h3>OP 演算コード (19種)</h3>
              <p className="pg-ref-note">
                2項演算 (<span className="mono">qnext op qtop</span>、ポップあり):<br />
                <span className="mono">
                  ADD(F000), SUB(F001), MUL(F002), SHL(F003), SHR(F004), BAND(F005), BOR(F006),
                  BXOR(F007), AND(F008), OR(F009), EQ(F00A), NE(F00B), GE(F00C), LE(F00D),
                  GT(F00E), LT(F00F)
                </span>
                <br /><br />
                単項演算 (<span className="mono">op qtop</span>、ポップなし):<br />
                <span className="mono">NEG(F010: -a), BNOT(F011: ~a), NOT(F012: !a)</span>
              </p>

              <h3>入力形式ガイド</h3>
              <ul className="pg-ref-list">
                <li><strong>TINYC:</strong> <span className="mono">if/else, while, do-while, goto, out(式); halt; int n=11;</span>（※ <span className="mono">int</span> 変数宣言は <span className="mono">halt;</span> の後に記述）</li>
                <li><strong>TINYASM:</strong> <span className="mono">L1: PUSH N</span> / <span className="mono">PUSHI 1</span> / <span className="mono">N: 3</span></li>
                <li><strong>機械語コード:</strong> <span className="mono">000:2007</span> 形式、16進羅列 (<span className="mono">2007 1001 ...</span>)、2進16bit、または <span className="mono">mem[12&apos;h000]=16&apos;h2007;</span> 形式に対応</li>
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Main Control Ribbon */}
      <section className="pg-control-bar">
        <div className="pg-mode-group">
          <span className="pg-group-label">ステップ粒度:</span>
          <div className="pg-segmented">
            <button
              type="button"
              className={execMode === 'instruction' ? 'active' : ''}
              onClick={() => setExecMode('instruction')}
              title="1命令 (FETCH + EXEC = 2クロック) 単位で実行します"
            >
              命令ステップ (2クロック/命令)
            </button>
            <button
              type="button"
              className={execMode === 'clock' ? 'active' : ''}
              onClick={() => setExecMode('clock')}
              title="1クロックごとに IDLE → FETCH → EXEC の制御線とバス動作を観察します"
            >
              クロック詳細 (IDLE→FETCH→EXEC)
            </button>
          </div>
        </div>

        <div className="pg-transport">
          <button
            type="button"
            className="pg-btn pg-btn-secondary"
            onClick={handleReset}
            title="CPUとRAMをロード直後の初期状態に戻します"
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
          >
            {execMode === 'clock' ? '+1 命令完了まで' : '+1 クロック'}
          </button>

          <button
            type="button"
            className={`pg-btn ${isRunning ? 'pg-btn-warning' : 'pg-btn-success'}`}
            onClick={() => setIsRunning((r) => !r)}
            disabled={snapshot.halted && !isRunning}
          >
            {isRunning ? '⏸ Pause' : '▶ Run (連続実行)'}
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
        {/* ================= LEFT COLUMN: 3-MODE EDITOR ================= */}
        <section className="pg-panel pg-panel-editor">
          <div className="pg-panel-header">
            <div className="pg-tabs">
              <button
                type="button"
                className={lang === 'tinyc' ? 'active' : ''}
                onClick={() => handleSwitchTab('tinyc')}
              >
                1. TINYC
              </button>
              <button
                type="button"
                className={lang === 'tinyasm' ? 'active' : ''}
                onClick={() => handleSwitchTab('tinyasm')}
              >
                2. TINYASM
              </button>
              <button
                type="button"
                className={lang === 'machine' ? 'active' : ''}
                onClick={() => handleSwitchTab('machine')}
              >
                3. 機械語コード
              </button>
            </div>

            <button
              type="button"
              className="pg-btn pg-btn-accent"
              onClick={handleBuildClick}
              title="Ctrl+Enter / Cmd+Enter でもロードできます"
            >
              {lang === 'tinyc'
                ? '⚡ コンパイル & ロード'
                : lang === 'tinyasm'
                ? '⚡ アセンブル & ロード'
                : '⚡ 機械語をロード'}
            </button>
          </div>

          <div className="pg-editor-hint">
            {lang === 'tinyc' &&
              'C言語風プログラムを入力（初期値は halt; の後ろに int n=11; のように記述）'}
            {lang === 'tinyasm' &&
              'TINYASM アセンブリ言語を入力（ラベル定義 L1: やデータ定義 N: 3 に対応）'}
            {lang === 'machine' &&
              '機械語を直接入力（000:2007 形式、16進/2進の羅列、または mem[12\'h000]=16\'h2007; 形式）'}
          </div>

          <div className="pg-editor-body">
            <CodeEditor
              value={currentEditorValue}
              onChange={(val) => {
                if (lang === 'tinyc') setCCode(val);
                else if (lang === 'tinyasm') setAsmCode(val);
                else setMacCode(val);
              }}
              language={lang}
              activeLine={activeEditorLine}
              errorLines={errorLineNums}
              onBuildShortcut={handleBuildClick}
            />
          </div>

          {/* Pipeline Intermediate Output Preview (when in TINYC or TINYASM) */}
          {lang === 'tinyc' && compileRes?.success && (
            <div className="pg-generated-asm-preview">
              <div className="pg-sub-header">
                <div className="pg-mini-tabs">
                  <button
                    type="button"
                    className={previewSubTab === 'asm' ? 'active' : ''}
                    onClick={() => setPreviewSubTab('asm')}
                  >
                    生成 TINYASM
                  </button>
                  <button
                    type="button"
                    className={previewSubTab === 'mac' ? 'active' : ''}
                    onClick={() => setPreviewSubTab('mac')}
                  >
                    生成 機械語コード
                  </button>
                </div>
                {previewSubTab === 'asm' ? (
                  <button
                    type="button"
                    className="pg-link-btn"
                    onClick={() => handleSwitchTab('tinyasm')}
                  >
                    TINYASMタブで編集 →
                  </button>
                ) : (
                  <button
                    type="button"
                    className="pg-link-btn"
                    onClick={() => handleSwitchTab('machine')}
                  >
                    機械語タブで編集 →
                  </button>
                )}
              </div>
              <pre className="pg-asm-readonly">
                {previewSubTab === 'asm'
                  ? compileRes.asm
                  : assembleRes?.machineCodeText ?? ''}
              </pre>
            </div>
          )}

          {lang === 'tinyasm' && assembleRes?.success && (
            <div className="pg-generated-asm-preview">
              <div className="pg-sub-header">
                <span>生成された機械語コード</span>
                <button
                  type="button"
                  className="pg-link-btn"
                  onClick={() => handleSwitchTab('machine')}
                >
                  機械語タブで直接編集 →
                </button>
              </div>
              <pre className="pg-asm-readonly">{assembleRes.machineCodeText}</pre>
            </div>
          )}

          {/* Diagnostics */}
          <div className="pg-diagnostics">
            {editorDiagnostics.length === 0 ? (
              <div className="pg-diag-ok">
                ✓ ロード完了（{loadedWordCount} ワード / 4096 ワード）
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

        {/* ================= MIDDLE COLUMN: TRACE, RAM, IVERILOG ================= */}
        <section className="pg-panel pg-panel-middle">
          <div className="pg-panel-header">
            <div className="pg-tabs">
              <button
                type="button"
                className={middleTab === 'trace' ? 'active' : ''}
                onClick={() => setMiddleTab('trace')}
              >
                メモリ &amp; 実行トレース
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
                className={middleTab === 'iverilog' ? 'active' : ''}
                onClick={() => setMiddleTab('iverilog')}
              >
                iverilog / リスト出力
              </button>
            </div>
          </div>

          {middleTab === 'trace' && (
            <div className="pg-table-scroll">
              <div className="pg-trace-hint">
                行クリックでブレークポイント (🔴) 設定。変数の現在値もリアルタイム更新されます。
              </div>
              <table className="pg-table">
                <thead>
                  <tr>
                    <th style={{ width: '28px' }}>BP</th>
                    <th style={{ width: '54px' }}>番地</th>
                    <th style={{ width: '64px' }}>機械語</th>
                    <th>ラベル / 命令・データ</th>
                    <th style={{ width: '64px' }}>10進値</th>
                  </tr>
                </thead>
                <tbody>
                  {traceRows.map((row) => {
                    const addr = row.address;
                    const isCur = addr === highlightedAddr;
                    const hasBp = breakpoints.has(addr);
                    const liveWord = cpuRef.current.mem[addr] ?? row.initialWord;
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
                          {row.text}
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

          {middleTab === 'iverilog' && (
            <div className="pg-listing-pane">
              <div className="pg-listing-block">
                <div className="pg-sub-header">
                  <span>ram.v メモリ初期値記述 (initial ブロック用)</span>
                  <button
                    type="button"
                    className="pg-link-btn"
                    onClick={() => {
                      navigator.clipboard?.writeText(verilogMemText);
                      showToast('ram.v 初期値コードをコピーしました');
                    }}
                  >
                    コピー
                  </button>
                </div>
                <pre>{verilogMemText}</pre>
              </div>

              <div className="pg-listing-block">
                <div className="pg-sub-header">
                  <span>iverilog 単体実行用ファイル (tinycpu + ram + tinycpu_tb)</span>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button
                      type="button"
                      className="pg-link-btn"
                      onClick={() => {
                        navigator.clipboard?.writeText(standaloneVerilog);
                        showToast('iverilog 用 Verilog コード一式をコピーしました');
                      }}
                    >
                      コピー
                    </button>
                    <button
                      type="button"
                      className="pg-link-btn"
                      onClick={handleDownloadVerilog}
                    >
                      .v ダウンロード
                    </button>
                  </div>
                </div>
                <pre>{standaloneVerilog}</pre>
              </div>

              {assembleRes && (
                <div className="pg-listing-block">
                  <div className="pg-sub-header">
                    <span>tinyasm アセンブルリスト</span>
                    <button
                      type="button"
                      className="pg-link-btn"
                      onClick={() => {
                        navigator.clipboard?.writeText(assembleRes.listing);
                        showToast('tinyasm アセンブルリストをコピーしました');
                      }}
                    >
                      コピー
                    </button>
                  </div>
                  <pre>{assembleRes.listing}</pre>
                </div>
              )}
            </div>
          )}
        </section>

        {/* ================= RIGHT COLUMN: CPU VISUALIZER, OUT, STACK, SIGNALS ================= */}
        <section className="pg-panel pg-panel-visualizer">
          <div className="pg-panel-header">
            <span className="pg-section-title">
              TinyCPU データパス &amp; 制御線ビジュアライザ
            </span>
            <span className="pg-pc-summary mono">
              pcout={formatVal12(snapshot.pcout, 'hex')} | irout=
              {formatVal16(snapshot.irout, 'hex')}
            </span>
          </div>

          <CpuDatapathSvg
            snapshot={snapshot}
            format={numFormat}
            labelsByAddr={labelsByAddr}
          />

          {/* Output Buffer (outbuf0) & Output Stream */}
          <div className="pg-out-panel">
            <div className="pg-subcard">
              <div className="pg-out-header-row">
                <div className="pg-subcard-title" style={{ marginBottom: 0 }}>
                  出力バッファ outbuf0 (OUT 命令)
                </div>
                <div className="pg-lcd-inline mono">
                  <span>out = </span>
                  <strong>{toSigned16(snapshot.out)}</strong>
                  <small>
                    ({formatVal16(snapshot.out, 'hex')} /{' '}
                    {(snapshot.out & 0xffff).toString(2).padStart(16, '0')})
                  </small>
                </div>
              </div>

              <div className="pg-out-history">
                <span className="pg-out-hist-label">
                  OUT 出力履歴 ({snapshot.outHistory.length} 件):
                </span>
                <div className="pg-out-chips">
                  {snapshot.outHistory.length === 0 ? (
                    <span className="pg-muted">
                      まだ OUT 命令は実行されていません（Step または Run を押してください）
                    </span>
                  ) : (
                    snapshot.outHistory.map((item, idx) => (
                      <span
                        key={idx}
                        className="pg-out-chip"
                        title={`Clock ${item.clock}, 命令#${item.instructionCount}, PC=0x${item.pc
                          .toString(16)
                          .toUpperCase()
                          .padStart(3, '0')}, Hex=${formatVal16(item.value, 'hex')}`}
                      >
                        {numFormat === 'hex'
                          ? formatVal16(item.value, 'hex')
                          : numFormat === 'bin'
                          ? formatVal16(item.value, 'bin')
                          : toSigned16(item.value)}
                      </span>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Split: 4-Stage Stack & 15 Control Lines */}
          <div className="pg-hw-details-grid">
            {/* 4-element Stack (q[0:3]) */}
            <div className="pg-subcard">
              <div className="pg-subcard-title">
                演算スタック stack0 (4段: q[0]〜q[3])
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

            {/* 15 Control Signals */}
            <div className="pg-subcard">
              <div className="pg-subcard-title">TinyCPU の制御線 (全15本)</div>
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
        </>
      )}

      {toastMsg && <div className="pg-toast">{toastMsg}</div>}
    </div>
  );
};
