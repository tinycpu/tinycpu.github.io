---
title: 算術論理演算回路 (alu.v)
description: TINYCPUの16ビット算術論理演算回路（ALU）の仕様とVerilog HDLソースコード
---

スタックトップ `qtop`（ポート `a`）とスタックの2番目 `qnext`（ポート `b`）を入力とし、選択信号 `f`（5ビット）に応じて19種類の算術・論理・シフト・比較演算を行う組み合わせ回路です。

- Raw ソースファイルダウンロード: [`alu.v`](/src/alu.v)

## 入出力ポート

| 方向 | ポート名 | ビット数 | 説明 |
| :-: | :--- | :-: | :--- |
| 入力 | `a` | 16 | オペランド（2項演算の場合は第2オペランド `qtop`） |
| 入力 | `b` | 16 | 2項演算の場合の第1オペランド（`qnext`） |
| 入力 | `f` | 5 | 演算の種類の選択（`irout[4:0]`） |
| 出力 | `s` | 16 | 演算結果 |

`f` が整数演算のとき、`a`, `b`, `s` は **2の補数** として取り扱います。

## 内部ネット

| ネット名 | 値 |
| :--- | :--- |
| `x` | `a` に `16'h8000` を加算した値 |
| `y` | `b` に `16'h8000` を加算した値 |

## ソースコード (`alu.v`)

```verilog
`include "defs.v"

module alu(a, b, f, s);

 input [15:0] a, b;
 input [4:0]  f;
 output [15:0] s;
 reg  [15:0]   s;
 wire [15:0] x, y;

 assign x = a + 16'h8000;
 assign y = b + 16'h8000;
  
 always @(a or b or x or y or f)
   case(f)
     `ADD : s = b + a;
     `SUB : s = b - a;
     `MUL : s = b * a;
     `SHL : s = b << a;
     `SHR : s = b >> a;
     `BAND: s = b & a;
     `BOR : s = b | a;
     `BXOR: s = b ^ a;
     `AND : s = b && a;
     `OR  : s = b || a;
     `EQ  : s = b == a;
     `NE  : s = b != a;
     `GE  : s = y >= x;
     `LE  : s = y <= x;
     `GT  : s = y > x;
     `LT  : s = y < x;
     `NEG : s = -a;
     `BNOT : s = ~a;
     `NOT : s = !a;
     default : s = 16'hxxxx;
   endcase

endmodule
```

## 設計上の注記

> **注1（2の補数の大小比較について）**  
> Verilog-95 ではビット列は符号なし整数として扱われるため、`a` と `b` の大小比較を2の補数として行うために `16'h8000` を加算した `x` と `y` を導入しています。  
> すなわち、`a` と `b` の最上位ビット（符号ビット）を反転したものが `x` と `y` になります。符号なし整数としての `x` と `y` の大小比較は、2の補数としての `a` と `b` の大小比較と完全に一致します。

> **注2（Verilog 2001 の `signed` について）**  
> Verilog 2001 の場合は `signed` が使えるため、`x` と `y` を使う必要はありません（`a`, `b`, `s` を `input signed`, `output signed`, `reg signed` などとして宣言します）。ただし、シミュレータや論理合成ツール（古いバージョンの Icarus Verilog など）によっては `signed` の扱いにバグがあることがあるため注意が必要です。
