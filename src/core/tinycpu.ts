// Cycle-accurate TINYCPU simulator strictly following defs.v, state.v, counter.v, stack.v, alu.v, ram.v, tinycpu.v

export const CpuState = {
  IDLE: 0,   // 3'b000
  FETCHA: 1, // 3'b001
  FETCHB: 2, // 3'b010
  EXECA: 3,  // 3'b011
  EXECB: 4,  // 3'b100
} as const;

export type CpuStateCode = (typeof CpuState)[keyof typeof CpuState];

export const STATE_NAMES: Record<number, string> = {
  [CpuState.IDLE]: 'IDLE',
  [CpuState.FETCHA]: 'FETCHA',
  [CpuState.FETCHB]: 'FETCHB',
  [CpuState.EXECA]: 'EXECA',
  [CpuState.EXECB]: 'EXECB',
};

export const Opcode = {
  HALT: 0x0,
  PUSHI: 0x1,
  PUSH: 0x2,
  POP: 0x3,
  JMP: 0x4,
  JZ: 0x5,
  JNZ: 0x6,
  IN: 0xd,
  OUT: 0xe,
  OP: 0xf,
} as const;

export const AluFunc = {
  ADD: 0x00,
  SUB: 0x01,
  MUL: 0x02,
  SHL: 0x03,
  SHR: 0x04,
  BAND: 0x05,
  BOR: 0x06,
  BXOR: 0x07,
  AND: 0x08,
  OR: 0x09,
  EQ: 0x0a,
  NE: 0x0b,
  GE: 0x0c,
  LE: 0x0d,
  GT: 0x0e,
  LT: 0x0f,
  NEG: 0x10,
  BNOT: 0x11,
  NOT: 0x12,
} as const;

export const ALU_NAMES: Record<number, string> = {
  [AluFunc.ADD]: 'ADD',
  [AluFunc.SUB]: 'SUB',
  [AluFunc.MUL]: 'MUL',
  [AluFunc.SHL]: 'SHL',
  [AluFunc.SHR]: 'SHR',
  [AluFunc.BAND]: 'BAND',
  [AluFunc.BOR]: 'BOR',
  [AluFunc.BXOR]: 'BXOR',
  [AluFunc.AND]: 'AND',
  [AluFunc.OR]: 'OR',
  [AluFunc.EQ]: 'EQ',
  [AluFunc.NE]: 'NE',
  [AluFunc.GE]: 'GE',
  [AluFunc.LE]: 'LE',
  [AluFunc.GT]: 'GT',
  [AluFunc.LT]: 'LT',
  [AluFunc.NEG]: 'NEG',
  [AluFunc.BNOT]: 'BNOT',
  [AluFunc.NOT]: 'NOT',
};

export interface ControlSignals {
  halt: boolean;
  cont: boolean;
  pcinc: boolean;
  push: boolean;
  pop: boolean;
  abus2pc: boolean;
  dbus2ir: boolean;
  dbus2qtop: boolean;
  dbus2ram: boolean;
  dbus2obuf: boolean;
  pc2abus: boolean;
  ir2abus: boolean;
  ir2dbus: boolean;
  qtop2dbus: boolean;
  alu2dbus: boolean;
  ram2dbus: boolean;
  in2dbus: boolean;
}

export interface OutputLogEntry {
  clock: number;
  instructionCount: number;
  pc: number;
  value: number;
}

export interface CpuSnapshot {
  cs: CpuStateCode;
  pcout: number;       // 12-bit
  irout: number;       // 16-bit
  currentInstrAddr: number; // Address of instruction currently in IR (or fetched)
  stack: number[];     // 8 x 16-bit (q[0]..q[7])
  stackDepth: number;  // Logical depth tracker for visualization (0..8+)
  qtop: number;        // q[0]
  qnext: number;       // q[1]
  ramout: number;      // 16-bit synchronous output register q of ram0
  aluout: number;      // 16-bit combinational ALU result
  out: number;         // 16-bit obuf0 output
  inPort: number;      // 16-bit input port
  abus: number | null; // 12-bit address bus (null represents 12'hxxx)
  dbus: number | null; // 16-bit data bus (null represents 16'hzzzz)
  signals: ControlSignals;
  clockCount: number;
  instructionCount: number;
  halted: boolean;
  lastModifiedRamAddr: number | null;
  outHistory: OutputLogEntry[];
}

export const RAM_WORDS = 4096;
export const STACK_SIZE = 8;

export function toSigned16(val: number): number {
  const u = val & 0xffff;
  return u >= 0x8000 ? u - 0x10000 : u;
}

export function toSigned12(val: number): number {
  const u = val & 0xfff;
  return u >= 0x800 ? u - 0x1000 : u;
}

export function signExtend12To16(val12: number): number {
  const sign = val12 & 0x800;
  return sign ? ((val12 & 0xfff) | 0xf000) & 0xffff : val12 & 0xfff;
}

/**
 * Exact implementation of alu.v
 */
export function evaluateAlu(a16: number, b16: number, f5: number): number {
  const a = a16 & 0xffff;
  const b = b16 & 0xffff;
  const f = f5 & 0x1f;
  const x = (a + 0x8000) & 0xffff;
  const y = (b + 0x8000) & 0xffff;

  switch (f) {
    case AluFunc.ADD:
      return (b + a) & 0xffff;
    case AluFunc.SUB:
      return (b - a) & 0xffff;
    case AluFunc.MUL:
      return Math.imul(b, a) & 0xffff;
    case AluFunc.SHL:
      return a >= 16 ? 0 : (b << a) & 0xffff;
    case AluFunc.SHR:
      return a >= 16 ? 0 : (b >>> a) & 0xffff;
    case AluFunc.BAND:
      return (b & a) & 0xffff;
    case AluFunc.BOR:
      return (b | a) & 0xffff;
    case AluFunc.BXOR:
      return (b ^ a) & 0xffff;
    case AluFunc.AND:
      return b !== 0 && a !== 0 ? 1 : 0;
    case AluFunc.OR:
      return b !== 0 || a !== 0 ? 1 : 0;
    case AluFunc.EQ:
      return b === a ? 1 : 0;
    case AluFunc.NE:
      return b !== a ? 1 : 0;
    case AluFunc.GE:
      return y >= x ? 1 : 0;
    case AluFunc.LE:
      return y <= x ? 1 : 0;
    case AluFunc.GT:
      return y > x ? 1 : 0;
    case AluFunc.LT:
      return y < x ? 1 : 0;
    case AluFunc.NEG:
      return (-a) & 0xffff;
    case AluFunc.BNOT:
      return (~a) & 0xffff;
    case AluFunc.NOT:
      return a === 0 ? 1 : 0;
    default:
      return 0;
  }
}

/**
 * Disassemble a single 16-bit machine word for display
 */
export function disassembleWord(word: number, labelsByAddr?: Map<number, string[]>): string {
  const u = word & 0xffff;
  const op = (u >>> 12) & 0xf;
  const imm12 = u & 0xfff;
  const labelName = labelsByAddr?.get(imm12)?.[0];
  const addrStr = labelName ? `${labelName} (0x${imm12.toString(16).toUpperCase().padStart(3, '0')})` : `0x${imm12.toString(16).toUpperCase().padStart(3, '0')}`;

  switch (op) {
    case Opcode.HALT:
      return u === 0 ? 'HALT' : `HALT (0x${u.toString(16).toUpperCase().padStart(4, '0')})`;
    case Opcode.PUSHI:
      return `PUSHI ${toSigned12(imm12)}`;
    case Opcode.PUSH:
      return `PUSH ${addrStr}`;
    case Opcode.POP:
      return `POP ${addrStr}`;
    case Opcode.JMP:
      return `JMP ${addrStr}`;
    case Opcode.JZ:
      return `JZ ${addrStr}`;
    case Opcode.JNZ:
      return `JNZ ${addrStr}`;
    case Opcode.IN:
      return 'IN';
    case Opcode.OUT:
      return 'OUT';
    case Opcode.OP: {
      const f = u & 0x1f;
      return ALU_NAMES[f] ?? `OP 0x${f.toString(16).toUpperCase()}`;
    }
    default:
      return `DATA 0x${u.toString(16).toUpperCase().padStart(4, '0')}`;
  }
}

export class TinyCpuSimulator {
  public mem: Uint16Array = new Uint16Array(RAM_WORDS);
  private initialMem: Uint16Array = new Uint16Array(RAM_WORDS);

  public cs: CpuStateCode = CpuState.IDLE;
  public pcout: number = 0;
  public irout: number = 0;
  public currentInstrAddr: number = 0;
  private fetchingAddr: number = 0;
  public stack: Uint16Array = new Uint16Array(STACK_SIZE);
  public stackDepth: number = 0;
  public ramout: number = 0;
  public out: number = 0;
  public inPort: number = 0;
  public inQueue: number[] = [];

  public clockCount: number = 0;
  public instructionCount: number = 0;
  public halted: boolean = false;
  public lastModifiedRamAddr: number | null = null;
  public outHistory: OutputLogEntry[] = [];

  constructor() {
    this.reset();
  }

  public loadProgram(words: ArrayLike<number>): void {
    this.initialMem.fill(0);
    const len = Math.min(words.length, RAM_WORDS);
    for (let i = 0; i < len; i++) {
      this.initialMem[i] = words[i] & 0xffff;
    }
    this.reset(true);
  }

  public reset(reloadMemory: boolean = true): void {
    if (reloadMemory) {
      this.mem.set(this.initialMem);
    }
    this.cs = CpuState.IDLE;
    this.pcout = 0;
    this.irout = 0;
    this.currentInstrAddr = 0;
    this.fetchingAddr = 0;
    this.stack.fill(0);
    this.stackDepth = 0;
    this.ramout = 0;
    this.out = 0;
    this.clockCount = 0;
    this.instructionCount = 0;
    this.halted = false;
    this.lastModifiedRamAddr = null;
    this.outHistory = [];
  }

  public setInput(val: number): void {
    this.inPort = val & 0xffff;
  }

  public setInputQueue(values: number[]): void {
    this.inQueue = values.map((v) => v & 0xffff);
    if (this.inQueue.length > 0) {
      this.inPort = this.inQueue[0];
    }
  }

  /**
   * Combinational logic evaluation strictly matching tinycpu.v lines 51-131
   */
  public getCombinational(): {
    signals: ControlSignals;
    abus: number | null;
    dbus: number | null;
    aluout: number;
    qtop: number;
    qnext: number;
  } {
    const qtop = this.stack[0] & 0xffff;
    const qnext = this.stack[1] & 0xffff;
    const aluout = evaluateAlu(qtop, qnext, this.irout & 0x1f);

    const s: ControlSignals = {
      halt: false,
      cont: false,
      pcinc: false,
      push: false,
      pop: false,
      abus2pc: false,
      dbus2ir: false,
      dbus2qtop: false,
      dbus2ram: false,
      dbus2obuf: false,
      pc2abus: false,
      ir2abus: false,
      ir2dbus: false,
      qtop2dbus: false,
      alu2dbus: false,
      ram2dbus: false,
      in2dbus: false,
    };

    const op = (this.irout >>> 12) & 0xf;

    if (this.cs === CpuState.FETCHA) {
      s.pcinc = true;
      s.pc2abus = true;
    } else if (this.cs === CpuState.FETCHB) {
      s.ram2dbus = true;
      s.dbus2ir = true;
    } else if (this.cs === CpuState.EXECA) {
      switch (op) {
        case Opcode.PUSHI:
          s.ir2dbus = true;
          s.dbus2qtop = true;
          s.push = true;
          break;
        case Opcode.PUSH:
          s.ir2abus = true;
          s.cont = true;
          break;
        case Opcode.POP:
          s.ir2abus = true;
          s.qtop2dbus = true;
          s.dbus2ram = true;
          s.pop = true;
          break;
        case Opcode.JMP:
          s.ir2abus = true;
          s.abus2pc = true;
          break;
        case Opcode.JZ:
          if (qtop === 0) {
            s.ir2abus = true;
            s.abus2pc = true;
          }
          s.pop = true;
          break;
        case Opcode.JNZ:
          if (qtop !== 0) {
            s.ir2abus = true;
            s.abus2pc = true;
          }
          s.pop = true;
          break;
        case Opcode.IN:
          s.in2dbus = true;
          s.dbus2qtop = true;
          s.push = true;
          break;
        case Opcode.OUT:
          s.qtop2dbus = true;
          s.dbus2obuf = true;
          s.pop = true;
          break;
        case Opcode.OP:
          s.alu2dbus = true;
          s.dbus2qtop = true;
          if (((this.irout >>> 4) & 1) === 0) {
            s.pop = true;
          }
          break;
        default:
          s.halt = true;
          break;
      }
    } else if (this.cs === CpuState.EXECB) {
      if (op === Opcode.PUSH) {
        s.ram2dbus = true;
        s.dbus2qtop = true;
        s.push = true;
      }
    }

    let abus: number | null = null;
    if (s.pc2abus) {
      abus = this.pcout & 0xfff;
    } else if (s.ir2abus) {
      abus = this.irout & 0xfff;
    }

    let dbus: number | null = null;
    if (s.ir2dbus) {
      dbus = signExtend12To16(this.irout & 0xfff);
    } else if (s.qtop2dbus) {
      dbus = qtop;
    } else if (s.alu2dbus) {
      dbus = aluout;
    } else if (s.ram2dbus) {
      dbus = this.ramout & 0xffff;
    } else if (s.in2dbus) {
      dbus = this.inPort & 0xffff;
    }

    return { signals: s, abus, dbus, aluout, qtop, qnext };
  }

  /**
   * Advance exactly 1 rising clock edge (posedge clk).
   * @param runSignal Value of `run` input pin (1 to transition out of IDLE).
   */
  public stepClock(runSignal: boolean = true): CpuSnapshot {
    if (this.cs === CpuState.IDLE && this.halted && !runSignal) {
      return this.getSnapshot();
    }
    if (this.cs === CpuState.IDLE && runSignal) {
      this.halted = false;
    }

    const { signals: s, abus, dbus } = this.getCombinational();
    const addrVal = (abus ?? 0) & 0xfff;
    const dataVal = (dbus ?? 0) & 0xffff;

    this.lastModifiedRamAddr = null;

    // Track instruction fetch address for UI source highlighting
    if (this.cs === CpuState.FETCHA) {
      this.fetchingAddr = this.pcout & 0xfff;
    } else if (this.cs === CpuState.FETCHB) {
      this.currentInstrAddr = this.fetchingAddr;
    }

    // 1. counter #(12) pc0
    let nextPc = this.pcout;
    if (s.abus2pc) {
      nextPc = addrVal & 0xfff;
    } else if (s.pcinc) {
      nextPc = (this.pcout + 1) & 0xfff;
    }

    // 2. counter #(16) ir0
    let nextIr = this.irout;
    if (s.dbus2ir) {
      nextIr = dataVal & 0xffff;
    }

    // 3. ram #(16,12,4096) ram0 (read-first synchronous block RAM)
    let nextRamout = this.ramout;
    if (abus !== null) {
      nextRamout = this.mem[addrVal] & 0xffff;
      if (s.dbus2ram) {
        this.mem[addrVal] = dataVal;
        this.lastModifiedRamAddr = addrVal;
      }
    }

    // 4. stack stack0 (exact parallel non-blocking assignments from stack.v)
    const nextStack = new Uint16Array(STACK_SIZE);
    nextStack.set(this.stack);

    if (s.dbus2qtop) {
      nextStack[0] = dataVal;
    } else if (s.pop) {
      nextStack[0] = this.stack[1];
    }

    for (let i = 1; i < STACK_SIZE - 1; i++) {
      if (s.push) {
        nextStack[i] = this.stack[i - 1];
      } else if (s.pop) {
        nextStack[i] = this.stack[i + 1];
      }
    }

    if (s.push) {
      nextStack[STACK_SIZE - 1] = this.stack[STACK_SIZE - 2];
    }

    // Logical stack depth tracking
    if (s.push && !s.pop) {
      this.stackDepth = Math.min(STACK_SIZE, this.stackDepth + 1);
    } else if (s.pop && !s.push && !s.dbus2qtop) {
      this.stackDepth = Math.max(0, this.stackDepth - 1);
    } else if (s.pop && s.dbus2qtop) {
      // Binary ALU op consumes 2 and writes 1 -> depth decreases by 1
      this.stackDepth = Math.max(1, this.stackDepth - 1);
    }

    // Consume from input queue if IN was latched
    if (s.in2dbus && this.inQueue.length > 0) {
      this.inQueue.shift();
      if (this.inQueue.length > 0) {
        this.inPort = this.inQueue[0];
      }
    }

    // 5. counter #(16) obuf0
    let nextOut = this.out;
    const willLogOut = s.dbus2obuf;
    if (s.dbus2obuf) {
      nextOut = dataVal;
    }

    // 6. state state0
    let nextCs: CpuStateCode = this.cs;
    switch (this.cs) {
      case CpuState.IDLE:
        if (runSignal) nextCs = CpuState.FETCHA;
        break;
      case CpuState.FETCHA:
        nextCs = CpuState.FETCHB;
        break;
      case CpuState.FETCHB:
        nextCs = CpuState.EXECA;
        break;
      case CpuState.EXECA:
        if (s.halt) {
          nextCs = CpuState.IDLE;
          this.halted = true;
          this.instructionCount++;
        } else if (s.cont) {
          nextCs = CpuState.EXECB;
        } else {
          nextCs = CpuState.FETCHA;
          this.instructionCount++;
        }
        break;
      case CpuState.EXECB:
        nextCs = CpuState.FETCHA;
        this.instructionCount++;
        break;
    }

    // Commit synchronous register updates
    this.clockCount++;
    this.pcout = nextPc;
    this.irout = nextIr;
    this.ramout = nextRamout;
    this.stack = nextStack;
    this.out = nextOut;
    this.cs = nextCs;

    if (willLogOut) {
      this.outHistory.push({
        clock: this.clockCount,
        instructionCount: this.instructionCount,
        pc: this.currentInstrAddr,
        value: nextOut,
      });
    }

    return this.getSnapshot();
  }

  /**
   * Advance 1 full instruction (until right before the next FETCHA, or IDLE on HALT).
   * Specifically:
   * - If IDLE, transitions IDLE -> FETCHA -> FETCHB -> EXECA (-> EXECB) -> FETCHA (or IDLE).
   * - If mid-instruction, finishes the current instruction so cs lands on FETCHA (or IDLE).
   */
  public stepInstruction(): CpuSnapshot {
    if (this.halted && this.cs === CpuState.IDLE) {
      return this.getSnapshot();
    }

    // If starting from IDLE, step once with run=1 to enter FETCHA
    if (this.cs === CpuState.IDLE) {
      this.stepClock(true);
    }

    // Step through FETCHA -> FETCHB -> EXECA (-> EXECB) until cs returns to FETCHA or IDLE
    let guard = 0;
    while (guard < 8) {
      guard++;
      this.stepClock(false);
      if (this.cs === CpuState.FETCHA || this.cs === CpuState.IDLE) {
        break;
      }
    }

    return this.getSnapshot();
  }

  public getSnapshot(): CpuSnapshot {
    const comb = this.getCombinational();
    return {
      cs: this.cs,
      pcout: this.pcout,
      irout: this.irout,
      currentInstrAddr: this.currentInstrAddr,
      stack: Array.from(this.stack),
      stackDepth: this.stackDepth,
      qtop: comb.qtop,
      qnext: comb.qnext,
      ramout: this.ramout,
      aluout: comb.aluout,
      out: this.out,
      inPort: this.inPort,
      abus: comb.abus,
      dbus: comb.dbus,
      signals: comb.signals,
      clockCount: this.clockCount,
      instructionCount: this.instructionCount,
      halted: this.halted,
      lastModifiedRamAddr: this.lastModifiedRamAddr,
      outHistory: [...this.outHistory],
    };
  }
}
