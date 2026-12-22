# The 3D trees compared with MacFamilyTree 11

The app has two 3D trees modelled on MacFamilyTree 11: the interactive tree on
the Tree page, and the virtual tree among the charts. This page records how the
original looks and behaves, what our first version had wrong, and where we
differ on purpose. The code and how to host it are described in
`src/lib/tree3d/README.md`.

The values come from the settings and numbers in the original program and from
published pictures of it. "Measured" means read off a picture, so it is close
but not exact. One unit is the width of one person at full size.

## Interactive tree

### The stage

| Aspect | Original | Our first version | Now |
| --- | --- | --- | --- |
| Distance between two people | 1.35 units (measured) | About twice that, so figures were small on wide bands | As the original |
| Distance between generations | Gap of about 0.64 at the default spacing of 1.1 (measured) | Larger | As the original, plus room for the lines when several families share the gap |
| Camera | No perspective. Opens slightly tilted, 63° above the ground | Opened at 49.5°, which hides more behind the figures | 63° |
| Camera choices | Ten: straight down (89.8°), 63°, 49.5°, front 31.5°, front turned 13.5° either way, 45° turned 13.5° either way, 36° turned 45° either way | Right | Same ten angles; in Arabic the sides are mirrored |
| Zoom | 0.25 to 4 | Right | Same. "Show everything" may go smaller for a very large family |
| Opening view | The focus person with the generations around them | The whole tree, too small to read | The focus person, never smaller than 90%. In turned views the side with more generations gets more room |
| Floor | Small dots on near white; other patterns and colours to choose | A grid in a shade of the app | Small dots, all patterns and colours |
| Light and shadow | Soft shadow to one side, six tints of light | Shadow stopped at a visible square edge | The shadow follows what is in view; all six tints |
| Reflections | None; matt figures under a strong light from above | A white spot painted on each figure | Matt with a slight shine, no painted spot |

### People

| Aspect | Original | Our first version | Now |
| --- | --- | --- | --- |
| Figures | Simplified busts, cartoon busts, gender signs, flat | The program's own model files, loaded late and swapped in | Our own shapes, made in code, in the same four styles |
| Colour | Blue men, peach women; also by generation, side of the family, birth year, age, label and group | All modes, in the colours of the app | As the original, all modes |
| Focus person | Same size as others, standing on a tinted disc | Enlarged, on a white disc that was too big | Same size, tinted disc that holds the figure and its text |
| Selected person | A ring of small balls | A thick ring | A ring of small balls |
| Brothers and sisters | Smaller (0.6), grouped beside the person they belong to | Same size unless changed | 0.6, can be changed |
| Older and younger generations | Get smaller from the third generation of ancestors and the second of descendants | One generation later than the original | Figures, text and spacing together; text stops at 80% |
| Ancestors of partners | Paler | Setting was off | Paler |
| Photos | Raised tiles in the place of the figure, rectangular or round | Round by default, and not raised | Raised tiles, both shapes |
| Names | Flat on the band below the figure, dates under them | Upright, soft, with a glow | Flat on the band and painted again when one zooms in, so they stay sharp |
| Pointing at someone | The person rises and grows a little, the name grows | The figure and its text were made anew each time | Rises and grows; nothing is made anew |
| People who are not shown | A pin with a sign at whoever has more family | A pin, which could lie on names and titles | A pin with a plus sign, with room of its own |
| Small marks | Notes, pictures, bookmarks and so on under the name | Present | Present |

### Generations

| Aspect | Original | Our first version | Now |
| --- | --- | --- | --- |
| Colours | A rainbow: orchid for the focus person, then rose, orange, yellow, green upwards; violet, blue downwards; mixed with white | Older and younger colours swapped, later replaced by pink, then by greens | The rainbow, with a version of its own for the dark theme |
| Extent | One band for each household or row of siblings | People were joined by distance, so unrelated families shared a band | One band for each household |
| Shape | Raised plate, rounded corners, 0.30 high for blood relatives and 0.15 for others | Right | Both heights |
| Title | Lower left: years large, name of the generation small below | Upper left, under the lines | Lower left, with reserved room, and it follows when the band is wider than the view |

### Lines

| Aspect | Original | Our first version | Now |
| --- | --- | --- | --- |
| Couples | A straight bar at the middle of both figures, two linked rings above it | Rings were there, but the bar was too low and ran through the names | As the original |
| Parents to children | From the middle of the bar down, along the gap, round corners into each child | Lines of different families could lie on each other | Each family has its own lane in the gap |
| Colour | Half the parents' colour, half the children's | A grey-green of the app | As the original; other colours can be chosen |
| Thickness | Radius 0.022 | Out of proportion, because the spacing was | 0.022 |

### Behaviour

One finger or the mouse moves the board, two fingers zoom and turn it, the wheel
zooms, another mouse button or Shift turns it. A tap selects, a double tap makes
that person the focus and everybody moves to their new place, a long press opens
the menu. The arrow keys go from person to person, `+`, `-` and `0` zoom, Enter
makes the selected person the focus. When the system asks for less motion,
nothing moves by itself.

## Virtual tree

| Aspect | Original | Our first version | Now |
| --- | --- | --- | --- |
| Setting | Almost white, soft shadow on the ground, distance fades | Always black | White or dark with the theme, shadow and haze |
| Families | A gold ring between partners, short bars to both, straight lines from the ring to each child | Lines from every parent to every child | As the original. A parent alone has no ring; the lines start at the person |
| People | Busts with hair, or the photo on a small base in the colour of the gender | Balls | Bust or photo; balls, boxes and discs can still be chosen |
| Names | Grey, above the people who are near | On every person, over each other | Above the near people, never over each other, always upright |
| Depth | Branches lie in front of and behind each other | One flat sheet | Siblings step forward and back; a wide tree bends away at its ends |
| Blur | Near and far are out of focus | Off | On, except on touch screens, where it costs battery |
| Moving | Buttons to move and turn | Mouse only | Same gestures as the interactive tree, buttons for zoom, turn and whole tree, five views |
| Drawing | | Drew all the time, 60 times a second | Draws when something changes |

## Where we differ on purpose

- **Names keep a minimum size.** The original shrinks the names of far
  generations with the figures. Arabic names become unreadable first, so ours
  stop at 80%, and long names go on two lines.
- **Phones get titles above the row.** On a narrow screen a title at the left of
  the band would take a third of the width.
- **No star and cross for birth and death.** The cross does not suit most
  families that use the app; the years are written the way the app writes them
  elsewhere.
- **Arabic mirrors the tree.** In a right-to-left language the first child
  stands on the right.
- **Colours of the app** can be chosen for bands and lines in place of the
  rainbow.
- **Only a slight lift when pointing.** The original raises a person by 0.35 and
  enlarges them by 1.4, which covers the name of the neighbour at our spacing.
  Ours are 0.16 and 1.1.
- **The virtual tree has no pad for moving.** Dragging does the same.

## Not the same yet

- The people of far branches are loaded only when a branch is opened with its
  plus sign; the original has the whole file at hand.
- The phone app draws the interactive tree with `expo-gl`, without photos and
  the small marks, and with the names upright. It does not have the virtual tree.
- Exact shades and curves of the original figures are its artists' work and are
  not copied.
