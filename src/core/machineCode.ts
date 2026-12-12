// Direct Machine Code parser & formatter for TinyCPU
// Supports:
// 1. Address:Word hex pairs (Slide 25 & tinyasm format): "000:2007", "000:2007  001:1001", or "000:2007  PUSH N"
// 2. Verilog ram.v initialization (Slide 25-32 & mac2mem): "mem[12'h000] = 16'h2007; // PUSH N" or "mem[0] = 13;"
// 3. Plain sequential hex or 16-bit binary words: "2007", "0x2007", "16'h2007", "0010_0000_0000_0111"
// 4. Full tinyasm output pasted directly (automatically skips "*** LABEL LIST ***" section)

import { RAM_WORDS, disassembleWord } from './tinycpu';

export interface MachineCodeDiagnostic {
  line: number;
  severity: 'error' | 'warning';
  message: string;
}

export interface MachineCodeEntry {
  address: number;
  word: number;
  lineNumber: number;
  comment?: string;
}

export interface MachineCodeParseResult {
  success: boolean;
  words: number[];
  entries: MachineCodeEntry[];
  addrToLine: Record<number, number>;
  verilogMem: string;
  diagnostics: MachineCodeDiagnostic[];
}

function parseVerilogNumber(raw: string): number | null {
  const s = raw.trim().replace(/_/g, '');
  // e.g. 16'h2007, 12'h019, 16'b0010..., 16'd10
  const vMatch = s.match(/^(?:\d+)?'([hHbBdDoO])([0-9a-fA-F]+)$/);
  if (vMatch) {
    const baseChar = vMatch[1].toLowerCase();
    const digits = vMatch[2];
    const radix = baseChar === 'h' ? 16 : baseChar === 'b' ? 2 : baseChar === 'o' ? 8 : 10;
    const n = parseInt(digits, radix);
    return Number.isNaN(n) ? null : n;
  }
  if (/^0x[0-9a-fA-F]+$/i.test(s)) {
    return parseInt(s, 16);
  }
  if (/^[01]{16}$/.test(s)) {
    return parseInt(s, 2);
  }
  if (/^[0-9a-fA-F]{1,4}$/.test(s)) {
    return parseInt(s, 16);
  }
  if (/^-?\d+$/.test(s)) {
    return parseInt(s, 10);
  }
  return null;
}

function parseDecimalOrVerilogInt(raw: string): number | null {
  const s = raw.trim().replace(/_/g, '');
  const vMatch = s.match(/^(?:\d+)?'([hHbBdDoO])([0-9a-fA-F]+)$/);
  if (vMatch) {
    return parseVerilogNumber(s);
  }
  if (/^0x[0-9a-fA-F]+$/i.test(s)) {
    return parseInt(s, 16);
  }
  if (/^-?\d+$/.test(s)) {
    return parseInt(s, 10);
  }
  return null;
}

export function parseMachineCode(source: string): MachineCodeParseResult {
  const rawLines = source.replace(/\r\n/g, '\n').split('\n');
  const diagnostics: MachineCodeDiagnostic[] = [];
  const memMap = new Map<number, MachineCodeEntry>();
  const addrToLine: Record<number, number> = {};

  let inLabelList = false;
  let nextSeqAddr = 0;

  for (let idx = 0; idx < rawLines.length; idx++) {
    const lineNumber = idx + 1;
    const rawLine = rawLines[idx];

    if (/^\s*\*\*\*\s*LABEL LIST\s*\*\*\*/i.test(rawLine)) {
      inLabelList = true;
      continue;
    }
    if (/^\s*\*\*\*\s*MACHINE PROGRAM\s*\*\*\*/i.test(rawLine)) {
      inLabelList = false;
      continue;
    }
    if (inLabelList) {
      continue;
    }

    // Extract optional comment
    let comment: string | undefined;
    const commentMatch = rawLine.match(/(\/\/|#)(.*)$/);
    if (commentMatch) {
      comment = commentMatch[2].trim();
    }
    const clean = rawLine.replace(/(\/\/|#).*$/, '').trim();
    if (!clean) {
      continue;
    }

    // Skip standalone label lines like "_001T:" or "L1T:" in tinyasm listing
    if (/^[A-Za-z_]\w*\s*:$/.test(clean)) {
      continue;
    }

    // Case 1: Verilog mem[...] = ...;
    const memAssign = clean.match(/^mem\[\s*([^\]]+)\s*\]\s*=\s*([^;]+);?$/i);
    if (memAssign) {
      const addrVal = parseDecimalOrVerilogInt(memAssign[1]);
      const wordVal = parseDecimalOrVerilogInt(memAssign[2]);
      if (addrVal === null || addrVal < 0 || addrVal >= RAM_WORDS) {
        diagnostics.push({
          line: lineNumber,
          severity: 'error',
          message: `不正なメモリアドレス指定です: "${memAssign[1]}" (0〜4095)`,
        });
        continue;
      }
      if (wordVal === null) {
        diagnostics.push({
          line: lineNumber,
          severity: 'error',
          message: `不正なデータ値です: "${memAssign[2]}"`,
        });
        continue;
      }
      const uWord = wordVal & 0xffff;
      memMap.set(addrVal, { address: addrVal, word: uWord, lineNumber, comment });
      addrToLine[addrVal] = lineNumber;
      nextSeqAddr = addrVal + 1;
      continue;
    }

    // Case 2: tinyasm listing line "000:2007   PUSH N" (1 addr:word at start followed by mnemonic comment)
    const listingLine = clean.match(/^([0-9a-fA-F]{1,3})\s*:\s*([0-9a-fA-F]{4}|[01_]{16,19})(?:\s+(.*))?$/);
    if (listingLine) {
      const trailing = (listingLine[3] ?? '').trim();
      // Check if trailing is actually MORE addr:word pairs on the same line (like Slide 25: "000:2007  001:1001 ...")
      const allPairs = Array.from(
        clean.matchAll(/\b([0-9a-fA-F]{1,3})\s*:\s*([0-9a-fA-F]{4}|[01_]{16,19})\b/g)
      );
      const strippedPairs = clean
        .replace(/\b([0-9a-fA-F]{1,3})\s*:\s*([0-9a-fA-F]{4}|[01_]{16,19})\b/g, '')
        .trim();

      if (allPairs.length > 1 && strippedPairs === '') {
        for (const pm of allPairs) {
          const addr = parseInt(pm[1], 16);
          const wRaw = pm[2].replace(/_/g, '');
          const word = wRaw.length === 16 && /^[01]+$/.test(wRaw) ? parseInt(wRaw, 2) : parseInt(wRaw, 16);
          memMap.set(addr, { address: addr, word: word & 0xffff, lineNumber });
          addrToLine[addr] = lineNumber;
          nextSeqAddr = addr + 1;
        }
        continue;
      }

      const addr = parseInt(listingLine[1], 16);
      const wRaw = listingLine[2].replace(/_/g, '');
      const word =
        wRaw.length === 16 && /^[01]+$/.test(wRaw) ? parseInt(wRaw, 2) : parseInt(wRaw, 16);
      memMap.set(addr, {
        address: addr,
        word: word & 0xffff,
        lineNumber,
        comment: comment ?? (trailing || undefined),
      });
      addrToLine[addr] = lineNumber;
      nextSeqAddr = addr + 1;
      continue;
    }

    // Case 3: Plain whitespace/comma-separated hex or binary tokens
    const tokens = clean.split(/[\s,]+/).filter(Boolean);
    let lineOk = true;
    for (const tok of tokens) {
      const val = parseVerilogNumber(tok);
      if (val === null) {
        diagnostics.push({
          line: lineNumber,
          severity: 'error',
          message: `機械語として解釈できないトークンです: "${tok}"（例: 000:2007, 2007, mem[12'h000]=16'h2007;）`,
        });
        lineOk = false;
        break;
      }
      if (nextSeqAddr >= RAM_WORDS) {
        diagnostics.push({
          line: lineNumber,
          severity: 'error',
          message: 'メモリアドレスが4096ワードを超えました。',
        });
        lineOk = false;
        break;
      }
      const addr = nextSeqAddr++;
      memMap.set(addr, {
        address: addr,
        word: val & 0xffff,
        lineNumber,
        comment: tokens.length === 1 ? comment : undefined,
      });
      addrToLine[addr] = lineNumber;
    }
    if (!lineOk) continue;
  }

  if (memMap.size === 0 && diagnostics.length === 0) {
    diagnostics.push({
      line: 1,
      severity: 'error',
      message: '機械語コードが空です。',
    });
  }

  const entries = Array.from(memMap.values()).sort((a, b) => a.address - b.address);
  const maxAddr = entries.length > 0 ? entries[entries.length - 1].address : -1;
  const words = new Array<number>(maxAddr + 1).fill(0);
  for (const e of entries) {
    words[e.address] = e.word;
  }

  const verilogLines = entries.map((e) => {
    const aHex = e.address.toString(16).toUpperCase().padStart(3, '0');
    const wHex = e.word.toString(16).toUpperCase().padStart(4, '0');
    const cmt = e.comment ?? disassembleWord(e.word);
    return `mem[12'h${aHex}] = 16'h${wHex};\t//\t${cmt}`;
  });

  const hasError = diagnostics.some((d) => d.severity === 'error');
  return {
    success: !hasError,
    words,
    entries,
    addrToLine,
    verilogMem: verilogLines.join('\n') + (verilogLines.length ? '\n' : ''),
    diagnostics,
  };
}

/**
 * Generate a complete standalone iverilog simulation file (tinycpu_sim.v)
 * matching verilog2..4.pptx so students can run `iverilog tinycpu_sim.v && vvp a.out` directly!
 */
export function generateStandaloneIverilog(verilogMem: string): string {
  const indentedMem = verilogMem
    .trimEnd()
    .split('\n')
    .filter(Boolean)
    .map((l) => `    ${l}`)
    .join('\n');

  return `\`timescale 1ns/1ns

\`define IDLE  2'b00
\`define FETCH 2'b01
\`define EXEC  2'b10

\`define NEG  5'b10000
\`define BNOT 5'b10001
\`define NOT  5'b10010
\`define ADD  5'b00000
\`define SUB  5'b00001
\`define MUL  5'b00010
\`define SHL  5'b00011
\`define SHR  5'b00100
\`define BAND 5'b00101
\`define BOR  5'b00110
\`define BXOR 5'b00111
\`define AND  5'b01000
\`define OR   5'b01001
\`define EQ   5'b01010
\`define NE   5'b01011
\`define GE   5'b01100
\`define LE   5'b01101
\`define GT   5'b01110
\`define LT   5'b01111

\`define HALT  4'b0000
\`define PUSHI 4'b0001
\`define PUSH  4'b0010
\`define POP   4'b0011
\`define JMP   4'b0100
\`define JZ    4'b0101
\`define JNZ   4'b0110
\`define OUT   4'b1110
\`define OP    4'b1111

module alu(a, b, f, s);
   input signed [15:0] a, b;
   input [4:0] f;
   output signed [15:0] s;
   reg signed [15:0] s;
   always @(a, b, f)
     case(f)
       \`NEG : s = -a;
       \`BNOT: s = ~a;
       \`NOT : s = !a;
       \`ADD : s = b + a;
       \`SUB : s = b - a;
       \`MUL : s = b * a;
       \`SHL : s = b << a;
       \`SHR : s = b >> a;
       \`BAND: s = b & a;
       \`BOR : s = b | a;
       \`BXOR: s = b ^ a;
       \`AND : s = b && a;
       \`OR  : s = b || a;
       \`EQ  : s = b == a;
       \`NE  : s = b != a;
       \`GE  : s = b >= a;
       \`LE  : s = b <= a;
       \`GT  : s = b > a;
       \`LT  : s = b < a;
       default: s = 16'hxxxx;
     endcase
endmodule

module counter(clk, rst_n, load, inc, d, q);
   parameter N = 16;
   input clk, rst_n, load, inc;
   input [N-1:0] d;
   output [N-1:0] q;
   reg [N-1:0] q;
   always @(posedge clk, negedge rst_n)
     if(!rst_n) q <= 0;
     else if(load) q <= d;
     else if(inc) q <= q + 1;
endmodule

module state(clk, rst_n, run, halt, q);
   input clk, rst_n, run, halt;
   output [1:0] q;
   reg [1:0] q;
   always @(posedge clk, negedge rst_n)
     if(!rst_n) q <= \`IDLE;
     else
       case(q)
         \`IDLE : if(run) q <= \`FETCH;
         \`FETCH: q <= \`EXEC;
         \`EXEC : if(halt) q <= \`IDLE;
                 else q <= \`FETCH;
         default: q <= 2'bxx;
       endcase
endmodule

module stack(clk, rst_n, load, push, pop, d, qtop, qnext);
   input clk, rst_n, load, push, pop;
   input [15:0] d;
   output [15:0] qtop, qnext;
   reg [15:0] q [0:3];
   assign qtop = q[0];
   assign qnext = q[1];
   always @(posedge clk or negedge rst_n)
     begin
       if(!rst_n) q[0]<=0; else if(load) q[0]<=d; else if(pop) q[0]<=q[1];
       if(!rst_n) q[1]<=0; else if(push) q[1]<=q[0]; else if(pop) q[1]<=q[2];
       if(!rst_n) q[2]<=0; else if(push) q[2]<=q[1]; else if(pop) q[2]<=q[3];
       if(!rst_n) q[3]<=0; else if(push) q[3]<=q[2];
     end
endmodule

module ram(clk, load, addr, d, q);
   input clk, load;
   input [11:0] addr;
   input [15:0] d;
   output [15:0] q;
   reg [15:0] mem [0:4095];
   always @(posedge clk)
     if(load) mem[addr] <= d;
   assign q = mem[addr];
   initial begin
${indentedMem}
   end
endmodule

module tinycpu(clk, rst_n, run, out);
   input clk, rst_n, run;
   output [15:0] out;
   wire [1:0] cs;
   wire [11:0] pcout;
   wire [15:0] dbus, irout, ramout, qtop, qnext, aluout;
   reg [11:0] abus;
   reg pcinc, abus2pc, dbus2ir, halt, dbus2stack, push, pop, dbus2ram;
   reg dbus2out, pc2abus, ir2abus, ram2dbus, ir2dbus, stack2dbus, alu2dbus;

   counter #(12) pc0 (.clk(clk), .rst_n(rst_n), .load(abus2pc), .inc(pcinc), .d(abus), .q(pcout));
   counter #(16) ir0 (.clk(clk), .rst_n(rst_n), .load(dbus2ir), .inc(1'b0), .d(dbus), .q(irout));
   state state0 (.clk(clk), .rst_n(rst_n), .run(run), .halt(halt), .q(cs));
   stack stack0 (.clk(clk), .rst_n(rst_n), .load(dbus2stack), .push(push), .pop(pop), .d(dbus), .qtop(qtop), .qnext(qnext));
   alu alu0 (.a(qtop), .b(qnext), .f(irout[4:0]), .s(aluout));
   ram ram0 (.clk(clk), .load(dbus2ram), .addr(abus), .d(dbus), .q(ramout));
   counter #(16) outbuf0 (.clk(clk), .rst_n(rst_n), .load(dbus2out), .inc(1'b0), .d(dbus), .q(out));

   always @(pc2abus, ir2abus, pcout, irout)
     if(pc2abus) abus = pcout;
     else if(ir2abus) abus = irout[11:0];
     else abus = 12'hxxx;

   assign dbus = ram2dbus ? ramout : 16'hzzzz;
   assign dbus = ir2dbus ? {{4{irout[11]}}, irout[11:0]} : 16'hzzzz;
   assign dbus = stack2dbus ? qtop : 16'hzzzz;
   assign dbus = alu2dbus ? aluout : 16'hzzzz;

   always @(cs, irout, qtop)
     begin
       pcinc=0; abus2pc=0; dbus2ir=0; halt=0; dbus2stack=0; push=0; pop=0;
       dbus2ram=0; dbus2out=0; pc2abus=0; ir2abus=0; ram2dbus=0;
       ir2dbus=0; stack2dbus=0; alu2dbus=0;
       if(cs == \`FETCH)
         begin
           pc2abus=1; ram2dbus=1; dbus2ir=1; pcinc=1;
         end
       else if(cs == \`EXEC)
         case(irout[15:12])
           \`HALT : halt=1;
           \`PUSHI: begin ir2dbus=1; dbus2stack=1; push=1; end
           \`PUSH : begin ir2abus=1; ram2dbus=1; dbus2stack=1; push=1; end
           \`POP  : begin ir2abus=1; stack2dbus=1; dbus2ram=1; pop=1; end
           \`JMP  : begin ir2abus=1; abus2pc=1; end
           \`JZ   : begin
                     pop=1;
                     if(qtop==0) begin ir2abus=1; abus2pc=1; end
                   end
           \`JNZ  : begin
                     pop=1;
                     if(qtop!=0) begin ir2abus=1; abus2pc=1; end
                   end
           \`OUT  : begin stack2dbus=1; dbus2out=1; pop=1; end
           \`OP   : begin
                     alu2dbus=1; dbus2stack=1;
                     if(irout[4]==0) pop=1;
                   end
         endcase
     end
endmodule

module tinycpu_tb;
   reg clk, rst_n, run;
   wire [15:0] out;
   tinycpu tinycpu0(.clk(clk), .rst_n(rst_n), .run(run), .out(out));
   initial clk = 0;
   always #50 clk = ~clk;
   always @(posedge clk) begin
     if(tinycpu0.dbus2out)
       $display("OUT = %0d (0x%04h) at t=%0t", $signed(tinycpu0.dbus), tinycpu0.dbus, $time);
     if(tinycpu0.cs == \`EXEC && tinycpu0.halt) begin
       #100;
       $finish;
     end
   end
   initial begin
     $dumpvars;
     rst_n = 0; run = 0; #100
     rst_n = 1; run = 1; #100
     run = 0; #100000
     $finish;
   end
endmodule
`;
}
