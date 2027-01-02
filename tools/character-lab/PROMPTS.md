# Judge prompts and scores

Judge: `qwen/qwen3.5-9b`, running locally in LM Studio, temperature 0. Each pair is shown in both orders and a
catch counts only when both orders agree. The characters themselves are made by code, not by a prompt.

Defects were planted on purpose in one character (Tobi round 2). Four were used for tuning: raised eye, missing
button, rippled skin, shifted boot. Four were held back: missing hand, faceted coat, grey patch, crushed gill.

| Method | Tuning | Held back | Kept |
|---|---|---|---|
| Whole sheet, "which is better made" | 1 of 4 | not run | no |
| Whole sheet, part by part, "same" allowed (`judge_parts.py`) | 0 of 4 | not run | no |
| One close-up pair per question (`judge.py`) | 2 of 4 | 3 of 4 | yes, as a second opinion |
| Measured shape checks, no model (`gate.py`) | 4 of 4 | 4 of 4 | yes |

An easier first set (no eyes, boot moved far away, blocky mesh, crushed head) was caught 4 of 4 by Qwen and 2 of 4 by
`google/gemma-4-e4b`, so Gemma was dropped.

## Limits

- Eight small defects on one character, written by the same person who wrote the checks. This is a small test.
- On two identical pictures the judge still names a fault, so one order alone means nothing.
- It could not rank round 1 against round 2 of Tobi, and it gave invented reasons. Do not use it to claim beauty.
- The close-up test was told which camera view to look at. In real use every view must be checked.
- Shape limits passed Tobi and Nova and flagged Sprout for texture that is meant to be there.

## Prompt in use

> Two renders of one 3D character from the same camera. First describe every visible difference between image 1 and
> image 2 (position of eyes and feet, missing buttons or fingers, rippled or faceted surface, colour marks). Then say
> which image has a manufacturing fault. JSON only.

## Dropped prompts

Whole sheet:

> Two 3D characters are shown, each from four camera angles. Image 1 is model A, image 2 is model B. Judge only craft:
> complete body, nothing missing, detached or crushed, clean smooth surfaces, appealing face. Which model is better
> made? Reply with JSON only.

Part by part: see `Q` in `judge_parts.py`.
