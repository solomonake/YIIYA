# Character lab

Original characters sculpted in code, with a skeleton, three movements and measured checks.
No image generator, paid call or downloaded model is used.

`bash build.sh sprout` (or `tobi`, `nova`, `dino`) sculpts, checks, rigs, exports, validates and measures one character.

## Steps

1. `tobi.py`, `sprout.py`, `nova.py`: blended solids turned into closed meshes with vertex colours.
2. `checks.py`, `gate.py`, `gate_any.py`: shape checks in the neutral pose.
3. `web.py`: fewer triangles, with normals and colours read back from the full sculpt.
4. `fit.py`: builds a hand for each character, seats it at the wrist, and draws an eye no other character has.
   `issued_eyes.json` is the record of every eye used so far. Nova's face is drawn as a picture so its edges stay sharp.
5. `rig.py`: skeleton, skin weights, and the Idle, Walk and Wave clips.
6. `glb.mjs`, `val.cjs`: glTF export and the Khronos validator.
7. `move.py`, `strip.py`: opens the finished file in Blender, measures the walk, renders frames.

## Measured on 2027-01-02

| | Tobi | Sprout | Nova | Dino |
|---|---|---|---|---|
| Khronos validator errors / warnings | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| Triangles | 95,320 | 98,752 | 91,000 | 66,920 |
| File size | 1.86 MB | 1.90 MB | 1.74 MB | 1.39 MB |
| Worst foot slide, share of walking speed | 2.8% | 2.1% | 0.0% | 3.4% |
| Worst share of edges stretched over 2.5x, any part | 0.404% (coat) | 0% | 0.031% (suit) | 0.03% (skin) |
| Distance to the nearest other eye (1.35 needed) | 1.45 | 1.38 | no eyeballs | 1.59 |

The limits for hands and eyes were set first: sealed hands, eyes at least 1.35 apart, under 100,000 triangles and 2 MB.

Homepage while walking: 60 frames per second for all four at desktop and phone window sizes,
in Chrome on an Apple M6 Mac. Not measured on a real phone.

## Styles, eyes, hands and legs

- `looks_geo.py`, `looks_list.py`, `looks.py`: 123 finishes on 32 surfaces, rendered in Blender.
  `looks_check.py` holds the limits, fixed before the first full run. First run 115 of 123 passed; after repairs 123.
  The limits cover outline, face, exposure and being different. They do not prove that a style is attractive.
  The finishes are Blender materials. They are not in the web files until someone bakes them.
- `eyes_lab.py`: eyes grown from traits. `new()` refuses an eye too close to any already in the registry. By our own
  distance score, 52% of 300 unchecked eyes had a near twin and 0% of checked ones did.
- `limbs_lab.py`: 10 hands and 12 legs, all closed surfaces. `fit.py` uses it for character hands. The legs are not on a character yet.
- `finger_probe.py`: counts fingers to catch fused hands. 9 of 10 clean hands right, 6 of 9 badly fused hands caught,
  0 of 9 lightly fused. Below the 70% line, so it is not used.

## Will it stand (100 mm tall, evenly filled)

| | Tips at | With base |
|---|---|---|
| Tobi | 15.5 degrees | not needed |
| Dino | 27.8 degrees | not needed |
| Sprout | 4.2 degrees | 42 mm base, 25.8 degrees |
| Nova | 3.7 degrees | 46 mm base, 22.2 degrees |

`stand.py` is exact for a rigid solid and matches a cube (45.0) and a 1:4 block (14.0). `drop.py` agrees in Blender's
physics. The product's own check (`lib/scene/stability.ts`) reads the web files at 14.5, 27, 3.5 and 2.5 degrees, within
0.75 of this script on the same files. The web files have slightly rounder soles than the print files, so they tip sooner.
A dip that comes to rest within 10 degrees of upright counts as rocking, not falling. Nothing has been physically printed, and strength has not been tested.

## Known faults

- Sprout's leaf tips are under 1 mm thick at 100 mm tall, so they may not print.

- Painted edges on the body, such as Nova's belt and shoulders, look slightly ragged up close.
- Tobi's coat overstretches slightly under the raised arm.
- The shape checks flag Sprout, because bark, moss and leaves look like damage to a fixed rule.
- Legs have no knees, so the walk is a waddle.
