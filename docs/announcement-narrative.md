# kusanagi in one page / 1 枚でわかる kusanagi

Text for talks, posts and pages (AWAI-459). Nothing here has been sent or published outside this repository. Rules for
reuse: [announcement template](announcement-template.md).

Numbers come only from [bench/published/](../bench/published/) or a committed record, and each one has its link. Records
made before 2026-12-16 call this engine "murakumo".

## 日本語

**Kotoba で書いた推論エンジンを、Amu でコンパイルして、手元の 1 台で動かす。**

kusanagi は、言語モデルを読み込み、手元の機械で OpenAI 互換の `/v1` として応答する推論エンジンです。
エンジンは Kotoba のプログラムで、Amu selfhost がコンパイルします。推論を行うプロセスに Node、C、Python、
他社のエンジンは入りません。Mac 版の実行ファイルがリンクするのは `/usr/lib/libSystem.B.dylib` だけです
（[記録](../bench/results/2026-12-16-e4-serve/README.md)）。

ひとつ例外があります。Metal 版が読み込む GPU カーネルは、まだ手書きの MSL です。Kotoba から生成したものへの
置き換えは [計画](engine-plan.md) の E7 で、終わっていません。

**確かめたこと**

- 7 件のプロンプトすべてで、サーバーの応答はエンジン自身の貪欲デコードの基準と全トークン一致しました。
  llama.cpp とは、プロンプトのトークン列が 7 件とも一致し、応答は 6 件が全部一致、1 件は 32 トークン中
  13 トークンまで一致しました（[記録](../bench/results/2026-12-16-e4-serve/README.md)、Qwen3.5-4B Q4_K_M、M1 Max）。
- 速さは、公開したベンチマークの数値だけで示します。

| 測ったもの（中央値、トークン/秒） | このエンジン | llama.cpp | MLX | 公開ベンチマーク |
| --- | ---: | ---: | ---: | --- |
| Qwen2.5-0.5B 8 bit、生成 | 292.6 | 168.9 | 252.4 | [e2-decode](../bench/published/murakumo-2026-11-15-e2-decode.json) |
| Qwen2.5-0.5B 8 bit、512 トークンの読み込み | 8627.1 | 8667.8 | 6029.8 | [e3-f16-prefill](../bench/published/murakumo-2026-11-15-e3-f16-prefill.json) |
| Qwen3.5-4B 4 bit、生成 | 44.0 | 38.6 | 55.5 | [qwen35-decode-3](../bench/published/murakumo-2026-11-16-qwen35-decode-3.json) |

条件: MacBook Pro M1 Max 1 台、2026-11-15 と 11-16、ほかの作業で負荷がかかった状態。MLX は別の形式に変換した
モデルを読みます。1 台・1 ビルドの観測で、順位ではありません。負荷のない状態では測っていません。
1 行目の llama.cpp の値は、2026-11-13 の測定（233.2）より低く出ています
（[記録](../bench/results/2026-11-15-e2-decode/README.md)）。

**いまの制約**: 貪欲デコードだけ、文脈は 512 トークン、モデルは Qwen3.5-4B の 1 つ、同時に 1 リクエスト、
接続は同じ機械の中だけです（[サーバーの仕様](engine-serve.md)）。CPU、Vulkan、ブラウザ、WASI 版の記録も
ありますが、速さの公開ベンチマークはまだありません。

## English

**An inference engine written in Kotoba, compiled by Amu, running on one machine of your own.**

kusanagi loads a language model and answers on the same machine through an OpenAI-compatible `/v1`. The engine is a
Kotoba program compiled by Amu selfhost. There is no Node, C, Python or third-party engine in the process that runs the
model. The Mac binary links only `/usr/lib/libSystem.B.dylib`
([record](../bench/results/2026-12-16-e4-serve/README.md)).

There is one exception. The GPU kernels that the Metal build loads are still hand-written MSL. Replacing them with
kernels generated from Kotoba is step E7 of [the plan](engine-plan.md) and is not done.

**What was checked**

- On all 7 prompts, the server's reply equals the engine's own greedy reference on every token. Against llama.cpp, the
  prompt tokens are equal on all 7; the reply is equal on 6, and on one it is equal for the first 13 of 32 tokens
  ([record](../bench/results/2026-12-16-e4-serve/README.md), Qwen3.5-4B Q4_K_M, M1 Max).
- Speed is stated only as numbers of published benchmarks.

| Measured (median, tokens/s) | This engine | llama.cpp | MLX | Published benchmark |
| --- | ---: | ---: | ---: | --- |
| Qwen2.5-0.5B 8-bit, decode | 292.6 | 168.9 | 252.4 | [e2-decode](../bench/published/murakumo-2026-11-15-e2-decode.json) |
| Qwen2.5-0.5B 8-bit, 512-token prefill | 8627.1 | 8667.8 | 6029.8 | [e3-f16-prefill](../bench/published/murakumo-2026-11-15-e3-f16-prefill.json) |
| Qwen3.5-4B 4-bit, decode | 44.0 | 38.6 | 55.5 | [qwen35-decode-3](../bench/published/murakumo-2026-11-16-qwen35-decode-3.json) |

Conditions: one MacBook Pro M1 Max, 2026-11-15 and 11-16, loaded with other work. MLX reads a different conversion of
the model. These are observations of one host and one build, not a ranking. There is no run on a quiet host.
The llama.cpp value in the first row is below its run of 2026-11-13 (233.2,
[record](../bench/results/2026-11-15-e2-decode/README.md)).

**Limits today**: greedy decoding only, a 512-token context, one model (Qwen3.5-4B), one request at a time, reachable
only from the same machine ([server](engine-serve.md)). There are records for CPU, Vulkan, browser and WASI builds, but
no published speed benchmark for them.
