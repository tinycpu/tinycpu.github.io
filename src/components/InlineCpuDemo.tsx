import React, { useState, useEffect, useRef, useMemo } from 'react';
import { TinyCpuSimulator, CpuState, toSigned16 } from '../core/tinycpu';
import { compileTinyC } from '../core/tinyc';
import { assembleTinyAsm } from '../core/tinyasm';
import { SAMPLE_PROGRAMS } from '../core/samples';
import { CpuDatapathSvg, type NumberFormat } from './playground/CpuDatapathSvg';
import './playground/playground.css';

interface InlineDemoProps {
  defaultSampleId?: string;
  defaultMode?: 'instruction' | 'clock';
}

export const InlineCpuDemo: React.FC<InlineDemoProps> = ({
  defaultSampleId = 'collatz',
  defaultMode = 'clock',
}) => {
  const sample =
    SAMPLE_PROGRAMS.find((s) => s.id === defaultSampleId) ?? SAMPLE_PROGRAMS[0];

  const { assembled, labelsByAddr } = useMemo(() => {
    const asmText =
      sample.language === 'tinyc' ? compileTinyC(sample.code).asm : sample.code;
    const res = assembleTinyAsm(asmText);
    const map = new Map<number, string[]>();
    for (const [k, v] of Object.entries(res.labels)) {
      const arr = map.get(v) ?? [];
      arr.push(k);
      map.set(v, arr);
    }
    return { assembled: res, labelsByAddr: map };
  }, [sample]);

  const cpuRef = useRef<TinyCpuSimulator>(new TinyCpuSimulator());
  const [mode, setMode] = useState<'instruction' | 'clock'>(defaultMode);
  const [fmt, setFmt] = useState<NumberFormat>('hex');
  const [running, setRunning] = useState<boolean>(false);
  const [inVal, setInVal] = useState<number>(sample.defaultInput);
  const [snap, setSnap] = useState(() => {
    cpuRef.current.loadProgram(assembled.words);
    cpuRef.current.setInput(sample.defaultInput);
    return cpuRef.current.getSnapshot();
  });

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      const next =
        mode === 'clock'
          ? cpuRef.current.stepClock(true)
          : cpuRef.current.stepInstruction();
      setSnap(next);
      if (next.halted) setRunning(false);
    }, mode === 'clock' ? 380 : 520);
    return () => window.clearInterval(id);
  }, [running, mode]);

  const handleReset = () => {
    setRunning(false);
    cpuRef.current.reset(true);
    cpuRef.current.setInput(inVal);
    setSnap(cpuRef.current.getSnapshot());
  };

  const handleStep = () => {
    setRunning(false);
    const next =
      mode === 'clock'
        ? cpuRef.current.stepClock(true)
        : cpuRef.current.stepInstruction();
    setSnap(next);
  };

  return (
    <div
      className="not-content"
      style={{
        background: '#0f172a',
        border: '1px solid #1e293b',
        borderRadius: '0.75rem',
        overflow: 'hidden',
        margin: '1.25rem 0',
        color: '#e2e8f0',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          padding: '0.6rem 0.85rem',
          background: '#131c31',
          borderBottom: '1px solid #1e293b',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <strong style={{ fontSize: '0.88rem', color: '#f8fafc' }}>
            ライブ TINYCPU 動作デモ ({sample.title})
          </strong>
          <div className="pg-segmented pg-segmented-sm">
            <button
              type="button"
              className={mode === 'clock' ? 'active' : ''}
              onClick={() => setMode('clock')}
            >
              クロック詳細
            </button>
            <button
              type="button"
              className={mode === 'instruction' ? 'active' : ''}
              onClick={() => setMode('instruction')}
            >
              命令ステップ
            </button>
          </div>
          <div className="pg-segmented pg-segmented-sm">
            {(['hex', 'dec'] as NumberFormat[]).map((f) => (
              <button
                key={f}
                type="button"
                className={fmt === f ? 'active' : ''}
                onClick={() => setFmt(f)}
              >
                {f.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          <label style={{ fontSize: '0.78rem', color: '#cbd5e1' }}>
            in=
            <input
              type="number"
              value={inVal}
              onChange={(e) => {
                const v = Number(e.target.value) || 0;
                setInVal(v);
                cpuRef.current.setInput(v);
                setSnap(cpuRef.current.getSnapshot());
              }}
              className="pg-input-sm"
              style={{ width: '62px', marginLeft: '0.25rem' }}
            />
          </label>
          <button type="button" className="pg-btn pg-btn-secondary" onClick={handleReset}>
            ⟲ Reset
          </button>
          <button
            type="button"
            className="pg-btn pg-btn-primary"
            onClick={handleStep}
            disabled={snap.halted && snap.cs === CpuState.IDLE}
          >
            {mode === 'clock' ? '⏭ +1 クロック' : '⏭ +1 命令'}
          </button>
          <button
            type="button"
            className={`pg-btn ${running ? 'pg-btn-warning' : 'pg-btn-success'}`}
            onClick={() => setRunning((r) => !r)}
            disabled={snap.halted && !running}
          >
            {running ? '⏸ Pause' : '▶ アニメーション再生'}
          </button>
          <a
            href={`/playground/?sample=${sample.id}&mode=${mode}`}
            className="pg-btn pg-btn-accent"
            style={{ textDecoration: 'none' }}
          >
            エディタ (Playground) で編集 →
          </a>
        </div>
      </div>

      <CpuDatapathSvg snapshot={snap} format={fmt} labelsByAddr={labelsByAddr} />

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          padding: '0.45rem 0.85rem',
          background: '#0b1120',
          borderTop: '1px solid #1e293b',
          fontSize: '0.78rem',
        }}
      >
        <div>
          Clock: <strong>{snap.clockCount}</strong> | 実行命令数:{' '}
          <strong>{snap.instructionCount}</strong> | OUT現在値:{' '}
          <strong style={{ color: '#34d399' }}>{toSigned16(snap.out)}</strong>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
          <span style={{ color: '#94a3b8' }}>OUT履歴:</span>
          {snap.outHistory.length === 0 ? (
            <span style={{ color: '#64748b' }}>(なし)</span>
          ) : (
            snap.outHistory.map((h, i) => (
              <span key={i} className="pg-out-chip">
                {toSigned16(h.value)}
              </span>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
