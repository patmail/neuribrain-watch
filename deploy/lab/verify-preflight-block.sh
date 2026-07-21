#!/usr/bin/env bash
set -euo pipefail

set +e
sudo /tmp/preflight-watch.sh --source /tmp/watch-apache --port 80 > /tmp/preflight-block.log
status=$?
set -e

cat /tmp/preflight-block.log
[[ $status -eq 2 ]]
grep -q 'point(s) bloquant(s)' /tmp/preflight-block.log
grep -q 'INSTALLATION IMPOSSIBLE' /tmp/preflight-block.log
printf 'PREFLIGHT_BLOCK_OK\n'
