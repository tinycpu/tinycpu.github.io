---
title: カウンタ (counter.v)
description: プログラムカウンタ、命令レジスタ、出力バッファに用いる汎用カウンタ/レジスタ
---

パラメータ `N` でビット幅を指定できる、非同期リセット・同期ロード・インクリメント機能付きカウンタです。  
TINYCPU では以下の3箇所にインスタンス化されます：

- **プログラムカウンタ `pc0`**（`N = 12`、`load = abus2pc`、`inc = pcinc`）
- **命令レジスタ `ir0`**（`N = 16`、`load = dbus2ir`、`inc = 0`）
- **出力バッファ `obuf0`**（`N = 16`、`load = dbus2obuf`、`inc = 0`）

- Raw ソースファイルダウンロード: [`counter.v`](/src/counter.v)

## パラメータ

| 定数名 | 既定値 | 説明 |
| :--- | :-: | :--- |
| `N` | `16` | カウンタのビット幅 |

## 入出力ポート

| 方向 | ポート名 | ビット数 | 説明 |
| :-: | :--- | :-: | :--- |
| 入力 | `clk` | 1 | グローバルクロック |
| 入力 | `reset` | 1 | グローバルリセット（負論理：0のときリセット） |
| 入力 | `load` | 1 | `1` のとき `clk` の立ち上がりで `d` の値を書き込み |
| 入力 | `inc` | 1 | `1` のとき保持している値を `1` 増加 |
| 入力 | `d` | `N` | 書き込むデータを入力 |
| 出力 | `q` | `N` | 現在保持している値を出力 |

## ソースコード (`counter.v`)

```verilog
module counter(clk,reset,load,inc,d,q);
  parameter N = 16;
   
  input clk,reset,load,inc;
  input [N-1:0] d;
  output [N-1:0] q;
  reg [N-1:0]    q;

  always @(posedge clk or negedge reset)
    if(!reset) q <= 0;
    else if(load) q <= d;
    else if(inc) q <= q + 1;

endmodule
```
