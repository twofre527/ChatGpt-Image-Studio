#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB_DIR="$REPO_ROOT/web"
BACKEND_DIR="$REPO_ROOT/backend"

echo "🚀 Starting fast development mode..."

# 1. 检查前端依赖（仅在缺失时进行极简安装）
if [ ! -d "$WEB_DIR/node_modules" ]; then
  echo "📦 Installing frontend dependencies..."
  cd "$WEB_DIR" && npm install
fi

# 2. 启动前端监听 (后台执行)
echo "🔍 Watching frontend changes..."
cd "$WEB_DIR"
npm run build:watch > "$WEB_DIR/vite-watch.out.log" 2> "$WEB_DIR/vite-watch.err.log" &
WATCH_PID=$!

# 退出时自动关闭监听进程
trap 'kill $WATCH_PID 2>/dev/null || true' EXIT INT TERM

# 3. 启动后端
echo "⚙️  Starting backend..."
cd "$BACKEND_DIR"
mkdir -p static # 确保静态资源目录存在
go run .
