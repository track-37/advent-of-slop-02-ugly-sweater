# Ugly sweater — Advent of AI Slop, day 2

A generator that turns any photo into an embarrassingly ugly knitted sweater:
drop in a photo — or search for one — place it, crop it, add a line of words,
and the whole garment is pixelated into stitches and squeezed into yarn.
Then save it and wear the result. Everything runs in the browser.

Play it: <https://track-37.github.io/advent-of-slop-02-ugly-sweater/>

## Playing

- **Add a photo** with 📷, by dragging a file anywhere onto the page, with
  `Ctrl+V`, or with 🔍 Search — which a tap on a bare sweater's chest also
  opens.
- **Search** queries Wikimedia Commons and Openverse — the two open image
  sources that speak CORS to a browser — in parallel; a dead source costs
  nothing but its share of the grid, and a sliding bar says so while they
  answer. Results are click-to-add (the card then closes, × closes it too) or
  dragged onto the sweater with a ghost following the pointer. Every image is
  fetched as a blob first: a host that refuses cross-origin gets a toast, not
  a crash, because a tainted canvas cannot be knitted. Crop works over the
  knit as well — you trim what you will wear.
- **The selected photo** moves by dragging; gold corner handles (or the mouse
  wheel) scale it; the knob above the top edge rotates it with a 15° snap;
  ✂ Crop swaps the furniture for a dashed frame whose four handles trim the
  source image.
- **Aa Text** adds a line of words and opens a card with the words themselves,
  six yarn colours and a size slider. The button is a toggle: with the card
  open it minimises, and with words already on the sweater it reopens their
  card instead of stacking another line. Text drags, scales and rotates like
  a photo, and goes through the knit renderer like everything else.
- **🎨 Yarn** opens the yarn card: the six base-yarn swatches (the ribbed
  collar, cuffs and hem follow them), the palettes — Christmas classic, Neon
  ugly, Pastel nap, Granny square — and a stitches slider from chunky to 240
  stitches across, opening at 144. On a phone the toolbar collapses to icons
  and the card stacks above it instead of floating over the sweater.
- **🧶 Knit it** swaps the smooth design for the knitted one.
- **💾 Save** exports the sweater as a 2000×1800 PNG, knitted with a finer
  grid while the knitted view is showing.

## How the knitting is done

The sweater is one procedural path — body, sleeves, ribbed bands, and the neck
opening cut as a hole — in a fixed 1000×900 sweater space that contain-fits any
window, over an evergreen workbench with bokeh lights and faint knit rows (the
same backdrop the saved PNG gets). Photos and text are clipped to that
silhouette, so nothing drips off the garment. To knit: the design is drawn
one pixel per stitch into a scratch bitmap, every pixel is squeezed to the
nearest yarn in the active palette by redmean distance, and the grid is
repainted as little V-stitches with a deterministic hand-knit wobble per
column and row. The sprite bitmap shrinks itself when the slider goes fine, so
even 240 stitches stay inside a phone's canvas limits. The same pipeline
renders the export.

## Sources

- Image search: the [Wikimedia Commons API](https://commons.wikimedia.org/w/api.php)
  and the [Openverse API](https://api.openverse.org/v1/images/). Searched images
  stay under their own licences; the search card says so.
- The reindeer on the sweater in `public/preview.png`:
  [20070818-0001-strolling reindeer.jpg](https://commons.wikimedia.org/wiki/File:20070818-0001-strolling_reindeer.jpg)
  on Wikimedia Commons, fetched at 330 px for the card.
- Nothing else external: the sweater, the stitches, the palettes and the paper
  are all drawn in code. `public/preview.png` is composed from an export of the
  page itself on a festive background.

## How it was made

- Agent: [OpenCode](https://opencode.ai), in one session.
- Model: Qwen 4 (`qwen4-35b`), provider `strata`.
- Tokens, as of the final push of this entry: 1,613,033 in, 112,296 out,
  117,658 reasoning, 40,916,812 read from cache. (Counted from the session
  log; the numbers kept moving while this page was being rewritten.)

```sh
pnpm install
pnpm dev      # http://localhost:5173/
pnpm build    # typecheck and build to dist/
```
