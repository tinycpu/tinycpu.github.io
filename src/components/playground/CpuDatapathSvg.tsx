import React from 'react';
import {
  CpuState,
  STATE_NAMES,
  disassembleWord,
  toSigned16,
  type CpuSnapshot,
} from '../../core/tinycpu';

export type NumberFormat = 'hex' | 'dec' | 'bin';

export function formatVal16(val: number | null, fmt: NumberFormat): string {
  if (val === null) return 'zzzz';
  const u = val & 0xffff;
  if (fmt === 'dec') return `${toSigned16(u)}`;
  if (fmt === 'bin') return u.toString(2).padStart(16, '0');
  return '0x' + u.toString(16).toUpperCase().padStart(4, '0');
}

export function formatVal12(val: number | null, fmt: NumberFormat): string {
  if (val === null) return 'xxx';
  const u = val & 0xfff;
  if (fmt === 'dec') return `${u}`;
  if (fmt === 'bin') return u.toString(2).padStart(12, '0');
  return '0x' + u.toString(16).toUpperCase().padStart(3, '0');
}

export function describeCurrentCycle(
  snap: CpuSnapshot,
  labelsByAddr: Map<number, string[]>
): string {
  const s = snap.signals;
  const irAsm = disassembleWord(snap.irout, labelsByAddr);

  if (snap.cs === CpuState.IDLE) {
    if (snap.halted) {
      return '【状態 IDLE (停止)】HALT命令により halt=1 となって IDLE に遷移し停止しました。Reset または Step / Run で再実行できます。';
    }
    return '【状態 IDLE (待機)】動作開始待ちです。run=1 で次のクロック立ち上がり時に状態 FETCH へ遷移します。';
  }

  if (snap.cs === CpuState.FETCH) {
    const fetchedAsm =
      snap.ramout !== null ? disassembleWord(snap.ramout, labelsByAddr) : '---';
    return `【状態 FETCH (命令フェッチ)】pc2abus=1, ram2dbus=1, dbus2ir=1, pcinc=1: pcout (${formatVal12(
      snap.pcout,
      'hex'
    )}) → abus → ram0非同期読み出し (${formatVal16(
      snap.ramout,
      'hex'
    )}: ${fetchedAsm}) → dbus → ir0 へ1クロックで取り込み、同時に pc0 を +1 します。`;
  }

  if (snap.cs === CpuState.EXEC) {
    if (s.halt) {
      return `【状態 EXEC: ${irAsm}】halt=1: 次のクロック立ち上がりで状態 IDLE に遷移して停止します。`;
    }
    if (s.ir2dbus && s.dbus2stack) {
      return `【状態 EXEC: ${irAsm}】ir2dbus=1, dbus2stack=1, push=1: ir0下位12bitを符号拡張した値 (${formatVal16(
        snap.dbus,
        'hex'
      )} / ${toSigned16(snap.dbus ?? 0)}) を dbus 経由で stack0 にプッシュします。`;
    }
    if (s.ir2abus && s.ram2dbus && s.dbus2stack) {
      return `【状態 EXEC: ${irAsm}】ir2abus=1, ram2dbus=1, dbus2stack=1, push=1: ir0下位12bit (${formatVal12(
        snap.abus,
        'hex'
      )}) → abus → ram0非同期読み出し (${formatVal16(
        snap.ramout,
        'hex'
      )} / ${toSigned16(snap.ramout ?? 0)}) → dbus → stack0 に1クロックでプッシュします。`;
    }
    if (s.dbus2ram) {
      return `【状態 EXEC: ${irAsm}】ir2abus=1, stack2dbus=1, dbus2ram=1, pop=1: qtop (${formatVal16(
        snap.qtop,
        'hex'
      )} / ${toSigned16(snap.qtop)}) を dbus 経由で ram0[${formatVal12(
        snap.abus,
        'hex'
      )}] に書き込み、stack0 をポップします。`;
    }
    if (s.abus2pc && !s.pop) {
      return `【状態 EXEC: ${irAsm}】ir2abus=1, abus2pc=1: 分岐先アドレス (${formatVal12(
        snap.abus,
        'hex'
      )}) を abus 経由で pc0 にロードします。`;
    }
    if (s.pop && !s.dbus2stack && !s.dbus2ram && !s.dbus2out) {
      const taken = s.abus2pc;
      return `【状態 EXEC: ${irAsm}】qtop=${toSigned16(snap.qtop)} のため分岐${
        taken
          ? `成立 (ir2abus=1, abus2pc=1 → pc0=${formatVal12(snap.abus, 'hex')})`
          : '不成立 (pc0維持)'
      }。pop=1 により条件値を stack0 からポップします。`;
    }
    if (s.dbus2out) {
      return `【状態 EXEC: OUT】stack2dbus=1, dbus2out=1, pop=1: qtop (${formatVal16(
        snap.qtop,
        'hex'
      )} / ${toSigned16(snap.qtop)}) を dbus 経由で出力バッファ outbuf0 (out) にロードし、ポップします。`;
    }
    if (s.alu2dbus) {
      return `【状態 EXEC: ${irAsm}】alu2dbus=1, dbus2stack=1${
        s.pop ? ', pop=1 (2項演算)' : ' (単項演算)'
      }: alu0 の演算結果 (${formatVal16(snap.aluout, 'hex')} / ${toSigned16(
        snap.aluout
      )}) を dbus 経由で stack0 の先頭 q[0] に書き込みます。`;
    }
  }

  return '';
}

interface Props {
  snapshot: CpuSnapshot;
  format: NumberFormat;
  labelsByAddr: Map<number, string[]>;
}

export const CpuDatapathSvg: React.FC<Props> = ({ snapshot: snap, format, labelsByAddr }) => {
  const s = snap.signals;
  const abusActive = snap.abus !== null;
  const dbusActive = snap.dbus !== null;

  const abusColor = abusActive ? '#3b82f6' : '#475569';
  const dbusColor = dbusActive ? '#10b981' : '#475569';

  const wire = (active: boolean, activeColor: string) => ({
    stroke: active ? activeColor : '#475569',
    strokeWidth: active ? 3.2 : 1.6,
    strokeDasharray: active ? '6 3' : undefined,
    className: active ? 'tinycpu-wire-active' : undefined,
  });

  const boxStyle = (active: boolean, borderColor: string = '#3b82f6') => ({
    fill: active ? 'rgba(30, 58, 138, 0.28)' : '#0f172a',
    stroke: active ? borderColor : '#334155',
    strokeWidth: active ? 2.4 : 1.5,
  });

  const ctrlTag = (x: number, y: number, label: string, active: boolean, color: string = '#10b981') => (
    <g>
      <rect
        x={x - label.length * 3.5 - 5}
        y={y - 9}
        width={label.length * 7 + 10}
        height={15}
        rx={3}
        fill={active ? 'rgba(16, 185, 129, 0.22)' : '#0b1120'}
        stroke={active ? color : '#334155'}
        strokeWidth={active ? 1.4 : 0.9}
      />
      <text
        x={x}
        y={y + 2}
        textAnchor="middle"
        fill={active ? '#a7f3d0' : '#64748b'}
        fontSize="9.5"
        fontWeight={active ? 700 : 500}
        fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
      >
        {label}
      </text>
    </g>
  );

  const irDecoded = disassembleWord(snap.irout, labelsByAddr);

  return (
    <div className="datapath-container">
      {/* 3-State FSM Pill Bar (IDLE -> FETCH -> EXEC) */}
      <div className="state-led-bar">
        <span className="state-bar-title">STATE (2-clock/inst):</span>
        {[CpuState.IDLE, CpuState.FETCH, CpuState.EXEC].map((st) => {
          const isCur = snap.cs === st;
          return (
            <span
              key={st}
              className={`state-pill ${isCur ? 'active' : ''} ${
                st === CpuState.IDLE && snap.halted ? 'halted' : ''
              }`}
            >
              <span className="led-dot" />
              {STATE_NAMES[st]} (2&apos;b{st.toString(2).padStart(2, '0')})
            </span>
          );
        })}
        {snap.stackOverflow && (
          <span className="stack-overflow-warn">⚠ 4段スタック上限超過</span>
        )}
      </div>

      {/* SVG Block Diagram matching verilog4.pptx Slides 9-22:
          Top Row:    state0 | pc0 | ram0
          Middle:     abus (12-bit) & dbus (16-bit)
          Bottom Row: outbuf0 | stack0 | alu0 | ir0
      */}
      <svg
        viewBox="0 0 780 420"
        className="datapath-svg"
        role="img"
        aria-label="TinyCPU Datapath Diagram (verilog4.pptx layout)"
      >
        <defs>
          <marker id="arr-idle" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
          </marker>
          <marker id="arr-abus" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#3b82f6" />
          </marker>
          <marker id="arr-dbus" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#10b981" />
          </marker>
          <marker id="arr-alu" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#f59e0b" />
          </marker>
        </defs>

        {/* ================= TOP ROW: state0, pc0, ram0 ================= */}
        {/* state0 */}
        <rect x="24" y="26" width="128" height="84" rx="7" {...boxStyle(true, '#8b5cf6')} />
        <text x="88" y="46" textAnchor="middle" className="svg-mod-title">state0</text>
        <text x="88" y="70" textAnchor="middle" className="svg-val-accent">
          {STATE_NAMES[snap.cs]}
        </text>
        <text x="88" y="90" textAnchor="middle" className="svg-sub">
          clk={snap.clockCount} | inst={snap.instructionCount}
        </text>
        {ctrlTag(88, 124, `halt=${s.halt ? 1 : 0}`, s.halt, '#f59e0b')}

        {/* pc0 */}
        <rect
          x="195"
          y="26"
          width="175"
          height="84"
          rx="7"
          {...boxStyle(s.pcinc || s.abus2pc || s.pc2abus, '#3b82f6')}
        />
        <text x="282" y="45" textAnchor="middle" className="svg-mod-title">
          pc0 (12-bit)
        </text>
        <text x="282" y="69" textAnchor="middle" className="svg-val">
          pcout = {formatVal12(snap.pcout, format)}
        </text>
        <text x="232" y="102" textAnchor="middle" className="svg-port">q</text>
        <text x="332" y="102" textAnchor="middle" className="svg-port">d</text>
        {ctrlTag(282, 14, `pcinc=${s.pcinc ? 1 : 0}`, s.pcinc, '#3b82f6')}

        {/* ram0 */}
        <rect
          x="420"
          y="26"
          width="330"
          height="84"
          rx="7"
          {...boxStyle(s.ram2dbus || s.dbus2ram || abusActive, '#3b82f6')}
        />
        <text x="585" y="45" textAnchor="middle" className="svg-mod-title">
          ram0 (4096 × 16-bit 非同期読み出し)
        </text>
        <text x="585" y="69" textAnchor="middle" className="svg-val">
          ramout = {snap.ramout !== null ? formatVal16(snap.ramout, format) : 'xxxx'}
        </text>
        <text x="468" y="102" textAnchor="middle" className="svg-port">q (ramout)</text>
        <text x="585" y="102" textAnchor="middle" className="svg-port">d</text>
        <text x="700" y="102" textAnchor="middle" className="svg-port">addr</text>

        {/* ================= MIDDLE BUSES: abus & dbus ================= */}
        {/* abus (y = 175) */}
        <line
          x1="70"
          y1="175"
          x2="745"
          y2="175"
          stroke={abusColor}
          strokeWidth={abusActive ? 4 : 2.5}
        />
        <text x="16" y="171" className="svg-bus-label" fill={abusColor}>abus</text>
        <text x="16" y="185" className="svg-bus-val" fill={abusColor}>
          {formatVal12(snap.abus, format)}
        </text>

        {/* pc0.q -> abus (pc2abus) */}
        <line
          x1="232"
          y1="110"
          x2="232"
          y2="172"
          {...wire(s.pc2abus, '#3b82f6')}
          markerEnd={s.pc2abus ? 'url(#arr-abus)' : 'url(#arr-idle)'}
        />
        {ctrlTag(232, 141, 'pc2abus', s.pc2abus, '#3b82f6')}

        {/* abus -> pc0.d (abus2pc) */}
        <line
          x1="332"
          y1="175"
          x2="332"
          y2="113"
          {...wire(s.abus2pc, '#3b82f6')}
          markerEnd={s.abus2pc ? 'url(#arr-abus)' : 'url(#arr-idle)'}
        />
        {ctrlTag(332, 141, 'abus2pc', s.abus2pc, '#3b82f6')}

        {/* abus -> ram0.addr */}
        <line
          x1="700"
          y1="175"
          x2="700"
          y2="113"
          {...wire(abusActive, '#3b82f6')}
          markerEnd={abusActive ? 'url(#arr-abus)' : 'url(#arr-idle)'}
        />

        {/* dbus (y = 228) */}
        <line
          x1="70"
          y1="228"
          x2="755"
          y2="228"
          stroke={dbusColor}
          strokeWidth={dbusActive ? 4 : 2.5}
        />
        <text x="16" y="224" className="svg-bus-label" fill={dbusColor}>dbus</text>
        <text x="16" y="238" className="svg-bus-val" fill={dbusColor}>
          {formatVal16(snap.dbus, format)}
        </text>

        {/* ram0.q -> dbus (ram2dbus) */}
        <line
          x1="468"
          y1="110"
          x2="468"
          y2="225"
          {...wire(s.ram2dbus, '#10b981')}
          markerEnd={s.ram2dbus ? 'url(#arr-dbus)' : 'url(#arr-idle)'}
        />
        {ctrlTag(468, 198, 'ram2dbus', s.ram2dbus, '#10b981')}

        {/* dbus -> ram0.d (dbus2ram) */}
        <line
          x1="585"
          y1="228"
          x2="585"
          y2="113"
          {...wire(s.dbus2ram, '#10b981')}
          markerEnd={s.dbus2ram ? 'url(#arr-dbus)' : 'url(#arr-idle)'}
        />
        {ctrlTag(585, 152, 'dbus2ram', s.dbus2ram, '#10b981')}

        {/* ================= BOTTOM ROW: outbuf0, stack0, alu0, ir0 ================= */}
        {/* outbuf0 */}
        <rect
          x="28"
          y="302"
          width="116"
          height="92"
          rx="7"
          {...boxStyle(s.dbus2out, '#10b981')}
        />
        <text x="86" y="320" textAnchor="middle" className="svg-port">d</text>
        <text x="86" y="344" textAnchor="middle" className="svg-mod-title">outbuf0</text>
        <text x="86" y="370" textAnchor="middle" className="svg-val-out">
          {formatVal16(snap.out, format)}
        </text>
        <text x="86" y="387" textAnchor="middle" className="svg-port">q (out)</text>

        {/* dbus -> outbuf0.d (dbus2out) */}
        <line
          x1="86"
          y1="228"
          x2="86"
          y2="299"
          {...wire(s.dbus2out, '#10b981')}
          markerEnd={s.dbus2out ? 'url(#arr-dbus)' : 'url(#arr-idle)'}
        />
        {ctrlTag(86, 265, 'dbus2out', s.dbus2out, '#10b981')}

        {/* stack0 */}
        <rect
          x="166"
          y="302"
          width="186"
          height="92"
          rx="7"
          {...boxStyle(s.dbus2stack || s.stack2dbus || s.push || s.pop, '#10b981')}
        />
        <text x="200" y="318" textAnchor="middle" className="svg-port">d</text>
        <text x="259" y="324" textAnchor="middle" className="svg-mod-title">
          stack0 (4段)
        </text>
        <text x="178" y="346" className="svg-sub">
          qtop: <tspan className="svg-val-inline">{formatVal16(snap.qtop, format)}</tspan>
        </text>
        <text x="178" y="366" className="svg-sub">
          qnext: <tspan className="svg-val-inline">{formatVal16(snap.qnext, format)}</tspan>
        </text>
        {ctrlTag(216, 405, `push=${s.push ? 1 : 0}`, s.push, '#10b981')}
        {ctrlTag(296, 405, `pop=${s.pop ? 1 : 0}`, s.pop, '#10b981')}

        {/* dbus -> stack0.d (dbus2stack) */}
        <line
          x1="200"
          y1="228"
          x2="200"
          y2="299"
          {...wire(s.dbus2stack, '#10b981')}
          markerEnd={s.dbus2stack ? 'url(#arr-dbus)' : 'url(#arr-idle)'}
        />
        {ctrlTag(200, 265, 'dbus2stack', s.dbus2stack, '#10b981')}

        {/* stack0.qtop -> dbus (stack2dbus) */}
        <polyline
          points="352,342 368,342 368,231"
          fill="none"
          {...wire(s.stack2dbus, '#10b981')}
          markerEnd={s.stack2dbus ? 'url(#arr-dbus)' : 'url(#arr-idle)'}
        />
        {ctrlTag(310, 265, 'stack2dbus', s.stack2dbus, '#10b981')}

        {/* stack0.qtop -> alu0.a & stack0.qnext -> alu0.b */}
        <line
          x1="352"
          y1="342"
          x2="397"
          y2="342"
          stroke={s.alu2dbus ? '#f59e0b' : '#475569'}
          strokeWidth={s.alu2dbus ? 2.4 : 1.5}
          markerEnd={s.alu2dbus ? 'url(#arr-alu)' : 'url(#arr-idle)'}
        />
        <line
          x1="352"
          y1="366"
          x2="397"
          y2="366"
          stroke={s.alu2dbus ? '#f59e0b' : '#475569'}
          strokeWidth={s.alu2dbus ? 2.4 : 1.5}
          markerEnd={s.alu2dbus ? 'url(#arr-alu)' : 'url(#arr-idle)'}
        />

        {/* alu0 */}
        <rect
          x="400"
          y="302"
          width="148"
          height="92"
          rx="7"
          {...boxStyle(s.alu2dbus, '#f59e0b')}
        />
        <text x="412" y="346" className="svg-port">a</text>
        <text x="412" y="370" className="svg-port">b</text>
        <text x="536" y="358" textAnchor="end" className="svg-port">f</text>
        <text x="474" y="318" textAnchor="middle" className="svg-port">s (aluout)</text>
        <text x="474" y="346" textAnchor="middle" className="svg-mod-title">alu0</text>
        <text x="474" y="370" textAnchor="middle" className="svg-val">
          {formatVal16(snap.aluout, format)}
        </text>

        {/* alu0.s -> dbus (alu2dbus) */}
        <line
          x1="474"
          y1="302"
          x2="474"
          y2="231"
          {...wire(s.alu2dbus, '#10b981')}
          markerEnd={s.alu2dbus ? 'url(#arr-dbus)' : 'url(#arr-idle)'}
        />
        {ctrlTag(474, 265, 'alu2dbus', s.alu2dbus, '#10b981')}

        {/* ir0 */}
        <rect
          x="576"
          y="302"
          width="184"
          height="92"
          rx="7"
          {...boxStyle(s.dbus2ir || s.ir2abus || s.ir2dbus, '#10b981')}
        />
        <text x="615" y="318" textAnchor="middle" className="svg-port">q (irout)</text>
        <text x="732" y="318" textAnchor="middle" className="svg-port">d</text>
        <text x="668" y="338" textAnchor="middle" className="svg-mod-title">ir0 (16-bit)</text>
        <text x="668" y="360" textAnchor="middle" className="svg-val">
          {formatVal16(snap.irout, 'hex')}
        </text>
        <text x="668" y="380" textAnchor="middle" className="svg-decoded">
          {irDecoded}
        </text>

        {/* ir0.q[4:0] -> alu0.f */}
        <line
          x1="576"
          y1="354"
          x2="551"
          y2="354"
          stroke={s.alu2dbus ? '#f59e0b' : '#475569'}
          strokeWidth={s.alu2dbus ? 2.2 : 1.4}
          markerEnd={s.alu2dbus ? 'url(#arr-alu)' : 'url(#arr-idle)'}
        />

        {/* ir0.q -> dbus (ir2dbus sign-extended) */}
        <line
          x1="606"
          y1="302"
          x2="606"
          y2="231"
          {...wire(s.ir2dbus, '#10b981')}
          markerEnd={s.ir2dbus ? 'url(#arr-dbus)' : 'url(#arr-idle)'}
        />
        {ctrlTag(606, 265, 'ir2dbus', s.ir2dbus, '#10b981')}

        {/* ir0.q[11:0] -> abus (ir2abus) */}
        <line
          x1="668"
          y1="302"
          x2="668"
          y2="178"
          {...wire(s.ir2abus, '#3b82f6')}
          markerEnd={s.ir2abus ? 'url(#arr-abus)' : 'url(#arr-idle)'}
        />
        {ctrlTag(668, 202, 'ir2abus', s.ir2abus, '#3b82f6')}

        {/* dbus -> ir0.d (dbus2ir) */}
        <line
          x1="732"
          y1="228"
          x2="732"
          y2="299"
          {...wire(s.dbus2ir, '#10b981')}
          markerEnd={s.dbus2ir ? 'url(#arr-dbus)' : 'url(#arr-idle)'}
        />
        {ctrlTag(732, 265, 'dbus2ir', s.dbus2ir, '#10b981')}
      </svg>

      {/* Live Cycle / Instruction Explanation Box */}
      <div className="cycle-explanation">
        {describeCurrentCycle(snap, labelsByAddr)}
      </div>
    </div>
  );
};
