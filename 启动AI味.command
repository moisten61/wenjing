#!/bin/zsh
cd "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
node run.cjs --open
if [[ $? -ne 0 ]]; then read -r "?启动失败，按回车退出。"; fi
