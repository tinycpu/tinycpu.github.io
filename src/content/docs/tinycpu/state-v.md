---
title: ステートマシン (state.v)
description: TINYCPUの制御ステートマシン（IDLE, FETCHA, FETCHB, EXECA, EXECB）
---

TINYCPU の命令フェッチおよび命令実行サイクルを制御する5状態のステートマシンです。

- Raw ソースファイルダウンロード: [`state.v`](/src/state.v)

## 入出力ポート

| 方向 | ポート | ビット数 | 説明 |
| :-: | :--- | :-: | :--- |
| 入力 | `clk` | 1 | グローバルクロック |
| 入力 | `reset` | 1 | グローバルリセット（負論理） |
| 入力 | `run` | 1 | `1` のとき `clk` の立ち上がりで `IDLE` から `FETCHA` へ状態遷移 |
| 入力 | `cont` | 1 | `1` のとき `EXECA` から `EXECB` に遷移（`PUSH` 命令用） |
| 入力 | `halt` | 1 | `1` のとき `EXECA` から `IDLE` に遷移（`HALT` 命令用） |
| 出力 | `cs` | 3 | 現在の状態（Current State） |

## 状態の定義

| 状態 | CPUの動作 |
| :--- | :--- |
| `IDLE` | アイドル状態（動作開始待ち） |
| `FETCHA`, `FETCHB` | 命令フェッチ（メモリから命令を取り出し命令レジスタ `ir0` に格納） |
| `EXECA`, `EXECB` | 命令実行（命令レジスタの命令コードにしたがって実行） |

## ステートマシンの遷移規則

| 現在の状態 | `reset` | `run` | `cont` | `halt` | 次の状態 | 備考 |
| :--- | :-: | :-: | :-: | :-: | :--- | :--- |
| `-` | `0` | `-` | `-` | `-` | **`IDLE`** | 非同期リセット |
| `IDLE` | `1` | `0` | `-` | `-` | **`IDLE`** | 動作開始待ち |
| `IDLE` | `1` | `1` | `-` | `-` | **`FETCHA`** | 動作開始 |
| `FETCHA` | `1` | `-` | `-` | `-` | **`FETCHB`** | メモリ読み出し待ち |
| `FETCHB` | `1` | `-` | `-` | `-` | **`EXECA`** | 命令レジスタ格納完了・実行へ |
| `EXECA` | `1` | `-` | `0` | `0` | **`FETCHA`** | 3サイクル命令完了・次の命令へ |
| `EXECA` | `1` | `-` | `1` | `0` | **`EXECB`** | 命令実行にさらに1サイクル必要（`PUSH` 命令） |
| `EXECA` | `1` | `-` | `-` | `1` | **`IDLE`** | 動作停止（`HALT` 命令） |
| `EXECB` | `1` | `-` | `-` | `-` | **`FETCHA`** | 4サイクル命令完了・次の命令へ |

## ソースコード (`state.v`)

```verilog
`include "defs.v"

module state(clk,reset,run,cont,halt,cs);
  
  input clk, reset, run, cont, halt;
  output [2:0] cs;
  reg [2:0]cs;

  always @(posedge clk or negedge reset)
    if(!reset) cs <= `IDLE;
    else
      case(cs)
        `IDLE: if(run) cs <= `FETCHA;
        `FETCHA: cs <= `FETCHB;
        `FETCHB: cs <= `EXECA;
        `EXECA: if(halt) cs <= `IDLE;
                else if(cont) cs <= `EXECB;
                else cs <= `FETCHA;
        `EXECB: cs <= `FETCHA;
        default: cs <= 3'bxxx;
      endcase

endmodule
```
