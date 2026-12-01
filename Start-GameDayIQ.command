#!/bin/zsh
# Finder and Terminal can start the same checkout with its existing SQLite database.
set -eu
cd -P -- "${0:A:h}" || exit 1
if ! /bin/pwd -P >/dev/null || ! /bin/test -r server.js; then
  print -u2 'Allow this terminal app access to Documents in System Settings > Privacy & Security > Files & Folders, then reopen it.'
  exit 1
fi
if ! command -v node >/dev/null; then
  if [[ -r "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]]; then
    source "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
    nvm use 22
  fi
fi
if [[ ! -d node_modules ]]; then npm ci; fi
npm run build
exec node server.js
