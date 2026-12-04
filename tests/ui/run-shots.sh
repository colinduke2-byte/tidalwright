#!/bin/bash
# usage: tests/ui/run-shots.sh <before|after>   (each browser run is separate; one retry if the page crashes)
cd "$(dirname "$0")/../.."
for spec in "1280 bag" "1280 journal creatures stars" "1280 journal wrecks rewards" "390 bag" "390 journal creatures stars" "390 journal wrecks rewards"; do
  for try in 1 2; do node --import ./tests/zone/on-index.mjs tests/ui/shots.mjs "$1" $spec && break; echo "retry $spec"; done
done
echo ALLDONE
