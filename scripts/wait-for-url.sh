#!/usr/bin/env bash
# Used by action.yml. Waits until the URL answers, then returns 0 either way:
# the check itself reports a site that is still down.
# Usage: wait-for-url.sh <url> <max-seconds>
url="$1"; max="${2:-0}"
case "$url" in http://*|https://*) ;; *) url="https://$url" ;; esac
case "$max" in ''|*[!0-9]*) echo "::warning::wait-seconds must be a whole number, got '$max'. Not waiting."; exit 0 ;; esac
start=$(date +%s); code=000
while :; do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 -L "$url" || true)
  # 2xx/3xx is ready. 401/403 is a protected preview: it will not change by waiting.
  case "$code" in 2??|3??|401|403) echo "URL answers $code"; exit 0 ;; esac
  if [ $(( $(date +%s) - start )) -ge "$max" ]; then
    echo "::warning::$url still answers $code after ${max}s, checking anyway"
    exit 0
  fi
  echo "URL answers $code, waiting"
  sleep 5
done
