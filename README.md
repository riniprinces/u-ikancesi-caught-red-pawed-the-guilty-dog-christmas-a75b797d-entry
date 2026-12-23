[![make.fun · u-ikancesi-caught-red-pawed-the-guilty-dog-christmas-a75b797d](https://make.fun/badge/u-ikancesi-caught-red-pawed-the-guilty-dog-christmas-a75b797d.svg)](https://make.fun/bounty/u-ikancesi-caught-red-pawed-the-guilty-dog-christmas-a75b797d?utm_source=github&utm_medium=readme&utm_campaign=u-ikancesi-caught-red-pawed-the-guilty-dog-christmas-a75b797d)
[![rank](https://make.fun/badge/u-ikancesi-caught-red-pawed-the-guilty-dog-christmas-a75b797d/riniprinces/u-ikancesi-caught-red-pawed-the-guilty-dog-christmas-a75b797d-entry/rank.svg)](https://make.fun/bounty/u-ikancesi-caught-red-pawed-the-guilty-dog-christmas-a75b797d/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-ikancesi-caught-red-pawed-the-guilty-dog-christmas-a75b797d)
[![reward](https://make.fun/badge/u-ikancesi-caught-red-pawed-the-guilty-dog-christmas-a75b797d/riniprinces/u-ikancesi-caught-red-pawed-the-guilty-dog-christmas-a75b797d-entry/reward.svg)](https://make.fun/bounty/u-ikancesi-caught-red-pawed-the-guilty-dog-christmas-a75b797d?utm_source=github&utm_medium=readme&utm_campaign=u-ikancesi-caught-red-pawed-the-guilty-dog-christmas-a75b797d)

# Caught Red-Pawed, Fork Still in Paw

The lights come on at Christmas dinner and there he is: a very large,
very guilty dog sitting at the head of the table in a slipped paper
crown, a stained napkin bib tucked at his neck and a string of sausages
worn like a scarf. One paw is raised in surrender and dripping cranberry
sauce — literally red-pawed — the other still grips the fork. His huge
eyes slide sideways, his brows are up near the crown, sweat drops fly,
sauce is splattered across his muzzle, and one last sausage dangles from
the corner of his tight, wobbly mouth.

In front of him, the evidence: a vast platter holding nothing but a
picked-clean turkey skeleton and two drumstick bones, an overturned
gravy boat flooding the cloth, a toppled candle, a spilled wine glass,
peas absolutely everywhere, and sauce paw prints marching across the
tablecloth. A little tent card insists "NOT ME".

Beside him sits the witness: a small grey cat in a bow tie, bolt upright
in its chair, its own plate pointedly untouched, one toe extended in
accusation. The fairy lights tangled round the dog's ear, the leaning
tree, the snowy window and the wreath complete the scene of the crime.

## How it works

The whole picture is drawn in code in `main.ts` — no image assets, no
npm dependencies, no network. A small software rasteriser (Node standard
library only) renders supersampled vector shapes — ellipses, polygons,
capsules, bezier strokes, smooth radial glows — at 2x resolution,
downsamples for clean edges, and encodes the PNG by hand with
`node:zlib`. A fixed random seed means the snow, peas and baubles land
in exactly the same place on every run.

## Run it

```sh
node main.ts
```

This writes a 1024x1024 PNG to `/output/entry.png`. To write somewhere
else, pass a path argument or set the environment variable:

```sh
node main.ts ./entry.png
OUTPUT_PATH=./entry.png node main.ts
```

Requires Node 22 (for native TypeScript execution). The output is well
under 1 MiB.
