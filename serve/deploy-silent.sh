#!/bin/bash
# Deploy the Home 3D viewer to Silent as the user service home-3d.service.
# Usage: serve/deploy-silent.sh [ssh-host]   (run from the repository root, default host: silent)
# Rollback: ssh <host> 'systemctl --user disable --now home-3d.service; rm ~/.config/systemd/user/home-3d.service; systemctl --user daemon-reload; rm -rf ~/apps/home-3d'
set -euo pipefail
host="${1:-silent}"
cd "$(dirname "$0")/.."
revision="$(git rev-parse --short HEAD)$(git diff --quiet HEAD -- . || echo -dirty)"
site_files=(index.html config.js favicon.ico manifest.json src jsm libs 3d_models/home.gltf 3d_models/configurator.gltf)
tar -czf - "${site_files[@]}" | ssh "$host" "set -e
  rm -rf ~/apps/home-3d/site.new && mkdir -p ~/apps/home-3d/site.new ~/apps/home-3d/serve ~/.config/systemd/user
  tar -xzf - -C ~/apps/home-3d/site.new
  echo '$revision' > ~/apps/home-3d/site.new/REVISION
  rm -rf ~/apps/home-3d/site.old
  if [ -d ~/apps/home-3d/site ]; then mv ~/apps/home-3d/site ~/apps/home-3d/site.old; fi
  mv ~/apps/home-3d/site.new ~/apps/home-3d/site"
scp -q serve/home3d_server.py "$host":apps/home-3d/serve/home3d_server.py
scp -q serve/home-3d.service "$host":.config/systemd/user/home-3d.service
ssh "$host" "systemctl --user daemon-reload && systemctl --user enable home-3d.service >/dev/null 2>&1 && systemctl --user restart home-3d.service && sleep 1 && systemctl --user --no-pager --lines=3 status home-3d.service"
echo "Deployed $revision to $host"
