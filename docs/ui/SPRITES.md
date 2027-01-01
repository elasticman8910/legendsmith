# Battle sprite pack, version 1

The read-only index lives at `public/art/sprites/index.json`. Paths below are relative to that folder. The index gives the version and `body`, the height of a standing person in sheet pixels (200). Its `classes` map has `unit_fighter` with weapon `sword` and `unit_scout` with weapon `daggers`.

## Sheets

Each class lists its looks in stable order. Each look has an `id`, a body (`m` or `f`) and a dictionary of `pictures`. Load `<class>/look_<id>.webp` for that look. The matching entry under `bodies` gives the `legs` dictionary for `<class>/legs_<body>.webp`. Looks of the same class and body share legs and motion.

A picture is `[x, y, width, height, anchorX, anchorY]`. The first four values select the rectangle on the sheet. The anchor is local to that rectangle. The thigh and shins add two values for the joint at the lower end.

Names on the look sheet start with the view and an underscore. Up, right, down and left use `back_r`, `front_r`, `front_l` and `back_l` in that order. Advance by the camera's nearest quarter turn.

- Whole figures anchor at the feet. Both classes have `wind`, `hit`, `hurt`, `downed` and `guard`. The Scout adds `hit_left`. The Fighter adds `sweep_hold` and `sweep_1` through `sweep_4`.
- The `ready` and `run` bodies anchor at the hips. The Fighter's `back_r_run_blade` sits behind the legs.
- The leg sheet uses `thigh`, `shin0` through `shin4` and `foot0` through `foot4` without view prefixes. Feet have six values.

## Motion

`<class>/moves_<body>.json` holds one looping `idle` clip and sets of one-shot `run` and `hide` clips keyed by path length from `1` through `10`. Longer paths use the ten-square clip scaled to the path.

Each clip has duration `ms`, frame count `frames` and a map `v` from view to a flat array of integers. Each frame takes 20 entries.

| Offsets | Meaning |
| --- | --- |
| 0–1 | Hips x and y |
| 2 | Body turn |
| 3 | Nearer leg (1 for right) |
| 4–11 | Right leg |
| 12–19 | Left leg |

Each leg gives hip, knee and ankle x and y, then foot code and foot turn. Positions are tenths of a sheet pixel from the feet, positive y down. Turns are thousandths of a radian. The code is twice the drawing number plus one when mirrored. Shin and foot share the number and mirror. The thigh never mirrors.

Blend neighbouring frames linearly. Switch offsets 3, 10 and 18 at halfway. On a moving clip `at` gives cumulative distance in thousandths of a square per frame, and each letter of `top` selects the ready (`s`) or run (`r`) body.

Draw a running blade if present, far leg, near leg, then body. Each leg draws thigh, foot, then shin. Rotate the blade and body about the hips. The feet stand at (60, 90) in the token's space, at scale `159.7 / body`.
