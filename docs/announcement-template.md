# Announcement template / 告知のひな形

For AWAI-459. One announcement states one result that has a record. Fill in the `{…}` fields and delete any line you
cannot fill. The background text is the [one-page narrative](announcement-narrative.md). Sending or posting is a separate
step; this file does not approve it.

## Rules / 決まり

1. A speed number is copied from one file in [bench/published/](../bench/published/) and links to it. Never type a number
   from memory, a chat or an issue. 速さの数値は `bench/published/` の 1 ファイルから写し、リンクを付ける。
2. A result about correctness links to the committed record in `bench/results/`. 正しさの結果は `bench/results/` の記録にリンクする。
3. No superlatives and no ranking words, in any language, also not as a goal (AWAI-18). 最上級や順位の言葉は、目標としても使わない。
4. Give every engine in the benchmark, including the ones that did better, with machine, date, model file and host load.
   ベンチマークに入っているエンジンは、上回ったものも含めて全部書く。機械、日付、モデル、負荷も書く。
5. Say what does not work yet. まだできないことを書く。
6. Say "written in Kotoba" for the engine. Do not say "everything is Kotoba" while the Metal kernels are hand-written MSL
   (E7 in [the plan](engine-plan.md)). Metal のカーネルが手書きの間は「すべて Kotoba」と書かない。

## 日本語

> **{できるようになったこと、1 文}**
>
> kusanagi は Kotoba で書き、Amu でコンパイルした推論エンジンです。{日付}の時点で、{機械}の上で{確かめたこと}。
>
> - 記録: {bench/results/… へのリンク}
> - 数値: {モデルと量子化}の{生成／読み込み}で {値} トークン/秒。同じ時間帯の{ほかのエンジン}は {値}。{負荷の状態}。
>   {bench/published/….json へのリンク}
> - 再現手順: {JSON の reproductionStepsUrl}
> - まだできないこと: {制約}

## English

> **{What works now, one sentence}**
>
> kusanagi is an inference engine written in Kotoba and compiled by Amu. As of {date}, on {machine}, {what was checked}.
>
> - Record: {link to bench/results/…}
> - Numbers: {model and quantization}, {decode / prefill}: {value} tokens/s. In the same session {other engines}: {values}.
>   {Host load}. {link to bench/published/….json}
> - How to reproduce: {reproductionStepsUrl of the JSON}
> - Not working yet: {limits}

## Proof points / 使える根拠

Add one row when a gate has passed and its record is on `main`. A row without a link is not used.

| Date | Gate | What it shows | Record |
| --- | --- | --- | --- |
| 2026-11-15 | E2 | decode on Metal, Qwen2.5-0.5B 8-bit | [published](../bench/published/murakumo-2026-11-15-e2-decode.json) |
| 2026-11-15 | E3 | 512-token prefill on Metal, same model | [published](../bench/published/murakumo-2026-11-15-e3-f16-prefill.json) |
| 2026-11-16 | qwen35 | decode on Metal, Qwen3.5-4B 4-bit | [published](../bench/published/murakumo-2026-11-16-qwen35-decode-3.json) |
| 2026-12-16 | E4 | the binary serves `/v1`; 7 of 7 cases equal the engine's greedy reference | [record](../bench/results/2026-12-16-e4-serve/README.md) |

Not usable, because no record in this repository supports them: "65.9 tok/s", "KL 1.06e-5" and "4 GPU backends" from the
first text of the issue.

## Before it goes out / 出す前の確認

- [ ] Every number is in the linked JSON, with the same model, date and machine.
- [ ] `python3 bench/published/publish.py --check` passes on the commit that is linked.
- [ ] No word from rule 3; all engines of the benchmark are named; load and limits are stated.
- [ ] Links open without signing in.
- [ ] No names, addresses, host names or keys.
