#!/usr/bin/env bash
# The Ubuntu runner also registers unrelated third-party apt feeds. Use only
# Ubuntu's signed archive for this dependency install, without editing sources.
set -euo pipefail
npm install --ignore-scripts --no-save --package-lock=false playwright@1.56.1
config=$(mktemp)
trap 'rm -f "$config"' EXIT
if [[ -s /etc/apt/sources.list.d/ubuntu.sources ]]; then
  archive=/etc/apt/sources.list.d/ubuntu.sources
else
  archive=/etc/apt/sources.list
  grep -Eq '^deb ' "$archive"
fi
printf 'Dir::Etc::sourcelist "%s";\nDir::Etc::sourceparts "-";\nAcquire::Retries "3";\n' "$archive" > "$config"
sudo env APT_CONFIG="$config" "$(command -v node)" node_modules/playwright/cli.js install-deps "$@"
node node_modules/playwright/cli.js install "$@"
