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
      return '【IDLE (停止)】HALT命令の実行により動作を完了し、IDLE状態で待機しています。Reset または Step / Run で再開できます。';
    }
    return '【IDLE (待機)】動作開始待ち状態です。次のクロックで run=1 が入力されると FETCHA へ遷移し、PC=0x000 から命令フェッチを開始します。';
  }
  if (snap.cs === CpuState.FETCHA) {
    return `【FETCHA (命令フェッチ前半)】pc2abus=1, pcinc=1: PC (${formatVal12(
      snap.pcout,
      'hex'
    )}) をアドレスバス (abus) に出力して RAM へ命令読み出しを要求し、クロック立ち上がりで PC を +1 インクリメントします。`;
  }
  if (snap.cs === CpuState.FETCHB) {
    const nextAsm = disassembleWord(snap.ramout, labelsByAddr);
    return `【FETCHB (命令フェッチ後半)】ram2dbus=1, dbus2ir=1: RAMから出力された命令語 (${formatVal16(
      snap.ramout,
      'hex'
    )} = ${nextAsm}) をデータバス (dbus) 経由で命令レジスタ (IR) にラッチします。`;
  }
  if (snap.cs === CpuState.EXECA) {
    if (s.halt) {
      return `【EXECA: ${irAsm}】halt=1: 停止信号がアサートされ、次のクロック立ち上がりで IDLE 状態に戻ります。`;
    }
    if (s.cont) {
      return `【EXECA: ${irAsm}】ir2abus=1, cont=1: IR下位12bit (${formatVal12(
        snap.abus,
        'hex'
      )}) を abus に出力して同期RAMからのデータ読み出しを開始し、4サイクル目の EXECB へ遷移します。`;
    }
    if (s.ir2dbus && s.dbus2qtop) {
      return `【EXECA: ${irAsm}】ir2dbus=1, dbus2qtop=1, push=1: IR下位12bitを16bit符号拡張した値 (${formatVal16(
        snap.dbus,
        'hex'
      )} / ${toSigned16(snap.dbus ?? 0)}) を dbus 経由でスタックトップ q[0] にプッシュします。`;
    }
    if (s.dbus2ram) {
      return `【EXECA: ${irAsm}】ir2abus=1, qtop2dbus=1, dbus2ram=1, pop=1: スタックトップ qtop (${formatVal16(
        snap.qtop,
        'hex'
      )}) を RAM[${formatVal12(snap.abus, 'hex')}] に書き込み、スタックをポップします。`;
    }
    if (s.abus2pc && !s.pop) {
      return `【EXECA: ${irAsm}】ir2abus=1, abus2pc=1: 分岐先アドレス (${formatVal12(
        snap.abus,
        'hex'
      )}) を abus 経由で PC にロードします。`;
    }
    if (s.pop && !s.dbus2qtop && !s.dbus2ram && !s.dbus2obuf) {
      const taken = s.abus2pc;
      return `【EXECA: ${irAsm}】qtop=${toSigned16(snap.qtop)} のため分岐${
        taken ? `成立 (ir2abus=1, abus2pc=1 → PC=${formatVal12(snap.abus, 'hex')})` : '不成立 (PC維持)'
      }。pop=1 で条件値をスタックからポップします。`;
    }
    if (s.in2dbus) {
      return `【EXECA: IN】in2dbus=1, dbus2qtop=1, push=1: 入力ポート in (${formatVal16(
        snap.inPort,
        'hex'
      )} / ${toSigned16(snap.inPort)}) を dbus 経由でスタックにプッシュします。`;
    }
    if (s.dbus2obuf) {
      return `【EXECA: OUT】qtop2dbus=1, dbus2obuf=1, pop=1: スタックトップ (${formatVal16(
        snap.qtop,
        'hex'
      )} / ${toSigned16(snap.qtop)}) を出力バッファ obuf0 (out) にラッチし、ポップします。`;
    }
    if (s.alu2dbus) {
      return `【EXECA: ${irAsm}】alu2dbus=1, dbus2qtop=1${
        s.pop ? ', pop=1 (2項演算)' : ' (単項演算)'
      }: ALU演算結果 (${formatVal16(snap.aluout, 'hex')} / ${toSigned16(
        snap.aluout
      )}) を dbus 経由でスタックトップ q[0] に格納します。`;
    }
  }
  if (snap.cs === CpuState.EXECB) {
    return `【EXECB: ${irAsm}】ram2dbus=1, dbus2qtop=1, push=1: 同期RAMから読み出された値 (${formatVal16(
      snap.ramout,
      'hex'
    )} / ${toSigned16(snap.ramout)}) を dbus 経由でスタックトップ q[0] にプッシュします。`;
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

  const abusColor = abusActive ? '#3b82f6' : '#64748b';
  const dbusColor = dbusActive ? '#10b981' : '#64748b';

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

  const irDecoded = disassembleWord(snap.irout, labelsByAddr);

  return (
    <div className="datapath-container">
      {/* FPGA-style State LEDs bar */}
      <div className="state-led-bar">
        <span className="state-bar-title">STATE (LED[4:0]):</span>
        {[
          CpuState.IDLE,
          CpuState.FETCHA,
          CpuState.FETCHB,
          CpuState.EXECA,
          CpuState.EXECB,
        ].map((st) => {
          const isCur = snap.cs === st;
          return (
            <span
              key={st}
              className={`state-pill ${isCur ? 'active' : ''} ${
                st === CpuState.IDLE && snap.halted ? 'halted' : ''
              }`}
            >
              <span className="led-dot" />
              {STATE_NAMES[st]}
            </span>
          );
        })}
      </div>

      {/* SVG Block Diagram faithfully matching cpu-arch.png */}
      <svg
        viewBox="0 0 760 355"
        className="datapath-svg"
        role="img"
        aria-label="TINYCPU Internal Architecture Diagram"
      >
        <defs>
          <marker id="arrow-idle" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
          </marker>
          <marker id="arrow-abus" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#3b82f6" />
          </marker>
          <marker id="arrow-dbus" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#10b981" />
          </marker>
          <marker id="arrow-alu" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#f59e0b" />
          </marker>
        </defs>

        {/* ================= MODULES (TOP ROW) ================= */}
        {/* state0 */}
        <rect x="18" y="16" width="90" height="72" rx="6" {...boxStyle(true, '#8b5cf6')} />
        <text x="63" y="35" textAnchor="middle" className="svg-mod-title">state0</text>
        <text x="63" y="57" textAnchor="middle" className="svg-val-accent">{STATE_NAMES[snap.cs]}</text>
        <text x="63" y="76" textAnchor="middle" className="svg-sub">
          {s.cont ? 'cont=1' : s.halt ? 'halt=1' : `clk=${snap.clockCount}`}
        </text>

        {/* pc0 */}
        <rect
          x="124"
          y="16"
          width="112"
          height="72"
          rx="6"
          {...boxStyle(s.pcinc || s.abus2pc || s.pc2abus, '#3b82f6')}
        />
        <text x="180" y="34" textAnchor="middle" className="svg-mod-title">
          pc0 {s.pcinc ? '(+1)' : s.abus2pc ? '(LOAD)' : ''}
        </text>
        <text x="180" y="56" textAnchor="middle" className="svg-val">
          {formatVal12(snap.pcout, format)}
        </text>
        <text x="148" y="80" textAnchor="middle" className="svg-port">d</text>
        <text x="210" y="80" textAnchor="middle" className="svg-port">q</text>

        {/* ir0 */}
        <rect
          x="252"
          y="16"
          width="142"
          height="72"
          rx="6"
          {...boxStyle(s.dbus2ir || s.ir2abus || s.ir2dbus, '#10b981')}
        />
        <text x="323" y="33" textAnchor="middle" className="svg-mod-title">
          ir0 {s.dbus2ir ? '(LOAD)' : ''}
        </text>
        <text x="323" y="52" textAnchor="middle" className="svg-val">
          {formatVal16(snap.irout, 'hex')}
        </text>
        <text x="323" y="68" textAnchor="middle" className="svg-decoded">
          {irDecoded}
        </text>
        <text x="282" y="82" textAnchor="middle" className="svg-port">d</text>
        <text x="352" y="82" textAnchor="middle" className="svg-port">q[11:0]</text>

        {/* obuf0 */}
        <rect
          x="408"
          y="16"
          width="96"
          height="72"
          rx="6"
          {...boxStyle(s.dbus2obuf, '#10b981')}
        />
        <text x="456" y="34" textAnchor="middle" className="svg-mod-title">
          obuf0 (OUT)
        </text>
        <text x="456" y="56" textAnchor="middle" className="svg-val-out">
          {formatVal16(snap.out, format)}
        </text>
        <text x="456" y="80" textAnchor="middle" className="svg-port">d</text>

        {/* stack0 */}
        <rect
          x="520"
          y="16"
          width="176"
          height="78"
          rx="6"
          {...boxStyle(s.dbus2qtop || s.push || s.pop || s.qtop2dbus, '#10b981')}
        />
        <text x="608" y="33" textAnchor="middle" className="svg-mod-title">
          stack0 {s.push ? '(PUSH)' : s.pop ? '(POP)' : s.dbus2qtop ? '(LOAD)' : ''}
        </text>
        <text x="532" y="53" className="svg-sub">
          qtop: <tspan className="svg-val-inline">{formatVal16(snap.qtop, format)}</tspan>
        </text>
        <text x="532" y="71" className="svg-sub">
          qnext: <tspan className="svg-val-inline">{formatVal16(snap.qnext, format)}</tspan>
        </text>
        <text x="545" y="88" textAnchor="middle" className="svg-port">d</text>

        {/* ================= ABUS (12-bit) ================= */}
        <line
          x1="55"
          y1="142"
          x2="405"
          y2="142"
          stroke={abusColor}
          strokeWidth={abusActive ? 4 : 2.5}
        />
        <text x="16" y="138" className="svg-bus-label" fill={abusColor}>abus</text>
        <text x="16" y="153" className="svg-bus-val" fill={abusColor}>
          {formatVal12(snap.abus, format)}
        </text>

        {/* abus -> pc0.d (abus2pc) */}
        <line
          x1="148"
          y1="142"
          x2="148"
          y2="91"
          {...wire(s.abus2pc, '#3b82f6')}
          markerEnd={s.abus2pc ? 'url(#arrow-abus)' : 'url(#arrow-idle)'}
        />
        {/* pc0.q -> abus (pc2abus) */}
        <line
          x1="210"
          y1="88"
          x2="210"
          y2="139"
          {...wire(s.pc2abus, '#3b82f6')}
          markerEnd={s.pc2abus ? 'url(#arrow-abus)' : 'url(#arrow-idle)'}
        />
        {/* ir0.q -> abus (ir2abus) */}
        <line
          x1="346"
          y1="88"
          x2="346"
          y2="139"
          {...wire(s.ir2abus, '#3b82f6')}
          markerEnd={s.ir2abus ? 'url(#arrow-abus)' : 'url(#arrow-idle)'}
        />

        {/* ================= DBUS (16-bit) ================= */}
        <line
          x1="55"
          y1="205"
          x2="635"
          y2="205"
          stroke={dbusColor}
          strokeWidth={dbusActive ? 4 : 2.5}
        />
        <text x="16" y="201" className="svg-bus-label" fill={dbusColor}>dbus</text>
        <text x="16" y="216" className="svg-bus-val" fill={dbusColor}>
          {formatVal16(snap.dbus, format)}
        </text>

        {/* dbus -> ir0.d (dbus2ir) */}
        <line
          x1="282"
          y1="205"
          x2="282"
          y2="91"
          {...wire(s.dbus2ir, '#10b981')}
          markerEnd={s.dbus2ir ? 'url(#arrow-dbus)' : 'url(#arrow-idle)'}
        />
        {/* ir0.q -> dbus (ir2dbus sign-ext) */}
        <line
          x1="370"
          y1="88"
          x2="370"
          y2="202"
          {...wire(s.ir2dbus, '#10b981')}
          markerEnd={s.ir2dbus ? 'url(#arrow-dbus)' : 'url(#arrow-idle)'}
        />
        {/* dbus -> obuf0.d (dbus2obuf) */}
        <line
          x1="456"
          y1="205"
          x2="456"
          y2="91"
          {...wire(s.dbus2obuf, '#10b981')}
          markerEnd={s.dbus2obuf ? 'url(#arrow-dbus)' : 'url(#arrow-idle)'}
        />
        {/* dbus -> stack0.d (dbus2qtop) */}
        <line
          x1="545"
          y1="205"
          x2="545"
          y2="97"
          {...wire(s.dbus2qtop, '#10b981')}
          markerEnd={s.dbus2qtop ? 'url(#arrow-dbus)' : 'url(#arrow-idle)'}
        />

        {/* stack0.qtop -> dbus (qtop2dbus) & alu0.a */}
        <polyline
          points="696,65 712,65 712,158 585,158 585,202"
          fill="none"
          {...wire(s.qtop2dbus, '#10b981')}
          markerEnd={s.qtop2dbus ? 'url(#arrow-dbus)' : 'url(#arrow-idle)'}
        />
        {/* stack0.qtop -> alu0.a */}
        <polyline
          points="696,65 712,65 712,175 654,175 654,195"
          fill="none"
          stroke={s.alu2dbus ? '#f59e0b' : '#475569'}
          strokeWidth={s.alu2dbus ? 2.4 : 1.5}
          markerEnd={s.alu2dbus ? 'url(#arrow-alu)' : 'url(#arrow-idle)'}
        />
        {/* stack0.qnext -> alu0.b */}
        <polyline
          points="696,42 734,42 734,195"
          fill="none"
          stroke={s.alu2dbus ? '#f59e0b' : '#475569'}
          strokeWidth={s.alu2dbus ? 2.4 : 1.5}
          markerEnd={s.alu2dbus ? 'url(#arrow-alu)' : 'url(#arrow-idle)'}
        />

        {/* ================= ALU0 (TRAPEZOID) ================= */}
        <polygon
          points="630,198 678,198 692,218 706,198 752,198 725,278 657,278"
          {...boxStyle(s.alu2dbus, '#f59e0b')}
        />
        <text x="655" y="213" textAnchor="middle" className="svg-port">a</text>
        <text x="730" y="213" textAnchor="middle" className="svg-port">b</text>
        <text x="691" y="238" textAnchor="middle" className="svg-mod-title">alu0</text>
        <text x="691" y="256" textAnchor="middle" className="svg-sub">
          {formatVal16(snap.aluout, format)}
        </text>
        <text x="691" y="272" textAnchor="middle" className="svg-port">s</text>

        {/* alu0.s -> dbus (alu2dbus) */}
        <polyline
          points="691,278 691,304 612,304 612,208"
          fill="none"
          {...wire(s.alu2dbus, '#10b981')}
          markerEnd={s.alu2dbus ? 'url(#arrow-dbus)' : 'url(#arrow-idle)'}
        />

        {/* ================= RAM0 (BOTTOM) ================= */}
        <rect
          x="55"
          y="265"
          width="415"
          height="72"
          rx="6"
          {...boxStyle(s.dbus2ram || s.ram2dbus || snap.cs === CpuState.FETCHA || (snap.cs === CpuState.EXECA && s.cont), '#3b82f6')}
        />
        <text x="262" y="302" textAnchor="middle" className="svg-mod-title">
          ram0 (4096 × 16-bit Block RAM) {s.dbus2ram ? '[WRITE]' : ''}
        </text>
        <text x="262" y="322" textAnchor="middle" className="svg-sub">
          ramout (q) = {formatVal16(snap.ramout, format)}
        </text>
        <text x="115" y="282" textAnchor="middle" className="svg-port">addr</text>
        <text x="225" y="282" textAnchor="middle" className="svg-port">d</text>
        <text x="375" y="282" textAnchor="middle" className="svg-port">q</text>

        {/* abus -> ram0.addr */}
        <line
          x1="115"
          y1="142"
          x2="115"
          y2="262"
          {...wire(abusActive, '#3b82f6')}
          markerEnd={abusActive ? 'url(#arrow-abus)' : 'url(#arrow-idle)'}
        />
        {/* dbus -> ram0.d (dbus2ram) */}
        <line
          x1="225"
          y1="205"
          x2="225"
          y2="262"
          {...wire(s.dbus2ram, '#10b981')}
          markerEnd={s.dbus2ram ? 'url(#arrow-dbus)' : 'url(#arrow-idle)'}
        />
        {/* ram0.q -> dbus (ram2dbus) */}
        <line
          x1="375"
          y1="265"
          x2="375"
          y2="208"
          {...wire(s.ram2dbus, '#10b981')}
          markerEnd={s.ram2dbus ? 'url(#arrow-dbus)' : 'url(#arrow-idle)'}
        />

        {/* ================= IN PORT ================= */}
        <rect
          x="498"
          y="282"
          width="88"
          height="52"
          rx="6"
          {...boxStyle(s.in2dbus, '#10b981')}
        />
        <text x="542" y="302" textAnchor="middle" className="svg-mod-title">in (Port)</text>
        <text x="542" y="322" textAnchor="middle" className="svg-val">
          {formatVal16(snap.inPort, format)}
        </text>
        <line
          x1="542"
          y1="282"
          x2="542"
          y2="208"
          {...wire(s.in2dbus, '#10b981')}
          markerEnd={s.in2dbus ? 'url(#arrow-dbus)' : 'url(#arrow-idle)'}
        />
      </svg>

      {/* Live Cycle / Instruction Explanation Box */}
      <div className="cycle-explanation">
        {describeCurrentCycle(snap, labelsByAddr)}
      </div>
    </div>
  );
};
