#!/usr/bin/env bash
set -e
echo "============================================"
echo "  Glitch Values (AMGV) - Starting Server"
echo "============================================"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed! Download Node.js 20+ from https://nodejs.org"
  exit 1
fi
if [ ! -d "node_modules" ]; then
  echo "Installing dependencies (first time only)..."
  npm install
fi
echo ""
echo "Open http://localhost:3000 in your browser!"
echo "Press Ctrl+C to stop the server."
echo ""
npm start
