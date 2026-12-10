import { describe, it, expect } from 'vitest';
import { compileTinyC } from './tinyc';
import { assembleTinyAsm } from './tinyasm';
import { TinyCpuSimulator, CpuState } from './tinycpu';
import { SAMPLE_PROGRAMS } from './samples';

function runSample(id: string): number[] {
  const sample = SAMPLE_PROGRAMS.find((s) => s.id === id);
  if (!sample) throw new Error(`Sample ${id} not found`);

  const asmSrc = sample.language === 'tinyc' ? compileTinyC(sample.code).asm : sample.code;
  const assembled = assembleTinyAsm(asmSrc);
  expect(assembled.success).toBe(true);

  const cpu = new TinyCpuSimulator();
  cpu.loadProgram(assembled.words);
  if (sample.inputQueue) {
    cpu.setInputQueue(sample.inputQueue);
  } else {
    cpu.setInput(sample.defaultInput);
  }

  let steps = 0;
  while (!cpu.halted && steps < 2000) {
    cpu.stepInstruction();
    steps++;
  }
  expect(cpu.halted).toBe(true);
  return cpu.outHistory.map((e) => e.value);
}

describe('TINYC -> TINYASM -> TINYCPU Toolchain', () => {
  it('compiles and assembles Wiki Collatz program byte-for-byte identically to Wiki listing', () => {
    const sample = SAMPLE_PROGRAMS.find((s) => s.id === 'collatz')!;
    const compiled = compileTinyC(sample.code);
    expect(compiled.success).toBe(true);

    const assembled = assembleTinyAsm(compiled.asm);
    expect(assembled.success).toBe(true);

    const expectedWords = [
      0xd000, 0x301b, 0x201b, 0x1001, 0xf00e, 0x5018, 0x201b, 0xe000,
      0x201b, 0x1001, 0xf005, 0x5013, 0x201b, 0x1003, 0xf002, 0x1001,
      0xf000, 0x301b, 0x4017, 0x201b, 0x1001, 0xf004, 0x301b, 0x4002,
      0x201b, 0xe000, 0x0000, 0x0000,
    ];
    expect(assembled.words).toEqual(expectedWords);
    expect(runSample('collatz')).toEqual([6, 3, 10, 5, 16, 8, 4, 2, 1]);
  });

  it('executes all preset sample programs accurately', () => {
    expect(runSample('sum1ton')).toEqual([55]);
    expect(runSample('fibonacci')).toEqual([1, 1, 2, 3, 5, 8, 13, 21]);
    expect(runSample('gcd')).toEqual([6]);
    expect(runSample('factorial')).toEqual([120]);
    expect(runSample('asm-countdown')).toEqual([5, 4, 3, 2, 1, 0]);
  });

  it('supports tinyc2.y compound assignments (+=, -=, *=) and ternary operator (?:)', () => {
    const src = `
      x = 5;
      x += 3;
      x *= 2;
      y = (x > 10) ? 100 : 200;
      out(x);
      out(y);
      halt;
      int x, y;
    `;
    const cRes = compileTinyC(src);
    expect(cRes.success).toBe(true);
    const aRes = assembleTinyAsm(cRes.asm);
    expect(aRes.success).toBe(true);

    const cpu = new TinyCpuSimulator();
    cpu.loadProgram(aRes.words);
    while (!cpu.halted) cpu.stepInstruction();
    expect(cpu.outHistory.map((e) => e.value)).toEqual([16, 100]);
  });

  it('matches exact 3-cycle vs 4-cycle (PUSH) clock counts and signed ALU comparisons', () => {
    const asm = `
      PUSHI -5
      POP x
      PUSH x
      PUSHI 3
      LT
      OUT
      HALT
      x: 0
    `;
    const assembled = assembleTinyAsm(asm);
    expect(assembled.success).toBe(true);

    const cpu = new TinyCpuSimulator();
    cpu.loadProgram(assembled.words);

    cpu.stepClock(true);
    expect(cpu.cs).toBe(CpuState.FETCHA);

    while (!cpu.halted) {
      cpu.stepClock(false);
    }

    expect(cpu.clockCount).toBe(23);
    expect(cpu.out).toBe(1);
  });

  it('emits helpful diagnostics for int-before-halt pitfall and undefined labels', () => {
    const cRes = compileTinyC('int x;\nx = 1;\nhalt;\n');
    expect(cRes.success).toBe(true);
    expect(cRes.diagnostics.some((d) => d.severity === 'warning')).toBe(true);

    const aRes = assembleTinyAsm('PUSH missing_var\nHALT\n');
    expect(aRes.success).toBe(false);
    expect(aRes.diagnostics[0].severity).toBe('error');
  });
});
