---
title: メモリ (ram.v)
description: FPGAのシングルポート・ブロックRAMに論理合成される同期メモリ回路
---

同期書き込み・同期読み出しのシングルポートメモリです。論理合成により、FPGA 内部の（シングルポート）**ブロックRAM** に変換されます。読み出し優先（read-first）で動作します。

- Raw ソースファイルダウンロード: [`ram.v`](/src/ram.v)

## パラメータ

| パラメータ名 | 既定値 | 説明 |
| :--- | :-: | :--- |
| `DWIDTH` | `16` | データのビット幅 |
| `AWIDTH` | `12` | アドレスのビット幅 |
| `WORDS` | `4096` | ワード数（`= 2^AWIDTH`） |

## 入出力ポート

| 方向 | ポート名 | ビット数 | 説明 |
| :-: | :--- | :-: | :--- |
| 入力 | `clk` | 1 | グローバルクロック |
| 入力 | `load` | 1 | `1` のとき `clk` の立ち上がりで `addr` 番地に `d` を書き込む |
| 入力 | `addr` | `AWIDTH` | アドレス指定 |
| 入力 | `d` | `DWIDTH` | 書き込みデータ指定 |
| 出力 | `q` | `DWIDTH` | `addr` 番地から同期読み出しされたデータ |

## ソースコード (`ram.v`)

```verilog
module ram(clk, load, addr, d, q);
 parameter DWIDTH=16,AWIDTH=12,WORDS=4096;

 input clk,load;
 input [AWIDTH-1:0] addr;
 input [DWIDTH-1:0] d;
 output [DWIDTH-1:0] q;
 reg [DWIDTH-1:0] q;
 reg [DWIDTH-1:0] mem [WORDS-1:0];

 always @(posedge clk)
   begin
     if(load) mem[addr] <= d;
     q <= mem[addr];
   end

 integer i;
 initial begin
    for(i=0;i<WORDS;i=i+1)
       mem[i]=0;
 // ここにメモリの初期化（mem[12'h001]=16'h1234;など）を書く．
 end

endmodule
```

## 論理合成ツール（Xilinx XST）に関する注記

> **注1**  
> 意味を考えると、`mem` の配列宣言は `reg [DWIDTH-1:0] mem [0:WORDS-1];` が自然ですが、当時の Xilinx XST ではこの向きだと正しくブロックRAMとして論理合成できないため `[WORDS-1:0]` としています。

> **注2**  
> Verilog 2001 ではべき乗演算子 `**` が使えるため、パラメータ `WORDS` の代わりに `2**AWIDTH` を用いることができます。

> **注3**  
> メモリの初期化（`initial` 文）は `mem` の**全要素**に対して行う必要があります。そのため `for` 文を用いてあらかじめ全要素に `0` を代入した上で、[`mac2mem`](/toolchain/mac2mem/)（または [Playground](/playground/) の出力タブ）で生成した `mem[12'h...] = 16'h...;` を記述します。全要素に値を代入しないと、XST で初期化が無視されてしまう仕様があるため注意してください。
