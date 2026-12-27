#!/bin/sh
# Copy the static site into the nginx web root on boston and restart API if installed.
set -eu
cd "$(dirname "$0")/.."
sudo mkdir -p /var/www/tv
sudo cp -r site/. /var/www/tv/
sudo chown -R root:root /var/www/tv
sudo find /var/www/tv -type d -exec chmod 755 {} +
sudo find /var/www/tv -type f -exec chmod 644 {} +
echo "deployed to /var/www/tv"
if systemctl list-unit-files 3nd3r-tv-api.service >/dev/null 2>&1 && systemctl is-enabled 3nd3r-tv-api.service >/dev/null 2>&1; then
  sudo systemctl restart 3nd3r-tv-api.service
  echo "restarted 3nd3r-tv-api.service"
fi
