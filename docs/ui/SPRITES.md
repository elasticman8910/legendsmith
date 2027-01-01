# Battle sprite pack, version 2

The read-only index at `/art/units/index.json` gives version 2 and `body`, the height of a standing person in sheet pixels (200). All paths below are relative to `/art/units/`.

## Sheets

Each class has four looks in stable order. Each look has an `id`, a body (`m` or `f`) and a dictionary of `pictures`. Load `<class>/look_<id>.webp` for that look. Read the leg pieces from `bodies[body].legs`. Load `<class>/legs_<body>.webp` except for a Monk, whose look specifies `legs` for `<class>/legs_<legs>.webp` to match the skin colour.

A picture is `[x, y, width, height, anchorX, anchorY]`. The first four values select the rectangle on the sheet. The anchor is local to that rectangle. The thigh and shins add two values for the joint at the lower end.

Names on the look sheet start with the view and an underscore. Up, right, down and left use `back_r`, `front_r`, `front_l` and `back_l` in that order. Advance by the camera's nearest quarter turn.

Whole figures anchor at the feet. All six classes have `wind`, `hit`, `hurt` and `downed` in every view.

| Class | Weapon | Other whole figures |
| --- | --- | --- |
| `unit_fighter` | sword | guard, sweep_hold, sweep_1 through sweep_4 |
| `unit_scout` | daggers | guard, hit_left |
| `unit_guard` | sword | bash_wind, bash_hit, block |
| `unit_class_mage` | staff | up, aid |
| `unit_acolyte` | staff | mend, aid |
| `unit_monk` | fists | hit_left, aid |

The legless `ready` and `run` bodies and the Monk’s `recover` anchor at the hips. Extra layers use `<view>_<body>_<layer>`. The Fighter’s blade is `back_r_run_lo`. Guard shields have a low layer in both back views. Staff users have low and high layers in every view, plus a halo and gem when ready.

## Motion

`<class>/moves_<body>.json` holds a looping `idle`, also a looping `recover` for the Monk, and one-shot `run` clips keyed by path length from 1 through 10. Only Fighter and Scout have `hide` clips. Longer paths use the ten-square clip scaled to the path. Each loop uses its own `ms` duration.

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

## Drawing order and cloth

Draw halo, low layer (`lo`), farther leg, nearer leg, body, high layer (`hi`), then gem. Each leg draws thigh, foot, then shin. Robes cover the thighs of staff users so those sheets omit them. Rotate all extra layers and any rigid body about the hips. On the waiting loop use `g = 0.5 - 0.5 × cos(2π × progress)`, otherwise zero. Halo opacity is `0.1 + 0.42 × g` and gem opacity is `g`. The feet stand at (60, 90) in token space at scale `159.7 / body`.

Mage, Acolyte and Monk looks give seven `rows` heights from the top of each body picture in sheet pixels. These mark the head, neck, belt, three skirt heights and hem. Each clip’s `rows[view]` gives 28 integers per frame. Each group of four gives x and y for the points 50 pixels left and right of the anchor on that row, in tenths of a sheet pixel from the feet. Blend these coordinates linearly unless the body changes. In that case switch the entire grid with the body at halfway.

Extend each pair of points to the picture edges. Interpolate between successive rows and extrapolate to the top and bottom. Draw a band as one strip if its two edge-to-edge vectors differ by less than 0.4 pixels on each axis. Otherwise use strips about four pixels tall. Map each strip by its mean horizontal vector and the displacement of its centre down the strip. Overlap the next strip by one pixel to avoid seams, stopping at the picture edge.
