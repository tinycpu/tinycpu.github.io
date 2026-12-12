# tinycpu.github.io — TinyCPU Playground

授業資料・書籍『プログラムがコンピュータで動く仕組み』（`iverilog` シミュレーション版アーキテクチャ）に準拠した **TinyCPU シミュレータ & TINYC / TINYASM / 機械語 Playground** です。

- **公開URL**: https://tinycpu.github.io/

## 特徴

1. **3種類のプログラム入力モード**
   - **TINYC（C言語風プログラム）**: `if/else`, `while`, `do-while`, `goto`, `out(式);`, `halt;`, `int n=11;` をコンパイル → アセンブル → メモリへロード。
   - **TINYASM（アセンブリ言語）**: ラベル解決付き2パスアセンブラにより機械語へ変換・ロード。
   - **機械語コード直接入力**: `000:2007` 形式（複数列も可）、16進/2進数の羅列、または `mem[12'h000] = 16'h2007;`（Verilog `ram.v` 初期化形式）を直接メモリへロードして実行可能。
2. **授業スライド準拠の TinyCPU ビジュアライザ**
   - **3状態ステートマシン (`state0`)**: `IDLE (2'b00)` → `FETCH (2'b01)` → `EXEC (2'b10)`（全命令2クロック実行）。
   - **非同期読み出し・同期書き込みメモリ (`ram0`)**: 4096 × 16ビット（`assign q = mem[addr];`）。
   - **4段演算スタック (`stack0`)**: `q[0] (qtop)` 〜 `q[3]` + 16ビット符号付き `alu0`（全19演算）。
   - **制御線15本の可視化**: `pcinc`, `abus2pc`, `dbus2ir`, `halt`, `dbus2stack`, `push`, `pop`, `dbus2ram`, `dbus2out`, `pc2abus`, `ir2abus`, `ram2dbus`, `ir2dbus`, `stack2dbus`, `alu2dbus` と `abus` / `dbus` のデータフローをアニメーション表示。
   - **命令ステップモード**（2クロック＝1命令単位）と **クロック詳細モード**（1クロック単位）をワンクリックで切り替え可能。
3. **`iverilog` 連携出力**
   - 現在のプログラムを埋め込んだ `ram.v` 初期値コード、および単体でそのまま `iverilog tinycpu_sim.v && vvp a.out` として実行できる Verilog ファイル出力機能を搭載。

## ローカル開発・ビルド

```bash
corepack pnpm install
corepack pnpm test
corepack pnpm dev     # http://localhost:4321
corepack pnpm build   # dist/ に静的ビルド出力
```
