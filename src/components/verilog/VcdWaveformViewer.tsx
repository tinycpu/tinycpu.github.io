import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  formatVcdValue,
  formatSimTime,
  getValueAtTime,
  type ParsedVcd,
  type VcdRadix,
  type VcdScopeNode,
} from '../../core/vcdParser';

const RULER_HEIGHT = 28;
const ROW_HEIGHT = 30;

function computeNiceTickStep(span: number, targetPixelWidth: number): number {
  if (span <= 0 || targetPixelWidth <= 0) return 1;
  const approxTicks = Math.max(3, Math.floor(targetPixelWidth / 95));
  const rawStep = span / approxTicks;
  const pow10 = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / pow10;
  let mult = 1;
  if (norm > 5) mult = 10;
  else if (norm > 2) mult = 5;
  else if (norm > 1) mult = 2;
  return Math.max(1, Math.round(mult * pow10));
}

interface Props {
  vcd: ParsedVcd | null;
  rawVcdText: string | null;
  preferredSignals?: string[];
  onLoadExternalVcd?: (text: string, fileName: string) => void;
}

export const VcdWaveformViewer: React.FC<Props> = ({
  vcd,
  rawVcdText,
  preferredSignals,
  onLoadExternalVcd,
}) => {
  const [selectedScopePath, setSelectedScopePath] = useState<string>('');
  const [plottedUids, setPlottedUids] = useState<string[]>([]);
  const [radix, setRadix] = useState<VcdRadix>('hex');
  const [activeRowUid, setActiveRowUid] = useState<string | null>(null);

  // Viewport state in VCD ticks: [viewStart, viewStart + viewSpan]
  const [viewStart, setViewStart] = useState<number>(0);
  const [viewSpan, setViewSpan] = useState<number>(1000);
  const [cursorTime, setCursorTime] = useState<number>(0);
  const [showSstPanel, setShowSstPanel] = useState<boolean>(true);

  const waveWrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [canvasWidth, setCanvasWidth] = useState<number>(680);

  const isDraggingRef = useRef<{
    mode: 'pan' | 'cursor';
    startX: number;
    origViewStart: number;
  } | null>(null);

  // Initialize scope & default plotted signals whenever a new VCD arrives
  useEffect(() => {
    if (!vcd) {
      setPlottedUids([]);
      return;
    }

    const topScope = vcd.rootScopes[0];
    setSelectedScopePath(topScope?.fullPath ?? '');

    const totalSpan = Math.max(10, vcd.endTime);
    setViewStart(0);
    // Show first ~2000 ticks cleanly if huge, or full span if compact
    setViewSpan(totalSpan > 4000 ? Math.min(totalSpan, 2400) : totalSpan);
    setCursorTime(0);

    // Match preferred signals if provided, or keep previously plotted fullNames if re-running same design
    setPlottedUids((prevUids) => {
      const prevNames = prevUids
        .map((u) => vcd.signalByUid[u]?.fullName)
        .filter(Boolean);

      if (preferredSignals && preferredSignals.length > 0) {
        const matched: string[] = [];
        for (const pref of preferredSignals) {
          const found = vcd.signals.find(
            (s) => s.fullName === pref || s.fullName.endsWith('.' + pref) || s.displayName === pref
          );
          if (found && !matched.includes(found.uid)) {
            matched.push(found.uid);
          }
        }
        if (matched.length > 0) return matched;
      }

      if (prevNames.length > 0) {
        const remapped = prevNames
          .map((fn) => vcd.signals.find((s) => s.fullName === fn)?.uid)
          .filter((u): u is string => Boolean(u));
        if (remapped.length > 0) return remapped;
      }

      // Default: top-level scope signals + first child module signals (up to 14)
      const auto: string[] = [];
      const seenIdCodes = new Set<string>();
      for (const sig of vcd.signals) {
        if (sig.scopePath.length <= 2 && !seenIdCodes.has(sig.idCode)) {
          auto.push(sig.uid);
          seenIdCodes.add(sig.idCode);
          if (auto.length >= 14) break;
        }
      }
      return auto.length > 0 ? auto : vcd.signals.slice(0, 12).map((s) => s.uid);
    });
  }, [vcd, preferredSignals]);

  // Measure responsive canvas container width
  useEffect(() => {
    const el = waveWrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 80) setCanvasWidth(w);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [vcd, showSstPanel]);

  // Find currently selected scope node
  const selectedScopeNode = useMemo(() => {
    if (!vcd) return null;
    const findNode = (nodes: VcdScopeNode[]): VcdScopeNode | null => {
      for (const n of nodes) {
        if (n.fullPath === selectedScopePath) return n;
        const sub = findNode(n.children);
        if (sub) return sub;
      }
      return null;
    };
    return findNode(vcd.rootScopes) ?? vcd.rootScopes[0] ?? null;
  }, [vcd, selectedScopePath]);

  const totalEndTime = Math.max(10, vcd?.endTime ?? 100);

  const clampView = useCallback(
    (nextStart: number, nextSpan: number) => {
      const clampedSpan = Math.max(10, Math.min(totalEndTime * 1.15, nextSpan));
      const maxStart = Math.max(0, totalEndTime - clampedSpan * 0.85);
      const clampedStart = Math.max(0, Math.min(maxStart, nextStart));
      setViewSpan(clampedSpan);
      setViewStart(clampedStart);
    },
    [totalEndTime]
  );

  const handleZoom = (factor: number, centerRatio: number = 0.5) => {
    const anchorTime = viewStart + viewSpan * centerRatio;
    const nextSpan = viewSpan * factor;
    const nextStart = anchorTime - nextSpan * centerRatio;
    clampView(nextStart, nextSpan);
  };

  const handleFitAll = () => {
    setViewStart(0);
    setViewSpan(totalEndTime);
  };

  const handleJumpEdge = (dir: -1 | 1) => {
    if (!vcd) return;
    const targetUid = activeRowUid ?? plottedUids[0];
    const sig = targetUid ? vcd.signalByUid[targetUid] : null;
    const trans = sig ? vcd.wavesByIdCode[sig.idCode] ?? [] : [];
    if (trans.length === 0) return;

    let nextT = cursorTime;
    if (dir > 0) {
      const found = trans.find((tr) => tr.time > cursorTime);
      if (found) nextT = found.time;
    } else {
      for (let i = trans.length - 1; i >= 0; i--) {
        if (trans[i].time < cursorTime) {
          nextT = trans[i].time;
          break;
        }
      }
    }
    setCursorTime(nextT);
    if (nextT < viewStart || nextT > viewStart + viewSpan) {
      clampView(nextT - viewSpan * 0.5, viewSpan);
    }
  };

  const toggleSignalPlot = (uid: string) => {
    setPlottedUids((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
    );
  };

  const moveSignal = (uid: string, delta: -1 | 1) => {
    setPlottedUids((prev) => {
      const idx = prev.indexOf(uid);
      if (idx < 0) return prev;
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleDownloadVcd = () => {
    if (!rawVcdText) return;
    const blob = new Blob([rawVcdText], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'dump.vcd';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // Draw GTKWave-style canvas whenever viewport, cursor, radix, or signals change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !vcd) return;

    const dpr = window.devicePixelRatio || 1;
    const totalHeight = RULER_HEIGHT + Math.max(1, plottedUids.length) * ROW_HEIGHT;

    canvas.width = Math.floor(canvasWidth * dpr);
    canvas.height = Math.floor(totalHeight * dpr);
    canvas.style.width = `${canvasWidth}px`;
    canvas.style.height = `${totalHeight}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    // Background
    ctx.fillStyle = '#050811';
    ctx.fillRect(0, 0, canvasWidth, totalHeight);

    const timeToX = (t: number) => ((t - viewStart) / viewSpan) * canvasWidth;

    // 1. Time Ruler & Vertical Grid Lines
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvasWidth, RULER_HEIGHT);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, RULER_HEIGHT - 0.5);
    ctx.lineTo(canvasWidth, RULER_HEIGHT - 0.5);
    ctx.stroke();

    const tickStep = computeNiceTickStep(viewSpan, canvasWidth);
    const firstTick = Math.ceil(viewStart / tickStep) * tickStep;

    ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textBaseline = 'middle';

    for (let t = firstTick; t <= viewStart + viewSpan; t += tickStep) {
      const x = Math.round(timeToX(t)) + 0.5;
      // Grid line
      ctx.strokeStyle = 'rgba(51, 65, 85, 0.35)';
      ctx.beginPath();
      ctx.moveTo(x, RULER_HEIGHT);
      ctx.lineTo(x, totalHeight);
      ctx.stroke();

      // Ruler tick
      ctx.strokeStyle = '#64748b';
      ctx.beginPath();
      ctx.moveTo(x, RULER_HEIGHT - 6);
      ctx.lineTo(x, RULER_HEIGHT);
      ctx.stroke();

      // Timestamp label
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(formatSimTime(t, vcd.timescaleValue, vcd.timescaleUnit), x + 4, 13);
    }

    // 2. Signal Rows
    plottedUids.forEach((uid, rowIdx) => {
      const sig = vcd.signalByUid[uid];
      if (!sig) return;

      const rowTop = RULER_HEIGHT + rowIdx * ROW_HEIGHT;
      const rowBottom = rowTop + ROW_HEIGHT;
      const yHigh = rowTop + 6;
      const yLow = rowBottom - 6;
      const yMid = (yHigh + yLow) / 2;

      // Active row highlight
      if (uid === activeRowUid) {
        ctx.fillStyle = 'rgba(37, 99, 235, 0.12)';
        ctx.fillRect(0, rowTop, canvasWidth, ROW_HEIGHT);
      }

      // Row separator
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.7)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, rowBottom - 0.5);
      ctx.lineTo(canvasWidth, rowBottom - 0.5);
      ctx.stroke();

      const transitions = vcd.wavesByIdCode[sig.idCode] ?? [];
      if (transitions.length === 0) return;

      // Find index of transition active at viewStart
      let startIdx = 0;
      let lo = 0;
      let hi = transitions.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >>> 1;
        if (transitions[mid].time <= viewStart) {
          startIdx = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }

      const simMaxT = Math.max(vcd.endTime, transitions[transitions.length - 1].time);

      if (sig.width === 1) {
        // 1-BIT DIGITAL TRACE
        let prevY: number | null = null;

        for (let i = startIdx; i < transitions.length; i++) {
          const cur = transitions[i];
          if (cur.time > viewStart + viewSpan) break;
          const nextT = i + 1 < transitions.length ? transitions[i + 1].time : simMaxT;

          const x0 = Math.max(0, timeToX(Math.max(viewStart, cur.time)));
          const x1 = Math.min(canvasWidth, timeToX(nextT));
          if (x1 < x0) continue;

          if (cur.value === '1' || cur.value === '0') {
            const y = cur.value === '1' ? yHigh : yLow;
            if (cur.value === '1') {
              ctx.fillStyle = 'rgba(34, 197, 94, 0.14)';
              ctx.fillRect(x0, yHigh, Math.max(1, x1 - x0), yLow - yHigh);
            }
            ctx.strokeStyle = '#4ade80';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            if (prevY !== null && prevY !== y && cur.time >= viewStart) {
              ctx.moveTo(x0, prevY);
              ctx.lineTo(x0, y);
            } else {
              ctx.moveTo(x0, y);
            }
            ctx.lineTo(x1, y);
            ctx.stroke();
            prevY = y;
          } else if (cur.value === 'z') {
            ctx.strokeStyle = '#f59e0b';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(x0, yMid);
            ctx.lineTo(x1, yMid);
            ctx.stroke();
            prevY = yMid;
          } else {
            // 'x' unknown state
            ctx.fillStyle = 'rgba(239, 68, 68, 0.28)';
            ctx.fillRect(x0, yHigh, Math.max(1, x1 - x0), yLow - yHigh);
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 1.3;
            ctx.strokeRect(x0, yHigh, Math.max(1, x1 - x0), yLow - yHigh);
            prevY = null;
          }
        }
      } else {
        // MULTI-BIT BUS ENVELOPE (GTKWave style)
        for (let i = startIdx; i < transitions.length; i++) {
          const cur = transitions[i];
          if (cur.time > viewStart + viewSpan) break;
          const nextT = i + 1 < transitions.length ? transitions[i + 1].time : simMaxT;

          const rawX0 = timeToX(cur.time);
          const rawX1 = timeToX(nextT);
          const x0 = Math.max(0, rawX0);
          const x1 = Math.min(canvasWidth, rawX1);
          const segW = x1 - x0;
          if (segW <= 0) continue;

          const isAllZ = /^z+$/.test(cur.value);
          const hasX = cur.value.includes('x');

          if (isAllZ) {
            ctx.strokeStyle = '#f59e0b';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x0, yMid);
            ctx.lineTo(x1, yMid);
            ctx.stroke();
            if (segW > 24) {
              ctx.fillStyle = '#fbbf24';
              ctx.font = '10.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
              ctx.fillText('z', x0 + 6, yMid - 6);
            }
            continue;
          }

          const slant = Math.min(4, segW / 3);
          const leftSlant = rawX0 >= 0 && i > 0 ? slant : 0;
          const rightSlant = rawX1 <= canvasWidth && i + 1 < transitions.length ? slant : 0;

          ctx.beginPath();
          ctx.moveTo(x0, leftSlant > 0 ? yMid : yHigh);
          ctx.lineTo(x0 + leftSlant, yHigh);
          ctx.lineTo(x1 - rightSlant, yHigh);
          if (rightSlant > 0) {
            ctx.lineTo(x1, yMid);
            ctx.lineTo(x1 - rightSlant, yLow);
          } else {
            ctx.lineTo(x1, yLow);
          }
          ctx.lineTo(x0 + leftSlant, yLow);
          if (leftSlant > 0) {
            ctx.lineTo(x0, yMid);
          }
          ctx.closePath();

          ctx.fillStyle = hasX
            ? 'rgba(239, 68, 68, 0.25)'
            : 'rgba(16, 185, 129, 0.13)';
          ctx.fill();

          ctx.strokeStyle = hasX ? '#ef4444' : '#34d399';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // Value text inside bus polygon
          if (segW > 28) {
            const label = formatVcdValue(cur.value, sig.width, radix);
            ctx.save();
            ctx.beginPath();
            ctx.rect(x0 + leftSlant + 2, yHigh, Math.max(0, segW - leftSlant - rightSlant - 4), yLow - yHigh);
            ctx.clip();
            ctx.fillStyle = hasX ? '#fca5a5' : '#ecfdf5';
            ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
            ctx.fillText(label, x0 + leftSlant + 4, yMid + 0.5);
            ctx.restore();
          }
        }
      }
    });

    // 3. Yellow/Amber Cursor Marker Line (GTKWave Primary Marker)
    const cursorX = timeToX(cursorTime);
    if (cursorX >= 0 && cursorX <= canvasWidth) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cursorX, 0);
      ctx.lineTo(cursorX, totalHeight);
      ctx.stroke();

      // Marker triangle at top
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(cursorX - 5, 0);
      ctx.lineTo(cursorX + 5, 0);
      ctx.lineTo(cursorX, 7);
      ctx.closePath();
      ctx.fill();
    }
  }, [vcd, plottedUids, radix, viewStart, viewSpan, cursorTime, canvasWidth, activeRowUid]);

  // Mouse interactions on Canvas (Click = set cursor, Shift+Drag or Right/Middle Drag = pan, Wheel = zoom)
  const xToTime = (clientX: number): number => {
    const canvas = canvasRef.current;
    if (!canvas) return 0;
    const rect = canvas.getBoundingClientRect();
    const relX = Math.max(0, Math.min(canvasWidth, clientX - rect.left));
    return Math.max(0, Math.round(viewStart + (relX / canvasWidth) * viewSpan));
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.shiftKey || e.button === 1) {
      isDraggingRef.current = {
        mode: 'pan',
        startX: e.clientX,
        origViewStart: viewStart,
      };
    } else if (e.button === 0) {
      isDraggingRef.current = {
        mode: 'cursor',
        startX: e.clientX,
        origViewStart: viewStart,
      };
      setCursorTime(xToTime(e.clientX));

      // Also select active row
      const rect = e.currentTarget.getBoundingClientRect();
      const relY = e.clientY - rect.top - RULER_HEIGHT;
      const rowIdx = Math.floor(relY / ROW_HEIGHT);
      if (rowIdx >= 0 && rowIdx < plottedUids.length) {
        setActiveRowUid(plottedUids[rowIdx]);
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const drag = isDraggingRef.current;
    if (!drag) return;
    if (drag.mode === 'cursor') {
      setCursorTime(xToTime(e.clientX));
    } else {
      const dx = e.clientX - drag.startX;
      const dt = (dx / canvasWidth) * viewSpan;
      clampView(drag.origViewStart - dt, viewSpan);
    }
  };

  const handleMouseUp = () => {
    isDraggingRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / canvasWidth));
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      const dt = (e.deltaX / canvasWidth) * viewSpan;
      clampView(viewStart + dt, viewSpan);
    } else {
      const factor = e.deltaY < 0 ? 0.78 : 1.28;
      handleZoom(factor, ratio);
    }
  };

  const renderScopeTree = (nodes: VcdScopeNode[], depth: number = 0): React.ReactNode => {
    return nodes.map((node) => {
      const isSelected = node.fullPath === selectedScopeNode?.fullPath;
      return (
        <div key={node.fullPath}>
          <button
            type="button"
            className={`vcd-scope-item ${isSelected ? 'active' : ''}`}
            style={{ paddingLeft: `${0.5 + depth * 0.75}rem` }}
            onClick={() => setSelectedScopePath(node.fullPath)}
          >
            📦 {node.name}
          </button>
          {node.children.length > 0 && renderScopeTree(node.children, depth + 1)}
        </div>
      );
    });
  };

  return (
    <div className="vcd-viewer-root">
      {/* GTKWave Toolbar */}
      <div className="vcd-toolbar">
        <div className="vcd-toolbar-left">
          <button
            type="button"
            className="pg-btn pg-btn-secondary"
            onClick={() => setShowSstPanel((v) => !v)}
          >
            {showSstPanel ? '◀ 階層ツリーを隠す' : '▶ 階層・信号追加 (SST)'}
          </button>

          <button
            type="button"
            className="pg-btn pg-btn-secondary"
            onClick={() => handleZoom(0.65)}
            disabled={!vcd}
            title="時間軸を拡大 (マウスホイール上でも拡大)"
          >
            🔍+ 拡大
          </button>
          <button
            type="button"
            className="pg-btn pg-btn-secondary"
            onClick={() => handleZoom(1.5)}
            disabled={!vcd}
            title="時間軸を縮小"
          >
            🔍- 縮小
          </button>
          <button
            type="button"
            className="pg-btn pg-btn-secondary"
            onClick={handleFitAll}
            disabled={!vcd}
          >
            ⇄ 全体表示
          </button>

          <button
            type="button"
            className="pg-btn pg-btn-secondary"
            onClick={() => handleJumpEdge(-1)}
            disabled={!vcd}
            title="選択中の信号の前の変化点へジャンプ"
          >
            ⏮ 前エッジ
          </button>
          <button
            type="button"
            className="pg-btn pg-btn-secondary"
            onClick={() => handleJumpEdge(1)}
            disabled={!vcd}
            title="選択中の信号の次の変化点へジャンプ"
          >
            ⏭ 次エッジ
          </button>
        </div>

        <div className="vcd-toolbar-right">
          {vcd && (
            <span className="vcd-marker-badge mono">
              Marker: <strong>{formatSimTime(cursorTime, vcd.timescaleValue, vcd.timescaleUnit)}</strong>
              {' / '}
              End: {formatSimTime(vcd.endTime, vcd.timescaleValue, vcd.timescaleUnit)}
            </span>
          )}

          <div className="pg-segmented pg-segmented-sm">
            {(
              [
                ['hex', 'HEX'],
                ['sdec', '符号付10進'],
                ['udec', '10進'],
                ['bin', '2進'],
              ] as [VcdRadix, string][]
            ).map(([r, label]) => (
              <button
                key={r}
                type="button"
                className={radix === r ? 'active' : ''}
                onClick={() => setRadix(r)}
              >
                {label}
              </button>
            ))}
          </div>

          {rawVcdText && (
            <button
              type="button"
              className="pg-btn pg-btn-secondary"
              onClick={handleDownloadVcd}
              title="PC版の GTKWave で開ける dump.vcd を保存します"
            >
              ⬇ dump.vcd
            </button>
          )}

          {onLoadExternalVcd && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".vcd"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') {
                      onLoadExternalVcd(reader.result, file.name);
                    }
                  };
                  reader.readAsText(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="pg-btn pg-btn-ghost"
                onClick={() => fileInputRef.current?.click()}
              >
                📂 .vcd を開く
              </button>
            </>
          )}
        </div>
      </div>

      {!vcd ? (
        <div className="vcd-empty-state">
          「▶ iverilog コンパイル &amp; 実行」を押すと、<code>$dumpvars;</code> で出力された{' '}
          <code>dump.vcd</code> のタイミングチャートがここに表示されます。
        </div>
      ) : (
        <>
          <div className="vcd-body">
            {/* Column 1: GTKWave SST (Module Hierarchy + Signal Picker) */}
            {showSstPanel && (
              <aside className="vcd-sst-panel">
                <div className="vcd-sub-header">SST (モジュール階層)</div>
                <div className="vcd-scope-tree">{renderScopeTree(vcd.rootScopes)}</div>

                <div className="vcd-sub-header">
                  <span>信号一覧 ({selectedScopeNode?.name ?? ''})</span>
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <button
                      type="button"
                      className="pg-link-btn"
                      onClick={() => {
                        if (!selectedScopeNode) return;
                        setPlottedUids((prev) => {
                          const set = new Set(prev);
                          for (const u of selectedScopeNode.signalUids) set.add(u);
                          return Array.from(set);
                        });
                      }}
                    >
                      +全追加
                    </button>
                    <button
                      type="button"
                      className="pg-link-btn"
                      onClick={() => setPlottedUids([])}
                    >
                      クリア
                    </button>
                  </div>
                </div>

                <div className="vcd-sig-picker">
                  {(selectedScopeNode?.signalUids ?? []).map((uid) => {
                    const sig = vcd.signalByUid[uid];
                    if (!sig) return null;
                    const checked = plottedUids.includes(uid);
                    return (
                      <label key={uid} className="vcd-sig-check-row">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSignalPlot(uid)}
                        />
                        <span className="mono">{sig.displayName}</span>
                        <small>{sig.varType}</small>
                      </label>
                    );
                  })}
                </div>
              </aside>
            )}

            {/* Column 2 & 3: Synchronized Signals List + Waves Canvas */}
            <div className="vcd-waves-split">
              {/* Signals + Values at Cursor */}
              <div className="vcd-signals-col">
                <div className="vcd-signals-header" style={{ height: `${RULER_HEIGHT}px` }}>
                  <span>Signals</span>
                  <span>@ {formatSimTime(cursorTime, vcd.timescaleValue, vcd.timescaleUnit)}</span>
                </div>

                {plottedUids.map((uid) => {
                  const sig = vcd.signalByUid[uid];
                  if (!sig) return null;
                  const valBits = getValueAtTime(vcd.wavesByIdCode[sig.idCode], cursorTime);
                  const formatted = formatVcdValue(valBits, sig.width, radix);
                  const shortScope =
                    sig.scopePath.length > 1
                      ? sig.scopePath.slice(1).join('.') + '.'
                      : '';

                  return (
                    <div
                      key={uid}
                      className={`vcd-signal-row ${uid === activeRowUid ? 'active' : ''}`}
                      style={{ height: `${ROW_HEIGHT}px` }}
                      onClick={() => setActiveRowUid(uid)}
                      title={sig.fullName}
                    >
                      <span className="vcd-sig-name mono">
                        <small>{shortScope}</small>
                        {sig.displayName}
                      </span>

                      <span className="vcd-sig-val mono">= {formatted}</span>

                      <span className="vcd-row-actions">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveSignal(uid, -1);
                          }}
                          title="上へ移動"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveSignal(uid, 1);
                          }}
                          title="下へ移動"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSignalPlot(uid);
                          }}
                          title="波形から削除"
                        >
                          ×
                        </button>
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Waves Canvas */}
              <div ref={waveWrapRef} className="vcd-canvas-col">
                <canvas
                  ref={canvasRef}
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                  onMouseLeave={handleMouseUp}
                  onWheel={handleWheel}
                  style={{ display: 'block', cursor: 'crosshair' }}
                />
              </div>
            </div>
          </div>

          {/* Horizontal Scroll / Pan Slider */}
          <div className="vcd-pan-bar">
            <span>時間スクロール (Shift+ドラッグ / ホイール操作可):</span>
            <input
              type="range"
              min={0}
              max={Math.max(0, Math.round(totalEndTime - viewSpan * 0.5))}
              value={Math.round(viewStart)}
              onChange={(e) => clampView(Number(e.target.value), viewSpan)}
            />
            <span className="mono">
              表示範囲: {formatSimTime(Math.round(viewStart), vcd.timescaleValue, vcd.timescaleUnit)}
              {' 〜 '}
              {formatSimTime(
                Math.round(viewStart + viewSpan),
                vcd.timescaleValue,
                vcd.timescaleUnit
              )}
            </span>
          </div>
        </>
      )}
    </div>
  );
};
