#!/bin/bash
# Bấm đúp để mở Asset Board trên macOS. Mở project khác: ./Mo-Asset-Board.command <thư mục>
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null; then echo "Máy chưa có Node 24. Cài từ https://nodejs.org rồi bấm lại."; read -r -n 1; exit 1; fi
exec node mo-board.mjs "$@"
