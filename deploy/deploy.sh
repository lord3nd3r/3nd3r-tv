#!/bin/sh
# Copy the static site into the nginx web root on boston.
set -eu
cd "$(dirname "$0")/.."
sudo mkdir -p /var/www/tv
sudo cp -r site/. /var/www/tv/
sudo chown -R root:root /var/www/tv
sudo find /var/www/tv -type d -exec chmod 755 {} +
sudo find /var/www/tv -type f -exec chmod 644 {} +
echo "deployed to /var/www/tv"
