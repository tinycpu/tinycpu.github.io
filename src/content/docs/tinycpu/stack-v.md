---
title: スタック (stack.v)
description: TINYCPUの8段データスタック（シフトレジスタ方式）の設計とVerilog HDL記述
---

汎用レジスタを持たないスタックマシンである TINYCPU の中核となるデータスタックです。シフトレジスタ構造（既定値 `N = 8` 段）で構成されており、常にスタックトップ `qtop`（`q[0]`）と2番目の要素 `qnext`（`q[1]`）を ALU に供給します。

- Raw ソースファイルダウンロード: [`stack.v`](/src/stack.v)

## パラメータ

| パラメータ名 | 既定値 | 説明 |
| :--- | :-: | :--- |
| `N` | `8` | スタックの要素数（深さ） |

## 入出力ポート

| 方向 | ポート名 | ビット数 | 説明 |
| :-: | :--- | :-: | :--- |
| 入力 | `clk` | 1 | グローバルクロック |
| 入力 | `reset` | 1 | グローバルリセット（負論理） |
| 入力 | `load` | 1 | `1` のとき `clk` の立ち上がりでスタックトップ `q[0]` に `d` の値を書き込み |
| 入力 | `push` | 1 | `1` のとき `clk` の立ち上がりで `q[0..N-2]` を `q[1..N-1]` へシフト（プッシュ） |
| 入力 | `pop` | 1 | `1` のとき `clk` の立ち上がりで `q[1..N-1]` を `q[0..N-2]` へシフト（ポップ） |
| 入力 | `d` | 16 | スタックトップに書き込む値 |
| 出力 | `qtop` | 16 | スタックトップの値（`q[0]`） |
| 出力 | `qnext` | 16 | スタックの2番目の値（`q[1]`） |

> **ポイント（2項演算時の同時動作）**  
> `q[0]` の更新ブロックは `load` が `pop` より優先され、`q[1]`〜`q[N-2]` の更新ブロックは `push` / `pop` のみを参照します。  
> このため、2項ALU演算（`ADD` など）で **`load = 1` かつ `pop = 1`** を同時に与えると、1クロックで **`q[0]` には演算結果 `d` が書き込まれ、同時に `q[2..N-1]` が `q[1..N-2]` へ繰り上がる**（2要素消費・1要素プッシュと等価な動作になる）という非常に簡潔な回路になっています。

## ソースコード (`stack.v`)

```verilog
module stack(clk, reset, load, push, pop, d, qtop, qnext);
  parameter N = 8;
	 
  input clk, reset, load, push, pop;
  input [15:0] d;
  output [15:0] qtop, qnext;
  reg [15:0] q [0:N-1];

  assign qtop = q[0];
  assign qnext = q[1];
   
  always @(posedge clk or negedge reset)
    if(!reset) q[0] <= 0;
    else if(load) q[0] <= d;
    else if(pop) q[0] <= q[1];

  integer i;
  always @(posedge clk or negedge reset)
    for(i=1;i< N-1;i=i+1)
      if(!reset) q[i] <= 0;
      else if(push) q[i] <= q[i-1];
      else if(pop) q[i] <= q[i+1];
   
  always @(posedge clk or negedge reset)
    if(!reset) q[N-1] <= 0;
    else if(push) q[N-1] <= q[N-2];

endmodule
```
