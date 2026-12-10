---
title: 書籍・連載・論文・リンク
description: TINYCPUに関する書籍、Design Wave Magazine連載一覧、学術論文、関連リンク
---

## 書籍

- **『プログラムがコンピュータで動く仕組み — ハードウェア記述言語・CPUアーキテクチャ・アセンブラ・コンパイラ —』**  
  中野浩嗣・伊藤靖朗 著、コロナ社  
  [出版社ページ（ISBN: 978-4-339-02922-2）](https://www.coronasha.co.jp/np/isbn/9784339029222/)

---

## 雑誌連載：基礎から学ぶ Verilog HDL & FPGA設計（2007年4月〜2009年3月）

CQ出版『Design Wave Magazine』にて全15回にわたり連載された記事一覧です。

| 回 | 掲載号 | タイトル |
| :--- | :--- | :--- |
| 第1回 | 2007年4月号 | 全加算器をHDLで設計してみよう |
| 第2回 | 2007年6月号 | 4ビット加算器を設計しよう |
| 第3回 | 2007年8月号 | マルチプレクサと算術論理演算回路 |
| 第4回 | 2007年10月号 | 順序回路の設計 フリップフロップとカウンタ |
| 第5回 | 2007年11月号 | ステートマシンの設計 |
| 第6回 | 2008年1月号 | スタックの設計 |
| 第7回 | 2008年3月号 | チャタリング除去回路とLCD制御回路 |
| 第8回 | 2008年5月号 | 分散RAMとブロックRAM |
| 第9回 | 2008年7月号 | バスと命令フェッチ回路 |
| 第10回 | 2008年9月号 | CPUの設計（1）基本アーキテクチャの設計 |
| 第11回 | 2008年11月号 | CPUの設計（2）Verilog HDLによる記述 |
| 第12回 | 2008年12月号 | CPUの設計（3）FPGAによる動作確認 |
| 第13回 | 2009年1月号 | アセンブラの設計 |
| 第14回 | 2009年2月号 | コンパイラの設計（1） |
| 第15回 | 2009年3月号 | コンパイラの設計（2） |

---

## 学術論文 (Publications)

- Koji Nakano, Kensuke Kawakami, Koji Shigemoto, Yuki Kamada, Yasuaki Ito,  
  **"A Tiny Processing System for Education and Small Embedded Systems on the FPGAs,"**  
  *Proc. of Embedded Software Optimization (ESO)*, pp. 472–479, Dec., 2008.
- Koji Nakano, Yasuaki Ito,  
  **"Processor, Assembler, and Compiler Design Education using an FPGA,"**  
  *Proc. of International Conference on Parallel and Distributed Systems (ICPADS)*, pp. 723–728, Dec., 2008.

---

## 発展アーキテクチャ（元Wiki掲載の拡張版）

- **高速版 TINYCPU (TINYCPU-F)**：デュアルポート・ブロックRAMを用いることで、すべての命令を **1クロックサイクル（CPI = 1）** で実行する完全互換高速版。
- **高機能 MINICPU**：高速版 TINYCPU に配列アクセス命令などを追加した拡張プロセッサ。

---

## 関連リンク・採用事例

- **広島大学 コンピュータシステム研究室（元Wiki）**: https://www.cs.hiroshima-u.ac.jp/~nakano/wiki/
- **書籍『Computer Architecture』** (by Ian McLoughlin, Nanyang Technological University): TINYCPU が教育用アーキテクチャ事例として紹介されています。
- **鹿児島大学・コーネル大学 (Cornell ECE 5760 Stack CPU)** 等、国内外の大学の計算機アーキテクチャ・FPGA設計演習でも参考にされています。
