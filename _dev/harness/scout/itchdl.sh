#!/bin/bash
# usage: itchdl.sh <game-url> <upload-name-substring> <outfile>
# Free / name-your-own-price itch.io download without login: the "No thanks, just take me to the downloads" flow.
GAME="$1"; NAME="$2"; OUT="$3"
JAR=$(mktemp)
UA="Mozilla/5.0"
HTML=$(curl -sL -A "$UA" -c "$JAR" -b "$JAR" "$GAME")
CSRF=$(echo "$HTML" | grep -o 'name="csrf_token" value="[^"]*"' | head -1 | sed 's/.*value="//;s/"$//')
RESP=$(curl -sL -A "$UA" -c "$JAR" -b "$JAR" -X POST --data-urlencode "csrf_token=$CSRF" "$GAME/download_url")
echo "download_url resp: $RESP" >&2
DLPAGE=$(echo "$RESP" | grep -o '"url":"[^"]*"' | sed 's/"url":"//;s/"$//;s#\/#/#g')
PAGE=$(curl -sL -A "$UA" -c "$JAR" -b "$JAR" "$DLPAGE")
CSRF2=$(echo "$PAGE" | grep -o 'name="csrf_token" value="[^"]*"' | head -1 | sed 's/.*value="//;s/"$//')
# find upload id whose block contains the name
echo "$PAGE" | tr '\n' ' ' | grep -o '<div class="upload"[^>]*>.\{0,1500\}' | grep -F "$NAME" | head -1 > /tmp/blk.txt
UID_=$(grep -o 'data-upload_id="[0-9]*"' /tmp/blk.txt | head -1 | grep -o '[0-9]*')
echo "upload id: $UID_" >&2
KEY=$(echo "$DLPAGE" | sed 's#.*/download/##')
R2=$(curl -sL -A "$UA" -c "$JAR" -b "$JAR" -X POST --data-urlencode "csrf_token=$CSRF2" "$GAME/file/$UID_?source=view_game&as_props=1&after_download_lightbox=true&key=$KEY")
echo "file resp: $R2" >&2
URL=$(echo "$R2" | grep -o '"url":"[^"]*"' | sed 's/"url":"//;s/"$//;s#\/#/#g')
echo "final url host: $(echo "$URL" | sed 's#^\(https://[^/]*\)/.*#\1#')" >&2
curl -sL -A "$UA" --max-filesize 157286400 -o "$OUT" "$URL"
ls -l "$OUT" >&2
rm -f "$JAR"
