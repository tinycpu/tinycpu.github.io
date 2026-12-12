import { describe, it, expect } from 'vitest';
import { runIverilogPipeline } from '../../public/iverilog/worker.js';
import { VERILOG_SAMPLES, createTinyCpuVerilogFiles } from './verilogSamples';
import { parseVcd, getValueAtTime, formatVcdValue } from './vcdParser';
import { SAMPLE_PROGRAMS } from './samples';
import { compileTinyC } from './tinyc';
import { assembleTinyAsm } from './tinyasm';
import { parseMachineCode } from './machineCode';
import { TinyCpuSimulator } from './tinycpu';

describe('WASM Icarus Verilog (ivlpp + ivl + vvp) & VCD Parser', () => {
  it('compiles, simulates, and parses dump.vcd for all 7 lecture Verilog presets', async () => {
    for (const sample of VERILOG_SAMPLES) {
      const res = await runIverilogPipeline(sample.files, '2005');
      expect(res.success, `Failed on ${sample.id}: ${res.stderr}`).toBe(true);
      expect(res.vcd, `Missing VCD on ${sample.id}`).toBeTruthy();

      const parsed = parseVcd(res.vcd);
      expect(parsed.signals.length).toBeGreaterThan(0);
      expect(parsed.endTime).toBeGreaterThan(0);

      if (sample.id === 'tinycpu-collatz') {
        expect(res.stdout).toContain('OUT = 11');
        expect(res.stdout).toContain('OUT = 34');
        expect(res.stdout).toContain('OUT = 1 (0x0001)');
        expect(res.stdout).toContain('HALT');

        // Verify out[15:0] reaches 1 at endTime
        const outSig = parsed.signals.find((s) => s.fullName === 'tinycpu_tb.out[15:0]');
        expect(outSig).toBeDefined();
        const finalBits = getValueAtTime(parsed.wavesByIdCode[outSig!.idCode], parsed.endTime);
        expect(formatVcdValue(finalBits, 16, 'sdec')).toBe('1');
      }
    }
  }, 30000);

  it('JS TinyCPU simulator and iverilog (tinycpu.v) produce identical OUT sequences for every sample program', async () => {
    for (const sample of SAMPLE_PROGRAMS) {
      let words: number[];
      let verilogMem: string;
      if (sample.language === 'machine') {
        const m = parseMachineCode(sample.code);
        expect(m.success, sample.id).toBe(true);
        words = m.words;
        verilogMem = m.verilogMem;
      } else {
        const asm = sample.language === 'tinyc' ? compileTinyC(sample.code).asm : sample.code;
        const a = assembleTinyAsm(asm);
        expect(a.success, sample.id).toBe(true);
        words = a.words;
        verilogMem = a.verilogMem;
      }

      const cpu = new TinyCpuSimulator();
      cpu.loadProgram(words);
      for (let i = 0; i < 5000 && !cpu.halted; i++) cpu.stepInstruction();
      expect(cpu.halted, sample.id).toBe(true);
      const jsOut = cpu.outHistory.map((e) => e.value & 0xffff);

      const res = await runIverilogPipeline(createTinyCpuVerilogFiles(verilogMem), '2005');
      expect(res.success, `${sample.id}: ${res.stderr}`).toBe(true);
      expect(res.stdout, sample.id).toContain('HALT');
      const vOut = [...res.stdout.matchAll(/OUT = -?\d+ \(0x([0-9a-f]{4})\)/gi)].map((m) =>
        parseInt(m[1], 16)
      );
      expect(vOut, sample.id).toEqual(jsOut);
    }
  }, 60000);
});
