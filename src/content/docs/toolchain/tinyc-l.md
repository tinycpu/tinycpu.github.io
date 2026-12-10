---
title: 字句解析 (tinyc.l)
description: FlexによるTINYCコンパイラの字句解析器定義
---

入力された C言語風プログラム（TINYC）からトークンを切り出す字句解析器（レキサ）の `flex` ソースファイルです。

- Raw ソースファイルダウンロード: [`tinyc.l`](/src/tinyc.l)

## トークンリスト

| トークン名 | 対応する文字列・正規表現 |
| :--- | :--- |
| `AND` | `&&` |
| `OR` | `\|\|` |
| `EQ` | `==` |
| `NE` | `!=` |
| `GE` | `>=` |
| `LE` | `<=` |
| `SHL` | `<<` |
| `SHR` | `>>` |
| `GOTO` | `goto` |
| `IF` | `if`（分岐ラベル用の通し番号 `++n` を `yylval.n` に付与） |
| `ELSE` | `else` |
| `WHILE` | `while`（分岐ラベル用の通し番号 `++n` を `yylval.n` に付与） |
| `DO` | `do`（分岐ラベル用の通し番号 `++n` を `yylval.n` に付与） |
| `OUT` | `out` |
| `INT` | `int` |
| `IN` | `in` |
| `HALT` | `halt` |
| `NUMBER` | `[0-9]+`（数字の列） |
| `NAME` | `[a-zA-Z][a-zA-Z0-9]*`（英字で始まる英数字の列） |

1文字の演算子や記号（`+`, `-`, `*`, `&`, `|`, `^`, `!`, `~`, `<`, `>`, `=`, `(`, `)`, `{`, `}`, `;`, `:`, `,`）は最後の `.` ルールによってその文字コード自身が返されます。

## ソースコード (`tinyc.l`)

```c
%{
 #include <string.h>
 #include "y.tab.h"
 int n=0;
%}
%%
[ \t\n\r]
&&    {return(AND);}
\|\|  {return(OR);}
==    {return(EQ);}
!=    {return(NE);}
\>=   {return(GE);}
\<=   {return(LE);}
\<\<  {return(SHL);}
\>\>  {return(SHR);}
do    {yylval.n=++n;return(DO);}
else  {return(ELSE);}
goto  {return(GOTO);}
halt  {return(HALT);}
if    {yylval.n=++n;return(IF);}
in    {return(IN);}
int   {return(INT);}
out    {return(OUT);}
while    {yylval.n=++n;return(WHILE);}
[0-9]+       {yylval.s=strdup(yytext);return(NUMBER);}
[a-zA-Z][a-zA-Z0-9]*    {yylval.s=strdup(yytext);return(NAME);}
.            {return(yytext[0]);}
%%
int yywrap(){ return(1);}
```
