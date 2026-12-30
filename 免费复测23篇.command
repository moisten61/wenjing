#!/bin/zsh
cd "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
echo "将 Meta Bench 的 23 篇原文交给 Particle-1 免费线路重新评审。已完成的请求会从同一批次的记录中读取。"
node run.cjs --retest "免费复测"
read -r "?按回车关闭。"
