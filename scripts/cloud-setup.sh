#!/bin/bash
# Installs the two tools that ./scripts/verify needs and a Claude Code cloud machine doesn't have:
# Node 26 and Java 25. It skips whatever is already there, and it is for cloud machines only, because
# it installs system packages.
# scripts/check.sh runs it in every cloud session. The cloud environment's setup script runs it too,
# before a session starts, so the tools are saved with the environment and are there from the start.
set -euo pipefail

node_version=26 # the same as .nvmrc, which this script can't read when it runs before the repo is cloned
java_version=25 # the same as in .github/workflows/ci.yml

has_node() { [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null)" = "$node_version" ]; }
has_java() { [[ "$(java -version 2>&1)" =~ version\ \"${java_version}[.\"] ]]; }

if ! has_node; then
  echo "cloud-setup: installing Node $node_version"
  tmp=$(mktemp -d)
  url="https://nodejs.org/dist/latest-v$node_version.x"
  curl -fsSL --retry 3 -o "$tmp/SHASUMS256.txt" "$url/SHASUMS256.txt"
  file=$(awk '$2 ~ /linux-x64\.tar\.xz$/ {print $2}' "$tmp/SHASUMS256.txt")
  curl -fsSL --retry 3 -o "$tmp/$file" "$url/$file"
  (cd "$tmp" && sha256sum --check --ignore-missing --quiet SHASUMS256.txt)
  mkdir -p "/opt/node$node_version" ~/.local/bin
  tar -xJf "$tmp/$file" -C "/opt/node$node_version" --strip-components=1
  # The machine's own Node 22 is on PATH too. ~/.local/bin comes before it.
  ln -sf "/opt/node$node_version/bin/"{node,npm,npx} ~/.local/bin/
  rm -r "$tmp"
  hash -r
fi

if ! has_java; then
  echo "cloud-setup: installing Java $java_version"
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends "openjdk-$java_version-jre-headless" >/dev/null
fi

has_node || { echo "cloud-setup: Node $node_version is installed, but 'node' is still $(node -v)." >&2; exit 1; }
has_java || { echo "cloud-setup: Java $java_version is installed, but 'java' is still another version." >&2; exit 1; }
