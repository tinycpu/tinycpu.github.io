import { describe, it, expect } from 'vitest';
import { compileTinyC } from './tinyc';
import { assembleTinyAsm } from './tinyasm';
import { parseMachineCode, generateStandaloneIverilog } from './machineCode';
import { TinyCpuSimulator, CpuState } from './tinycpu';
import { SAMPLE_PROGRAMS } from './samples';

function runSample(id: string): { out: number[]; clocks: number; instructions: number } {
  const sample = SAMPLE_PROGRAMS.find((s) => s.id === id);
  if (!sample) throw new Error(`Sample ${id} not found`);

  let words: number[] = [];
  if (sample.language === 'tinyc') {
    const cRes = compileTinyC(sample.code);
    expect(cRes.success).toBe(true);
    const aRes = assembleTinyAsm(cRes.asm);
    expect(aRes.success).toBe(true);
    words = aRes.words;
  } else if (sample.language === 'tinyasm') {
    const aRes = assembleTinyAsm(sample.code);
    expect(aRes.success).toBe(true);
    words = aRes.words;
  } else {
    const mRes = parseMachineCode(sample.code);
    expect(mRes.success).toBe(true);
    words = mRes.words;
  }

  const cpu = new TinyCpuSimulator();
  cpu.loadProgram(words);

  let steps = 0;
  while (!cpu.halted && steps < 2000) {
    cpu.stepInstruction();
    steps++;
  }
  expect(cpu.halted).toBe(true);
  expect(cpu.cs).toBe(CpuState.IDLE);
  return {
    out: cpu.outHistory.map((e) => e.value),
    clocks: cpu.clockCount,
    instructions: cpu.instructionCount,
  };
}

describe('Slide/iverilog TinyCPU Toolchain & Simulator', () => {
  it('compiles and executes Slide 31 Collatz (int n=11) identically to iverilog', () => {
    const sample = SAMPLE_PROGRAMS.find((s) => s.id === 'collatz')!;
    const cRes = compileTinyC(sample.code);
    expect(cRes.success).toBe(true);
    const aRes = assembleTinyAsm(cRes.asm);
    expect(aRes.success).toBe(true);

    // Slide 31 exact 26 machine words (0x000..0x019)
    expect(aRes.words).toEqual([
      0x2019, 0x1001, 0xf00e, 0x5016, 0x2019, 0xe000, 0x2019, 0x1001,
      0xf005, 0x5011, 0x2019, 0x1003, 0xf002, 0x1001, 0xf000, 0x3019,
      0x4015, 0x2019, 0x1001, 0xf004, 0x3019, 0x4000, 0x2019, 0xe000,
      0x0000, 0x000b,
    ]);

    const res = runSample('collatz');
    expect(res.out).toEqual([11, 34, 17, 52, 26, 13, 40, 20, 10, 5, 16, 8, 4, 2, 1]);
    // Every instruction takes 2 clocks (FETCH + EXEC), plus 1 initial clock (IDLE -> FETCH)
    expect(res.clocks).toBe(1 + res.instructions * 2);
  });

  it('executes all lecture slide sample programs across TINYC, TINYASM, and Machine Code', () => {
    // Slide 32: GCD of 60 and 39 -> outputs intermediate a values ending in 3
    const gcd = runSample('gcd');
    expect(gcd.out[gcd.out.length - 1]).toBe(3);

    // Slide 30: odd numbers from 10 down to 1
    expect(runSample('odd-filter').out).toEqual([9, 7, 5, 3, 1]);

    // Slide 29: do-while n=5..0
    expect(runSample('do-while').out).toEqual([5, 4, 3, 2, 1, 0]);

    // Slide 26: TINYASM countdown N=3
    expect(runSample('asm-countdown').out).toEqual([3, 2, 1]);

    // Slide 25: TINYASM N+1 (N=3 -> 4)
    const incAsm = runSample('asm-inc');
    expect(incAsm.out).toEqual([4]);
    // 7 instructions -> 1 (IDLE->FETCH) + 7 * 2 = 15 clocks
    expect(incAsm.instructions).toBe(7);
    expect(incAsm.clocks).toBe(15);

    // Slide 25: Direct machine code N+1
    expect(runSample('machine-direct').out).toEqual([4]);
  });

  it('parses all Machine Code formats (multi-column addr:word, plain hex, binary, and Verilog mem[])', () => {
    // Slide 25 multi-column format
    const multiCol = parseMachineCode(
      '000:2007  001:1001  002:F000  003:3007  004:2007  005:E000  006:0000  007:0003'
    );
    expect(multiCol.success).toBe(true);
    expect(multiCol.words).toEqual([0x2007, 0x1001, 0xf000, 0x3007, 0x2007, 0xe000, 0x0000, 0x0003]);

    // Plain hex & binary mix
    const plain = parseMachineCode('1005\n0001_0000_0000_0011\nF000\nE000\n0000');
    expect(plain.success).toBe(true);
    expect(plain.words).toEqual([0x1005, 0x1003, 0xf000, 0xe000, 0x0000]);

    // Verilog mem[12'h...] = 16'h...; format
    const verilogFmt = parseMachineCode(multiCol.verilogMem);
    expect(verilogFmt.success).toBe(true);
    expect(verilogFmt.words).toEqual(multiCol.words);

    const simFile = generateStandaloneIverilog(multiCol.verilogMem);
    expect(simFile).toContain('module tinycpu(clk, rst_n, run, out);');
    expect(simFile).toContain("mem[12'h000] = 16'h2007;");
  });

  it('rejects IN instruction with helpful guidance for iverilog architecture', () => {
    const cRes = compileTinyC('n = in;\nhalt;\nint n;\n');
    expect(cRes.success).toBe(false);

    const aRes = assembleTinyAsm('IN\nHALT\n');
    expect(aRes.success).toBe(false);
  });
});
