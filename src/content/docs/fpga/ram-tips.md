---
title: "TIPS: ブロックRAMと分散RAM"
description: FPGAにおけるブロックRAM（デュアルポート）と分散RAMのVerilog HDL記述パターン
---

FPGA 内部のメモリリソース（ブロックRAM と 分散RAM）を論理合成ツール（XST等）に正しく推論させるための Verilog HDL 記述パターン集です。

---

## 1. ブロックRAM（デュアルポート）

同期読み出し・同期書き込みのデュアルポートメモリです。論理合成の結果、専用メモリマクロである **ブロックRAM (Block RAM)** として実装されます（シングルポート版は [`ram.v`](/tinycpu/ram-v/) を参照）。

### 読み出し優先 (read-first)

書き込みと同時に同じ番地を読み出したとき、**書き込み前の値**が読み出されます。

```verilog
module dpram(clk, load1, load2, addr1, addr2, d1, d2, q1, q2);
 parameter DWIDTH=16,AWIDTH=12,WORDS=4096;

 input clk,load1,load2;
 input [AWIDTH-1:0] addr1,addr2;
 input [DWIDTH-1:0] d1,d2;
 output [DWIDTH-1:0] q1,q2;
 reg [DWIDTH-1:0] q1,q2;
 reg [DWIDTH-1:0] mem [WORDS-1:0];

 always @(posedge clk)
   begin
     if(load1) mem[addr1] <= d1;
     q1 <= mem[addr1];
  end

 always @(posedge clk)
   begin
     if(load2) mem[addr2] <= d2;
     q2 <= mem[addr2];
  end

endmodule
```

### 書き込み優先 (write-first)

書き込みと同時に同じ番地を読み出したとき、**書き込み後の値**が読み出されます。

```verilog
module dpram(clk, load1, load2, addr1, addr2, d1, d2, q1, q2);
 parameter DWIDTH=16,AWIDTH=12,WORDS=4096;

 input clk,load1,load2;
 input [AWIDTH-1:0] addr1,addr2;
 input [DWIDTH-1:0] d1,d2;
 output [DWIDTH-1:0] q1,q2;
 reg [AWIDTH-1:0] ad1,ad2;
 reg [DWIDTH-1:0] mem [WORDS-1:0];

 always @(posedge clk)
   begin
     if(load1) mem[addr1] <= d1;
     ad1 <= addr1;
  end

 always @(posedge clk)
   begin
     if(load2) mem[addr2] <= d2;
     ad2 <= addr2;
  end

 assign q1 = mem[ad1];
 assign q2 = mem[ad2];

endmodule
```

> **ブロックRAM推論に関する注意事項**
> - **注1**: 記述をわずかに変更しただけで、論理合成ツール（XST）がブロックRAMとして実装できると判定しなくなることがあります。たとえば、上の2つの `always` 文を1つの `always` 文にまとめると、XST はブロックRAMではなく分散RAMとして実装してしまいます。
> - **注2**: メモリの初期化は [`ram.v`](/tinycpu/ram-v/)（シングルポートメモリ）と同様に行うことができます。ただし、write-first の記述では初期値付き論理合成が正しく行えない場合があります。
> - **注3**: read-first で記述しても、論理合成結果が write-first になってしまう場合があります（XST 固有の挙動）。

---

## 2. 分散RAM (Distributed RAM)

**非同期読み出し・同期書き込み** のメモリです。FPGA のロジックスライス内にある LUT / フリップフロップに実装されます。小容量で1クロック待たずに即座に読み出したい場合に適しています。

```verilog
module dram(clk, load1, load2, addr1, addr2, d1, d2, q1, q2);
 parameter DWIDTH=16,AWIDTH=4,WORDS=16;

 input clk,load1,load2;
 input [AWIDTH-1:0] addr1,addr2;
 input [DWIDTH-1:0] d1,d2;
 output [DWIDTH-1:0] q1,q2;
 reg [DWIDTH-1:0] mem [WORDS-1:0];

 always @(posedge clk)
   begin
     if(load1) mem[addr1] <= d1;
     if(load2) mem[addr2] <= d2;
  end

 assign q1 = mem[addr1];
 assign q2 = mem[addr2];

endmodule
```
