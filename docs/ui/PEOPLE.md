# People pack, version 1

The read-only pack in `public/art/people/` holds `index.json` and 431 WebP pictures. Paths in the index are relative to `/art/people/`. The index gives `version`, the width of a skull in picture pixels for each sex in `skull`, and the seven `expressions` in order. Each of `m` and `f` has its own folder and three lists in the index, `bodies`, `faces` and `hair`.

## Bodies and layers

A body is `body_<class>.webp`, a 1152 × 2040 figure painted up to the neck. Use the starting class, one of fighter, scout, guard, mage, acolyte and monk. Each body gives its `file`, width `w` and height `h`. The point (`cx`, `top`) is the top of the skull on the centre line. The number `adj` evens out the painted skin. The three values in `skin` give its middle colour. At brightness `cloth_ref` the cloth takes the nation's colour itself. A null reference means there is no such cloth.

Each layer gives `file`, `w`, `h` and the position of its top left corner. Measure `x` and `y` from the top of the skull on the centre line. Round to whole pixels when drawing.

- `face_<n>.webp` is a neutral head without hair. Faces run from 1 to 12. Each has three adjustment values in `adj`, a middle skin colour in `skin`, the distance down to the chin in `chin` and a brow brightness reference in `brow_ref`.
- `expr` gives one more face layer per expression, each with its own `brow_ref`. Use `face_<n>_<expression>.webp` in place of the neutral face for happy, delighted, angry, sad, afraid or surprised. A missing expression shows neutral. Delighted has closed eyes and no iris area.
- Male faces 2, 3, 4 and 6 have a `beard` layer, `beard_<n>.webp`, with its own brightness reference `ref`.
- Hairstyles run from 1 to 12. Each gives `ref` and a front layer, `hair_<n>_front.webp`. Some have `hair_<n>_back.webp` or `hair_<n>_shade.webp`. The shade picture is opaque. Multiply the head's colours by it where the hair casts a shadow.

## Colour and drawing order

Each body and face picture, including each expression, has a matching `_areas.webp` of the same size. Each channel says how much of the pixel to colour.

| Picture | Red | Green | Blue |
| --- | --- | --- | --- |
| Body | Skin | Nation's cloth | Unused |
| Face | Skin | Brows | Irises |

Tint the painted skin, keeping the dark lines. Adjust the body's skin to follow the face. Dye the brown hair and beard, and dye the brows to match the hair. Dye the irises and the marked cloth separately. Dye keeps the shading and brings bright areas towards warm light.

Draw the hair behind the body first, then the body, head, beard and front hair. Small, medium and tall scale the body below the chin by 0.94, 1 and 1.06 respectively. The standard frame keeps the painted width. The wide frame widens gradually below the chin to 1.13 times that width. The head stays the same size.

## Using a person

In the browser, `await person(look)` gives a `canvas` and measures in canvas pixels. The head's centre line is at `centre` on the x axis. The y positions are `top`, `eyes` and `chin`. To draw several people with the same head width, divide the desired width by each person's `skull`. Scale their measures by that factor, then line up their eyes. The module builds each look once and keeps its canvas for the next call.

Open `/art/people` directly to check six costumes and change all six expressions together. This is an unlinked test page. No game screen uses the module yet.
