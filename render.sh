#!/bin/zsh
# Render each card in cards/index.html at its end state. Usage: ./render.sh [height]
# 1920 (default) = 9:16 into out/story/NN.png, 1350 = 4:5 into out/post/NN.png
BASE=${AIW_BASE:-http://localhost:3120}   # the local server (node serve.mjs); the cards read their data over http
H=${1:-1920}
F=$([ $H = 1920 ] && echo story || echo post)
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
DIR=${0:A:h}
N=$(grep -c -E '<section (data-needs="[^"]*" )?class="card"' "$DIR/cards/index.html")
mkdir -p "$DIR/out/$F"
for i in $(seq 1 $N); do
  "$CHROME" --headless=new --use-angle=swiftshader --enable-unsafe-swiftshader --hide-scrollbars --force-device-scale-factor=1 \
    --window-size=1080,$H --virtual-time-budget=6000 \
    --screenshot="$DIR/out/$F/$(printf %02d $i).png" "$BASE/cards/index.html?format=$F#$i" >/dev/null 2>&1
done
ls "$DIR/out/$F"
