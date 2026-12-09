#!/usr/bin/env bash
# WCW build script (mac/Linux)
# Run this from the upload/ directory.
# Bundles main.js and all imported ES modules into bundle.js.
set -e
cd "$(dirname "$0")"

echo "[WCW] Bundling main.js -> bundle.js ..."
npx --yes esbuild main.js --bundle --format=iife --outfile=bundle.js --log-level=info

echo "[WCW] Build OK. Drop index.html into a browser to play."
