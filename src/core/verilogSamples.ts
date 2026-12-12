// Multi-file Verilog HDL lecture presets from verilog1.pptx - verilog4.pptx

export interface VerilogFile {
  name: string;
  content: string;
}

export interface VerilogSample {
  id: string;
  title: string;
  category: string;
  description: string;
  defaultSignals?: string[]; // Suffix/name hints for auto-selecting GTKWave traces
  files: VerilogFile[];
}

export const DEFAULT_COLLATZ_MEM = `mem[12'h000] = 16'h2019;\t//\tL1T: PUSH n
mem[12'h001] = 16'h1001;\t//\tPUSHI 1
mem[12'h002] = 16'hF00E;\t//\tGT
mem[12'h003] = 16'h5016;\t//\tJZ L1F
mem[12'h004] = 16'h2019;\t//\tPUSH n
mem[12'h005] = 16'hE000;\t//\tOUT
mem[12'h006] = 16'h2019;\t//\tPUSH n
mem[12'h007] = 16'h1001;\t//\tPUSHI 1
mem[12'h008] = 16'hF005;\t//\tBAND
mem[12'h009] = 16'h5011;\t//\tJZ L2F
mem[12'h00A] = 16'h2019;\t//\tPUSH n
mem[12'h00B] = 16'h1003;\t//\tPUSHI 3
mem[12'h00C] = 16'hF002;\t//\tMUL
mem[12'h00D] = 16'h1001;\t//\tPUSHI 1
mem[12'h00E] = 16'hF000;\t//\tADD
mem[12'h00F] = 16'h3019;\t//\tPOP n
mem[12'h010] = 16'h4015;\t//\tJMP L2T
mem[12'h011] = 16'h2019;\t//\tL2F: PUSH n
mem[12'h012] = 16'h1001;\t//\tPUSHI 1
mem[12'h013] = 16'hF004;\t//\tSHR
mem[12'h014] = 16'h3019;\t//\tPOP n
mem[12'h015] = 16'h4000;\t//\tL2T: JMP L1T
mem[12'h016] = 16'h2019;\t//\tL1F: PUSH n
mem[12'h017] = 16'hE000;\t//\tOUT
mem[12'h018] = 16'h0000;\t//\tHALT
mem[12'h019] = 16'h000B;\t//\tn: 11`;

export function createTinyCpuVerilogFiles(verilogMem: string = DEFAULT_COLLATZ_MEM): VerilogFile[] {
  const indented = verilogMem
    .trimEnd()
    .split('\n')
    .filter(Boolean)
    .map((l) => `      ${l}`)
    .join('\n');

  return [
    {
      name: 'tinycpu_tb.v',
      content: `\`timescale 1ns/1ns
\`include "defs.v"

module tinycpu_tb;
   reg clk, rst_n, run;
   wire [15:0] out;

   tinycpu tinycpu0(.clk(clk), .rst_n(rst_n), .run(run), .out(out));

   initial clk = 0;
   always #50 clk = ~clk;

   // OUT出力およびHALT停止のコンソール観測
   always @(posedge clk) begin
      if (tinycpu0.dbus2out)
         $display("t=%0dns : OUT = %0d (0x%04h)", $time, $signed(tinycpu0.dbus), tinycpu0.dbus);
      if (tinycpu0.cs == \`EXEC && tinycpu0.halt) begin
         $display("t=%0dns : HALT (シミュレーション完了)", $time);
         #150;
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
`,
    },
    {
      name: 'tinycpu.v',
      content: `\`include "defs.v"

module tinycpu(clk, rst_n, run, out);
   input clk, rst_n, run;
   output [15:0] out;
   wire [1:0]  cs;
   wire [11:0] pcout;
   wire [15:0] dbus, irout, ramout, qtop, qnext, aluout;
   reg [11:0] abus;
   reg pcinc, abus2pc, dbus2ir, halt, dbus2stack, push, pop, dbus2ram;
   reg dbus2out, pc2abus, ir2abus, ram2dbus, ir2dbus, stack2dbus, alu2dbus;

   counter #(12) pc0 (.clk(clk), .rst_n(rst_n), .load(abus2pc), .inc(pcinc),
                      .d(abus), .q(pcout));
   counter #(16) ir0 (.clk(clk), .rst_n(rst_n), .load(dbus2ir), .inc(1'b0),
                      .d(dbus), .q(irout));
   state state0 (.clk(clk), .rst_n(rst_n), .run(run), .halt(halt), .q(cs));
   stack stack0 (.clk(clk), .rst_n(rst_n), .load(dbus2stack), .push(push),
                 .pop(pop), .d(dbus), .qtop(qtop), .qnext(qnext));
   alu alu0 (.a(qtop), .b(qnext), .f(irout[4:0]), .s(aluout));
   ram ram0 (.clk(clk), .load(dbus2ram), .addr(abus), .d(dbus), .q(ramout));
   counter #(16) outbuf0 (.clk(clk), .rst_n(rst_n), .load(dbus2out), .inc(1'b0),
                          .d(dbus), .q(out));

   always @(pc2abus, ir2abus, pcout, irout)
      if(pc2abus) abus = pcout;
      else if(ir2abus) abus = irout[11:0];
      else abus = 12'hxxx;

   assign dbus = ram2dbus ? ramout : 16'hzzzz;
   assign dbus = ir2dbus ? {{4{irout[11]}},irout[11:0]} : 16'hzzzz;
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
`,
    },
    {
      name: 'ram.v',
      content: `module ram(clk, load, addr, d, q);
   input clk, load;
   input [11:0] addr;
   input [15:0] d;
   output [15:0] q;
   reg [15:0] mem [0:4095];

   always @(posedge clk)
      if(load) mem[addr] <= d;

   assign q = mem[addr];

   initial begin
${indented}
   end
endmodule
`,
    },
    {
      name: 'defs.v',
      content: `\`define IDLE  2'b00
\`define FETCH 2'b01
\`define EXEC  2'b10

\`define NEG   5'b10000
\`define BNOT  5'b10001
\`define NOT   5'b10010
\`define ADD   5'b00000
\`define SUB   5'b00001
\`define MUL   5'b00010
\`define SHL   5'b00011
\`define SHR   5'b00100
\`define BAND  5'b00101
\`define BOR   5'b00110
\`define BXOR  5'b00111
\`define AND   5'b01000
\`define OR    5'b01001
\`define EQ    5'b01010
\`define NE    5'b01011
\`define GE    5'b01100
\`define LE    5'b01101
\`define GT    5'b01110
\`define LT    5'b01111

\`define HALT  4'b0000
\`define PUSHI 4'b0001
\`define PUSH  4'b0010
\`define POP   4'b0011
\`define JMP   4'b0100
\`define JZ    4'b0101
\`define JNZ   4'b0110
\`define OUT   4'b1110
\`define OP    4'b1111
`,
    },
    {
      name: 'alu.v',
      content: `\`include "defs.v"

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
`,
    },
    {
      name: 'counter.v',
      content: `module counter(clk, rst_n, load, inc, d, q);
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
`,
    },
    {
      name: 'state.v',
      content: `\`include "defs.v"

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
`,
    },
    {
      name: 'stack.v',
      content: `module stack(clk, rst_n, load, push, pop, d, qtop, qnext);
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
`,
    },
  ];
}

export const TINYCPU_DEFAULT_SIGNALS = [
  'tinycpu_tb.clk',
  'tinycpu_tb.rst_n',
  'tinycpu_tb.run',
  'tinycpu_tb.tinycpu0.cs[1:0]',
  'tinycpu_tb.tinycpu0.pcout[11:0]',
  'tinycpu_tb.tinycpu0.irout[15:0]',
  'tinycpu_tb.tinycpu0.abus[11:0]',
  'tinycpu_tb.tinycpu0.dbus[15:0]',
  'tinycpu_tb.tinycpu0.qtop[15:0]',
  'tinycpu_tb.tinycpu0.qnext[15:0]',
  'tinycpu_tb.out[15:0]',
  'tinycpu_tb.tinycpu0.halt',
];

export const VERILOG_SAMPLES: VerilogSample[] = [
  {
    id: 'tinycpu-collatz',
    title: '4.1 TinyCPU 全体 (コラッツ n=11)',
    category: '第4回: TinyCPU',
    description:
      'TinyCPUの全モジュール (tinycpu.v, ram.v, alu.v, counter.v, state.v, stack.v, defs.v) とテストベンチ tinycpu_tb.v を iverilog でコンパイル・実行し、全バス・レジスタのタイミングチャートを表示します。',
    defaultSignals: TINYCPU_DEFAULT_SIGNALS,
    files: createTinyCpuVerilogFiles(DEFAULT_COLLATZ_MEM),
  },
  {
    id: 'ha',
    title: '1.1 半加算器 (ha.v + ha_tb.v)',
    category: '第1回: 組み合わせ回路',
    description: '2つの1ビット入力 x, y から和 s と桁上がり c を出力する半加算器（verilog1.pptx Slide 1〜3）。',
    files: [
      {
        name: 'ha_tb.v',
        content: `\`timescale 1ns/1ns
module ha_tb;
  reg x, y;
  wire s, c;
  ha ha0(.x(x), .y(y), .s(s), .c(c));
  initial begin
    $dumpvars;
    x = 0; y = 0; #100
    x = 0; y = 1; #100
    x = 1; y = 0; #100
    x = 1; y = 1; #100
    $finish;
  end
endmodule
`,
      },
      {
        name: 'ha.v',
        content: `module ha(x, y, s, c);
  input x, y;
  output s, c;
  assign s = x ^ y;
  assign c = x & y;
endmodule
`,
      },
    ],
  },
  {
    id: 'adder4',
    title: '1.2 4ビット加算回路 (adder4.v + fa.v + ha.v)',
    category: '第1回: 組み合わせ回路',
    description: '半加算器 ha → 全加算器 fa → 4ビット加算器 adder4 の階層インスタンス化（verilog1.pptx Slide 10〜15）。',
    files: [
      {
        name: 'adder4_tb.v',
        content: `\`timescale 1ns/1ns
module adder4_tb;
  reg [3:0] x, y;
  wire [4:0] s;
  adder4 adder4_0(.x(x), .y(y), .s(s));
  initial begin
    $dumpvars;
    x = 0;  y = 0;  #100
    x = 1;  y = 2;  #100
    x = 3;  y = 6;  #100
    x = 5;  y = 10; #100
    x = 7;  y = 14; #100
    x = 12; y = 8;  #100
    x = 15; y = 14; #100
    $finish;
  end
endmodule
`,
      },
      {
        name: 'adder4.v',
        content: `module adder4(x, y, s);
  input [3:0] x, y;
  output [4:0] s;
  wire [3:0] c;
  fa fa0(.x(1'b0), .y(x[0]), .z(y[0]), .s(s[0]), .c(c[0]));
  fa fa1(.x(c[0]), .y(x[1]), .z(y[1]), .s(s[1]), .c(c[1]));
  fa fa2(.x(c[1]), .y(x[2]), .z(y[2]), .s(s[2]), .c(c[2]));
  fa fa3(.x(c[2]), .y(x[3]), .z(y[3]), .s(s[3]), .c(c[3]));
  assign s[4] = c[3];
endmodule
`,
      },
      {
        name: 'fa.v',
        content: `module fa(x, y, z, s, c);
  input x, y, z;
  output s, c;
  wire s0, c0, c1;
  ha ha0(.x(y), .y(z), .s(s0), .c(c0));
  ha ha1(.x(x), .y(s0), .s(s), .c(c1));
  assign c = c0 | c1;
endmodule
`,
      },
      {
        name: 'ha.v',
        content: `module ha(x, y, s, c);
  input x, y;
  output s, c;
  assign s = x ^ y;
  assign c = x & y;
endmodule
`,
      },
    ],
  },
  {
    id: 'alu',
    title: '2.4 算術論理演算回路 (alu.v + alu_tb.v)',
    category: '第2回: セレクタとALU',
    description: 'a=7, b=-6 に対して19種類すべての単項・二項演算を順番にテストします（verilog2.pptx Slide 14〜16）。',
    files: [
      {
        name: 'alu_tb.v',
        content: `\`timescale 1ns/1ns
\`include "defs.v"

module alu_tb;
   reg signed [15:0] a, b;
   reg [4:0] f;
   wire signed [15:0] s;
   alu alu0(.a(a), .b(b), .f(f), .s(s));

   initial begin
      $dumpvars;
      a = 7; b = -6;
      f=\`NEG;  #100;
      f=\`BNOT; #100;
      f=\`NOT;  #100;
      f=\`ADD;  #100;
      f=\`SUB;  #100;
      f=\`MUL;  #100;
      f=\`SHL;  #100;
      f=\`SHR;  #100;
      f=\`BAND; #100;
      f=\`BOR;  #100;
      f=\`BXOR; #100;
      f=\`AND;  #100;
      f=\`OR;   #100;
      f=\`EQ;   #100;
      f=\`NE;   #100;
      f=\`GE;   #100;
      f=\`LE;   #100;
      f=\`GT;   #100;
      f=\`LT;   #100;
      $finish;
   end
endmodule
`,
      },
      {
        name: 'alu.v',
        content: createTinyCpuVerilogFiles()[4].content,
      },
      {
        name: 'defs.v',
        content: createTinyCpuVerilogFiles()[3].content,
      },
    ],
  },
  {
    id: 'state',
    title: '3.3 ステートマシン (state.v + state_tb.v)',
    category: '第3回: 順序回路・スタック・フェッチ',
    description: 'IDLE (00) → FETCH (01) ⇄ EXEC (10) → IDLE (00) の状態遷移を確認します（verilog3.pptx Slide 12〜13）。',
    files: [
      {
        name: 'state_tb.v',
        content: `\`timescale 1ns/1ns
module state_tb;
   reg clk, rst_n, run, halt;
   wire [1:0] q;
   state state0(.clk(clk), .rst_n(rst_n), .run(run), .halt(halt), .q(q));

   initial clk = 0;
   always #50 clk = ~clk;

   initial begin
      $dumpvars;
      rst_n = 0; run = 0; halt = 0; #100
      rst_n = 1; run = 1; #100
      run = 0; #800
      halt = 1; #400
      $finish;
   end
endmodule
`,
      },
      {
        name: 'state.v',
        content: createTinyCpuVerilogFiles()[6].content,
      },
      {
        name: 'defs.v',
        content: createTinyCpuVerilogFiles()[3].content,
      },
    ],
  },
  {
    id: 'opstack',
    title: '3.4 演算スタック (opstack.v + stack.v + alu.v)',
    category: '第3回: 順序回路・スタック・フェッチ',
    description: 'ALUと4段スタックを組み合わせ、後置記法（逆ポーランド記法）の式を1クロックずつ計算します（verilog3.pptx Slide 22〜23）。',
    files: [
      {
        name: 'opstack_tb.v',
        content: `\`timescale 1ns/1ns
\`include "defs.v"

module opstack_tb;
  reg clk, rst_n, num, op;
  reg [15:0] x;
  wire [15:0] qtop;
  opstack opstack0(clk, rst_n, num, op, x, qtop);

  initial clk = 0;
  always #50 clk = ~clk;

  initial begin
    $dumpvars;
    rst_n = 0; num = 0; op = 0; x = 0; #100
    rst_n = 1; num = 1; op = 0; x = 2; #100
    num = 1; op = 0; x = 3; #100
    num = 1; op = 0; x = 4; #100
    num = 0; op = 1; x = \`MUL; #100
    num = 0; op = 1; x = \`ADD; #100
    num = 0; op = 1; x = \`NEG; #100
    num = 1; op = 0; x = 5; #100
    num = 0; op = 1; x = \`LT; #100
    num = 1; op = 0; x = 6; #100
    num = 1; op = 0; x = 7; #100
    num = 0; op = 1; x = \`GT; #100
    num = 0; op = 1; x = \`OR; #100
    $finish;
  end
endmodule
`,
      },
      {
        name: 'opstack.v',
        content: `module opstack(clk, rst_n, num, op, x, qtop);
  input clk, rst_n, num, op;
  input [15:0] x;
  output [15:0] qtop;
  wire [15:0] qnext, aluout;
  wire load, push, pop;
  reg [15:0] stackin;

  alu alu0(.a(qtop), .b(qnext), .f(x[4:0]), .s(aluout));
  stack stack0(.clk(clk), .rst_n(rst_n), .load(load),
               .push(push), .pop(pop), .d(stackin),
               .qtop(qtop), .qnext(qnext));

  assign load = num | op;
  assign push = num;
  assign pop = op & ~x[4];

  always @(num, op, x, aluout)
    if(num) stackin = x;
    else if(op) stackin = aluout;
    else stackin = 16'hxxxx;
endmodule
`,
      },
      {
        name: 'stack.v',
        content: createTinyCpuVerilogFiles()[7].content,
      },
      {
        name: 'alu.v',
        content: createTinyCpuVerilogFiles()[4].content,
      },
      {
        name: 'defs.v',
        content: createTinyCpuVerilogFiles()[3].content,
      },
    ],
  },
  {
    id: 'exfetch',
    title: '3.7 拡張命令フェッチ回路 (exfetch.v + abus/dbus)',
    category: '第3回: 順序回路・スタック・フェッチ',
    description: 'アドレスバス abus とスリーステートデータバス dbus を用いて FETCH と EXEC を交互に実行します（verilog3.pptx Slide 34〜36）。',
    files: [
      {
        name: 'exfetch_tb.v',
        content: `\`timescale 1ns/1ns
module exfetch_tb;
   reg clk, rst_n, run, halt;
   exfetch exfetch0(clk, rst_n, run, halt);

   initial clk = 0;
   always #50 clk = ~clk;

   initial begin
      $dumpvars;
      rst_n = 0; run = 0; halt = 0; #100
      rst_n = 1; run = 1; #100
      run = 0; #1000
      halt = 1; #400
      $finish;
   end
endmodule
`,
      },
      {
        name: 'exfetch.v',
        content: `\`include "defs.v"

module exfetch(clk, rst_n, run, halt);
   input clk, rst_n, run, halt;
   wire [1:0]  cs;
   wire [11:0] pcout;
   wire [15:0] irout, ramout, dbus;
   reg [11:0]  abus;

   counter #(12) pc0(.clk(clk), .rst_n(rst_n), .load(1'b0), .inc(cs==\`FETCH), .d(12'h0), .q(pcout));
   counter #(16) ir0(.clk(clk), .rst_n(rst_n), .load(cs==\`FETCH), .inc(1'b0), .d(dbus), .q(irout));
   state state0(.clk(clk), .rst_n(rst_n), .run(run), .halt(halt), .q(cs));
   ram ram0(.clk(clk), .load(cs==\`EXEC), .addr(abus), .d(dbus), .q(ramout));

   always @(cs, pcout, irout)
     if(cs == \`FETCH) abus = pcout;
     else if(cs == \`EXEC) abus = {4'h0, irout[15:8]};
     else abus = 12'hxxx;

   assign dbus = (cs == \`FETCH ? ramout : 16'hzzzz);
   assign dbus = (cs == \`EXEC  ? {8'h00, irout[7:0]} : 16'hzzzz);
endmodule
`,
      },
      {
        name: 'ram.v',
        content: `module ram(clk, load, addr, d, q);
   input clk, load;
   input [11:0] addr;
   input [15:0] d;
   output [15:0] q;
   reg [15:0] mem [0:4095];
   always @(posedge clk)
      if(load) mem[addr] <= d;
   assign q = mem[addr];
   initial begin
      mem[0] = 16'h1122;
      mem[1] = 16'h1233;
      mem[2] = 16'h1144;
      mem[3] = 16'h1255;
      mem[4] = 16'h1166;
      mem[5] = 16'h1277;
   end
endmodule
`,
      },
      {
        name: 'counter.v',
        content: createTinyCpuVerilogFiles()[5].content,
      },
      {
        name: 'state.v',
        content: createTinyCpuVerilogFiles()[6].content,
      },
      {
        name: 'defs.v',
        content: createTinyCpuVerilogFiles()[3].content,
      },
    ],
  },
];
