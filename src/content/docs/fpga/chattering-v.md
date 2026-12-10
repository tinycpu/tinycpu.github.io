---
title: チャタリング除去回路 (chattering.v)
description: スイッチ接点の機械的チャタリングを除去する順序回路
---

スイッチの接点で発生するチャタリング（バウンス）を除去します。順序回路として設計するときに、最も簡潔かつ有効なチャタリング除去回路です。

- Raw ソースファイルダウンロード: [`chattering.v`](/src/chattering.v)

## パラメータ

| パラメータ名 | 既定値 | 説明 |
| :--- | :-: | :--- |
| `N` | `1` | チャタリングを除去する信号の本数 |

## 入出力ポート

| 方向 | ポート名 | ビット数 | 説明 |
| :-: | :--- | :-: | :--- |
| 入力 | `clk` | 1 | グローバルクロック（50MHz） |
| 入力 | `reset` | 1 | グローバルリセット（負論理） |
| 入力 | `in` | `N` | `N` 個のスイッチに接続 |
| 出力 | `out` | `N` | チャタリングを除去した信号を出力 |

## 動作原理

16ビットカウンタ `count` が 1 周する `2^16 = 65,536` クロックサイクルごとに 1 回、入力を2段のフリップフロップ（`buffer`, `out`）にサンプリングします。  
クロック周波数が `50 MHz`（周期 `20 ns`）のとき、サンプリング間隔は約 `760 Hz`（`= 1.3 ms`）となります。チャタリングの継続期間が `1.3 ms` 以下であれば確実にチャタリングを除去することができます。

## ソースコード (`chattering.v`)

```verilog
module chattering(clk,reset,in,out);
  parameter N=1;

  input clk,reset;
  input [N-1:0]in;
  output [N-1:0]out;
  reg [N-1:0]out,buffer;
  reg [15:0] count;

  always @(posedge clk or negedge reset)
    if(!reset) count <= 0;
    else count <= count + 1;

  always @(posedge clk)
    if(count==0)
      begin
        buffer <= in;
        out <= buffer;
      end

endmodule
```
