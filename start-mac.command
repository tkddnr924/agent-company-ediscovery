#!/bin/bash
# 에이전트 사무실 실행 (macOS). Finder에서 더블클릭하거나 터미널에서 ./start-mac.command
cd "$(dirname "$0")" || exit 1

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js가 없어요. https://nodejs.org 에서 22.18 이상을 설치해 주세요."
  read -r -p "Enter를 누르면 닫혀요." _
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "처음 실행이라 패키지를 설치해요..."
  npm install || { read -r -p "설치에 실패했어요. Enter를 누르면 닫혀요." _; exit 1; }
fi

npm start
