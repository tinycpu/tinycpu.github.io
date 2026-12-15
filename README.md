# tinycpu.github.io — TinyCPU & Verilog (iverilog / VCD) Playground

授業資料・書籍『プログラムがコンピュータで動く仕組み』に準拠した **TinyCPU データパスシミュレータ** および **ブラウザ内 `iverilog` + GTKWave風タイミングチャート（VCD波形ビューア）Playground** です。

- **トップ（入口）**: https://tinycpu.github.io/
- **シミュレータ**: https://tinycpu.github.io/tinycpu/
- **Verilog & 波形ビューア直リンク**: https://tinycpu.github.io/tinycpu/?tab=verilog
- **学生用ユーザーポータル**: https://tinycpu.github.io/user_portal/ （授業システムへ移動するだけのページ。移動先は `src/pages/user_portal/index.astro`）

以前のトップの URL（`/?tab=verilog`、共有した `/?code=…`）と `/playground/` は、シミュレータへ移動する。

## 2つの統合プレイグラウンド

### 1. TinyCPU シミュレータ (`TINYC` / `TINYASM` / `機械語`)
- **3種類の入力モード**: C言語風 `TINYC`、アセンブリ言語 `TINYASM`、機械語コード直接入力（`000:2007` 形式・16進/2進羅列・`mem[12'h000]=16'h2007;` 形式）に対応。
- **授業スライド準拠のデータパス可視化**: 3状態（`IDLE → FETCH → EXEC`、全命令2クロック）・非同期読み出し4096語RAM・4段演算スタック・制御線15本と `abus` / `dbus` の動きをアニメーション表示。
- **ワンクリック `iverilog` 連携**: 「**⚡ iverilog & 波形で見る →**」ボタンで、作成したプログラムを `ram.v` の `initial` ブロックに自動設定し、ブラウザ内の本物の `iverilog` でシミュレーション＆波形表示できます。

### 2. Verilog & 波形ビューア (`iverilog` WebAssembly + GTKWave風 VCD)
- **ブラウザ内で本物の Icarus Verilog を実行**: WebAssembly 化された `ivlpp.wasm` + `ivl.wasm` + `vvp.wasm` が Web Worker 内で動作し、複数 `.v` ファイル（`` `include "defs.v" `` 対応）のコンパイル、構文エラー行のハイライト、`$display` 出力、`$dumpvars;` による `dump.vcd` 生成をサーバー不要で実行します。
- **授業例題プリセット収録**: 第1回〜第4回スライドの半加算器 (`ha.v`)、4ビット加算器 (`adder4.v`)、ALU (`alu.v`)、ステートマシン (`state.v`)、演算スタック (`opstack.v`)、拡張命令フェッチ (`exfetch.v`)、および TinyCPU 全体一式を収録。
- **GTKWave 風タイミングチャート**: SST モジュール階層ツリー・信号選択、カーソル時刻の値一覧、1bit波形（`0` / `1` / `x` 赤 / `z` ハイインピーダンス）と多ビットバス波形（HEX / 符号付10進 / 10進 / 2進）、拡大・縮小・エッジジャンプ、`dump.vcd` の保存・外部 `.vcd` 読み込みに対応。

## ライセンスと謝辞

- 本リポジトリのソースコードおよび収録されている Icarus Verilog WebAssembly モジュール (`public/iverilog/`) は **GNU General Public License v2.0 or later (GPL-2.0-or-later)** に従います。
- Icarus Verilog © Stephen Williams and contributors (https://github.com/steveicarus/iverilog) / Emscripten WebAssembly build patches adapted from VeriSim by Şenol Görgönül (https://github.com/senolgulgonul/verisim).
