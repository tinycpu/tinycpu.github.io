# tinycpu.github.io

教育・学習用 16ビット・スタックマシン **TINYCPU**、アセンブラ **TINYASM**、C言語風コンパイラ **TINYC** の公式ドキュメント & Web シミュレータ（Playground）リポジトリです。  
（広島大学「Verilog HDL & FPGA」Wiki `https://www.cs.hiroshima-u.ac.jp/~nakano/wiki/` より移行・統合）

- **公開URL**: https://tinycpu.github.io/
- **Playground (Web IDE & CPU動作ビジュアライザ)**: https://tinycpu.github.io/playground/

## 主な機能

1. **Wiki ドキュメント & 全ソースコード収録**
   - TINYCPU 本体（`defs.v`, `alu.v`, `counter.v`, `state.v`, `stack.v`, `ram.v`, `tinycpu.v`）
   - FPGA 周辺回路・制約ファイル（`cpu_top.v`, `chattering.v`, `lcdctrl.v`, `cpu_top3e.ucf`, `cpu_top3a.ucf`）
   - TINYASM（`tinyasm`, `mac2mem`）および TINYC（`tinyc.l`, `tinyc.y`, `tinyc2.y`）
   - 大学院英語講義スライド（`emb1.pdf` 〜 `emb8.pdf`）
2. **サイクル精度 TINYCPU ビジュアライザ**
   - **命令ステップモード**（1命令＝3〜4クロック単位のトレース実行）と **クロック詳細モード**（`IDLE` → `FETCHA` → `FETCHB` → `EXECA` → `EXECB` の1クロック単位での制御信号・`abus`/`dbus` バスアニメーション）をリアルタイムに切り替え可能。
3. **ブラウザ完結型 TINYC / TINYASM エディタ (Playground)**
   - サーバー不要（100% クライアントサイド TypeScript）で TINYC コンパイル → TINYASM アセンブル → 機械語実行・ブレークポイントデバッグ・`mac2mem`（Verilog メモリ初期化形式）出力が可能。

## ローカル開発・ビルド手順

```bash
# 依存パッケージのインストール (Node.js 20+ / corepack pnpm)
corepack pnpm install

# 単体テストの実行
corepack pnpm test

# 開発サーバーの起動 (http://localhost:4321)
corepack pnpm dev

# 静的サイトの本番ビルド (dist/ に出力)
corepack pnpm build
```

## GitHub Pages (`tinycpu/tinycpu.github.io`) への公開手順

1. GitHub 上で Organization **`tinycpu`** を作成し、公開リポジトリ **`tinycpu.github.io`** を作成します。
2. リポジトリの **Settings → Pages → Build and deployment** にて、**Source** を **`GitHub Actions`** に設定します。
3. 本ディレクトリを `main` ブランチへ push すると、`.github/workflows/deploy.yml` が自動実行され、`https://tinycpu.github.io/` にデプロイされます。

```bash
git init -b main
git add .
git commit -m "Initial release of tinycpu.github.io with interactive CPU simulator & Playground"
git remote add origin https://github.com/tinycpu/tinycpu.github.io.git
git push -u origin main
```

## ライセンス

元Wikiに準拠し、収録されている TINYCPU / TINYASM / TINYC のソースコードは **GPL (GNU General Public License)** に従います。
