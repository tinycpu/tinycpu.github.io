import { describe, it, expect } from 'vitest';
// @ts-expect-error plain JS module in public/iverilog
import { runIverilogPipeline } from '../../public/iverilog/worker.js';
import { VERILOG_SAMPLES } from './verilogSamples';
import { parseVcd, getValueAtTime, formatVcdValue } from './vcdParser';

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
});
