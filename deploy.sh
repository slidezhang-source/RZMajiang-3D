#!/usr/bin/env bash

set -Eeuo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMMAND="${1:-deploy}"
ENV_FILE="${MAHJONG_3D_ENV_FILE:-$PROJECT_DIR/.env.local}"

if [[ -f "$ENV_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
fi

RUNTIME_DIR="${MAHJONG_3D_RUNTIME_DIR:-$PROJECT_DIR/.runtime}"
LOG_DIR="$RUNTIME_DIR/logs"
WEB_PID_FILE="$RUNTIME_DIR/web.pid"
WEB_LOG="$LOG_DIR/web.log"
ONLINE_PID_FILE="$RUNTIME_DIR/online.pid"
ONLINE_LOG="$LOG_DIR/online.log"

WEB_HOST="${MAHJONG_3D_HOST:-0.0.0.0}"
WEB_PORT="${MAHJONG_3D_PORT:-5993}"
ONLINE_HOST="${MAHJONG_ONLINE_HOST:-127.0.0.1}"
ONLINE_PORT="${MAHJONG_ONLINE_PORT:-8788}"
START_ONLINE_SERVER="${MAHJONG_START_ONLINE_SERVER:-1}"
ONLINE_TARGET="${MAHJONG_ONLINE_CLIENT_TARGET:-http://127.0.0.1:${ONLINE_PORT}}"
AGENT_TARGET="${MAHJONG_AGENT_CLIENT_TARGET:-http://127.0.0.1:8787}"

info() {
  printf '[3D麻将部署] %s\n' "$*"
}

fail() {
  printf '[3D麻将部署] 错误：%s\n' "$*" >&2
  exit 1
}

require_command() {
  command -v "$1" >/dev/null 2>&1 || fail "未找到 $1，请先安装。"
}

check_prerequisites() {
  require_command node
  require_command npm
  require_command curl
  require_command git

  local node_major
  node_major="$(node -p "Number(process.versions.node.split('.')[0])")"
  if (( node_major < 18 )); then
    fail "Node.js 版本过低（当前 $(node --version)），请安装 Node.js 18 或更高版本。"
  fi
}

read_pid() {
  local pid_file="$1"
  if [[ ! -f "$pid_file" ]]; then
    return 1
  fi

  local pid
  pid="$(tr -dc '0-9' < "$pid_file")"
  if [[ -z "$pid" ]]; then
    return 1
  fi
  printf '%s' "$pid"
}

is_running() {
  local pid_file="$1"
  local pid
  pid="$(read_pid "$pid_file")" || return 1
  kill -0 "$pid" >/dev/null 2>&1
}

get_build_commit() {
  git -C "$PROJECT_DIR" rev-parse --short HEAD 2>/dev/null || printf 'unknown'
}

install_dependencies() {
  info "安装项目与 RZMajiang 依赖（并同步牌图/语音资源）…"
  if [[ -f "$PROJECT_DIR/package-lock.json" ]]; then
    (cd "$PROJECT_DIR" && (npm ci --no-audit --no-fund || npm install --no-audit --no-fund))
  else
    (cd "$PROJECT_DIR" && npm install --no-audit --no-fund)
  fi
  # 确保 postinstall 资源同步执行（兼容部分环境默认忽略 scripts）
  (cd "$PROJECT_DIR" && node scripts/sync-rz-assets.mjs)
}

build_application() {
  check_prerequisites
  if [[ ! -f "$PROJECT_DIR/public/tiles/mahjong_tiles/back.png" ]]; then
    (cd "$PROJECT_DIR" && node scripts/sync-rz-assets.mjs)
  fi
  info "执行 TypeScript 类型检查、3D 前端生产构建与联机服务端打包…"
  (cd "$PROJECT_DIR" && npm run build)
}

assert_build_freshness() {
  local stale_source
  stale_source="$(find "$PROJECT_DIR/src" -type f -newer "$PROJECT_DIR/dist/index.html" -print -quit 2>/dev/null || true)"
  if [[ -n "$stale_source" ]]; then
    fail "构建产物已过期（源码更新：${stale_source#$PROJECT_DIR/}），请运行 ./deploy.sh restart 或 ./deploy.sh deploy。"
  fi

  local cfg
  for cfg in "$PROJECT_DIR/package.json" "$PROJECT_DIR/tsconfig.json" "$PROJECT_DIR/vite.config.ts" "$PROJECT_DIR/scripts/build-online-server.mjs"; do
    if [[ -f "$cfg" && "$cfg" -nt "$PROJECT_DIR/dist/index.html" ]]; then
      fail "构建配置已更新（${cfg#$PROJECT_DIR/}），请运行 ./deploy.sh restart 或 ./deploy.sh deploy。"
    fi
  done
}

show_port_owner() {
  local port="$1"
  if command -v lsof >/dev/null 2>&1; then
    lsof -nP -iTCP:"$port" -sTCP:LISTEN 2>/dev/null || true
  elif command -v ss >/dev/null 2>&1; then
    ss -ltnp "sport = :$port" 2>/dev/null || true
  elif command -v fuser >/dev/null 2>&1; then
    fuser -v "$port/tcp" 2>/dev/null || true
  fi
}

assert_port_available() {
  local name="$1"
  local host="$2"
  local port="$3"

  if node -e '
    const net = require("node:net");
    const host = process.argv[1];
    const port = Number(process.argv[2]);
    const server = net.createServer();
    server.once("error", error => {
      console.error(error.code === "EADDRINUSE" ? "端口已被占用" : error.message);
      process.exit(1);
    });
    server.listen({ host, port, exclusive: true }, () => server.close());
  ' "$host" "$port"; then
    return 0
  fi

  info "$name 无法启动：${host}:${port} 已被其他进程占用。"
  show_port_owner "$port"
  info "请停止上面显示的旧进程；Linux 可执行：sudo fuser -k ${port}/tcp"
  return 1
}

wait_for_http() {
  local name="$1"
  local url="$2"
  local pid_file="$3"
  local log_file="$4"
  local attempts=30

  while (( attempts > 0 )); do
    if ! is_running "$pid_file"; then
      info "$name 启动失败，最近日志如下："
      tail -n 40 "$log_file" 2>/dev/null || true
      return 1
    fi
    if curl --silent --fail --max-time 2 "$url" >/dev/null 2>&1; then
      return 0
    fi
    attempts=$((attempts - 1))
    sleep 1
  done

  info "$name 健康检查超时，最近日志如下："
  tail -n 40 "$log_file" 2>/dev/null || true
  return 1
}

assert_web_runtime() {
  local url="$1"
  local expected_commit="$2"
  local health

  if ! health="$(curl --silent --fail --max-time 5 "$url")"; then
    info "无法读取健康检查接口：$url"
    return 1
  fi

  node -e '
    const health = JSON.parse(process.argv[1]);
    const expectedCommit = process.argv[2];
    if (health.service !== "rzmajiang-3d") {
      throw new Error(`目标端口运行的不是 rzmajiang-3d（service=${health.service ?? "缺失"}）`);
    }
    if (expectedCommit !== "unknown" && health.buildCommit !== expectedCommit) {
      throw new Error(`运行版本 ${health.buildCommit ?? "unknown"} 与当前构建 ${expectedCommit} 不一致`);
    }
  ' "$health" "$expected_commit"
}

stop_process() {
  local name="$1"
  local pid_file="$2"
  local pid

  pid="$(read_pid "$pid_file")" || {
    rm -f "$pid_file"
    return
  }

  if ! kill -0 "$pid" >/dev/null 2>&1; then
    rm -f "$pid_file"
    return
  fi

  info "停止 ${name}（PID ${pid}）…"
  kill "$pid" >/dev/null 2>&1 || true

  local attempts=10
  while kill -0 "$pid" >/dev/null 2>&1 && (( attempts > 0 )); do
    attempts=$((attempts - 1))
    sleep 1
  done

  if kill -0 "$pid" >/dev/null 2>&1; then
    kill -9 "$pid" >/dev/null 2>&1 || true
  fi
  rm -f "$pid_file"
}

assert_online_runtime() {
  local name="$1"
  local url="$2"
  local expected_commit="$3"
  local expected_pid="${4:-}"
  local health

  if ! health="$(curl --silent --fail --max-time 5 "$url")"; then
    info "$name 无法读取健康检查接口：$url"
    return 1
  fi

  node -e '
    const health = JSON.parse(process.argv[1]);
    const expectedCommit = process.argv[2];
    const expectedPid = process.argv[3];
    if (health.service !== "rzmajiang-online") {
      throw new Error(`目标端口运行的不是 rzmajiang-online（service=${health.service ?? "缺失"}）`);
    }
    if (health.protocolVersion !== 2 || !Array.isArray(health.supportedCommands) || !health.supportedCommands.includes("add_bot")) {
      throw new Error("联机服务端协议版本或命令集不兼容（需要 protocolVersion=2）");
    }
    if (expectedCommit !== "unknown" && health.buildCommit !== expectedCommit) {
      throw new Error(`联机服务运行版本 ${health.buildCommit ?? "unknown"} 与当前构建 ${expectedCommit} 不一致`);
    }
    if (expectedPid && Number(health.pid) !== Number(expectedPid)) {
      throw new Error(`联机服务 PID ${health.pid ?? "unknown"} 与当前启动进程 ${expectedPid} 不一致`);
    }
  ' "$health" "$expected_commit" "$expected_pid"
}

stop_application() {
  stop_process "3D Web 服务" "$WEB_PID_FILE"
  stop_process "联机 WebSocket 服务" "$ONLINE_PID_FILE"
  info "服务已停止。"
}

start_application() {
  check_prerequisites

  [[ -f "$PROJECT_DIR/dist/index.html" ]] || fail "前端尚未构建，请先运行 ./deploy.sh deploy 或 ./deploy.sh build。"
  [[ -f "$PROJECT_DIR/dist-server/online-server.mjs" ]] || fail "联机服务端尚未构建，请先运行 ./deploy.sh deploy 或 ./deploy.sh build。"
  [[ -f "$PROJECT_DIR/dist/tiles/mahjong_tiles/back.png" ]] || fail "dist 牌图资源缺失，请先运行 ./deploy.sh build。"
  [[ -x "$PROJECT_DIR/node_modules/.bin/vite" ]] || fail "依赖未安装，请先运行 ./deploy.sh deploy。"
  assert_build_freshness

  local build_commit
  build_commit="$(get_build_commit)"

  mkdir -p "$LOG_DIR"
  touch "$WEB_LOG" "$ONLINE_LOG"

  if is_running "$WEB_PID_FILE" || is_running "$ONLINE_PID_FILE"; then
    fail "服务已经在运行，请使用 ./deploy.sh restart。"
  fi

  local online_pid=""
  if [[ "$START_ONLINE_SERVER" == "1" ]]; then
    assert_port_available "联机 WebSocket 服务" "$ONLINE_HOST" "$ONLINE_PORT" || \
      fail "端口 ${ONLINE_PORT} 被其他残留进程占用。"

    info "启动联机 WebSocket 服务（${ONLINE_HOST}:${ONLINE_PORT}）…"
    (
      cd "$PROJECT_DIR"
      MAHJONG_ONLINE_HOST="$ONLINE_HOST" \
      MAHJONG_ONLINE_PORT="$ONLINE_PORT" \
      MAHJONG_BUILD_COMMIT="$build_commit" \
      nohup node dist-server/online-server.mjs >>"$ONLINE_LOG" 2>&1 </dev/null &
      printf '%s\n' "$!" >"$ONLINE_PID_FILE"
    )

    if ! wait_for_http "联机 WebSocket 服务" "http://127.0.0.1:$ONLINE_PORT/health" "$ONLINE_PID_FILE" "$ONLINE_LOG"; then
      stop_application
      fail "联机 WebSocket 服务未能正常启动。"
    fi

    online_pid="$(read_pid "$ONLINE_PID_FILE")" || fail "无法读取联机服务 PID。"
    if ! assert_online_runtime "联机 WebSocket 服务" "http://127.0.0.1:$ONLINE_PORT/health" "$build_commit" "$online_pid"; then
      stop_application
      fail "联机服务健康检查校验失败。"
    fi
  fi

  assert_port_available "3D Web 服务" "$WEB_HOST" "$WEB_PORT" || \
    fail "端口 ${WEB_PORT} 被其他残留进程占用。"

  info "启动 3D Web 服务（${WEB_HOST}:${WEB_PORT}）…"
  (
    cd "$PROJECT_DIR"
    MAHJONG_BUILD_COMMIT="$build_commit" \
    MAHJONG_AGENT_CLIENT_TARGET="$AGENT_TARGET" \
    MAHJONG_ONLINE_CLIENT_TARGET="$ONLINE_TARGET" \
    nohup ./node_modules/.bin/vite preview \
      --host "$WEB_HOST" \
      --port "$WEB_PORT" \
      --strictPort >>"$WEB_LOG" 2>&1 </dev/null &
    printf '%s\n' "$!" >"$WEB_PID_FILE"
  )

  if ! wait_for_http "3D Web 服务" "http://127.0.0.1:$WEB_PORT/health" "$WEB_PID_FILE" "$WEB_LOG"; then
    stop_application
    fail "3D Web 服务未能正常启动。"
  fi

  if ! assert_web_runtime "http://127.0.0.1:$WEB_PORT/health" "$build_commit"; then
    stop_application
    fail "健康检查身份或构建版本校验失败。"
  fi

  if ! assert_online_runtime "Web /game-ws 代理" "http://127.0.0.1:$WEB_PORT/game-ws" "$build_commit" "$online_pid"; then
    stop_application
    fail "前端 /game-ws 代理未能连通联机服务，请检查 MAHJONG_ONLINE_CLIENT_TARGET。"
  fi

  if ! curl --silent --fail --max-time 3 "http://127.0.0.1:$WEB_PORT/tiles/mahjong_tiles/back.png" >/dev/null; then
    stop_application
    fail "服务已启动，但麻将牌面静态贴图不可访问。"
  fi

  info "部署成功！（commit: ${build_commit}，Web PID: $(read_pid "$WEB_PID_FILE")${online_pid:+，Online PID: $online_pid}）"
  info "本机访问：http://127.0.0.1:${WEB_PORT}"
  info "公网/局域网：http://<服务器IP>:${WEB_PORT}（前端已内置 /game-ws 代理，仅需开放 ${WEB_PORT} 端口）"
  info "常用命令：./deploy.sh status | ./deploy.sh logs | ./deploy.sh restart | ./deploy.sh stop"
}

print_status() {
  local ok=0
  if [[ "$START_ONLINE_SERVER" == "1" ]]; then
    if is_running "$ONLINE_PID_FILE"; then
      info "联机 WebSocket 服务：运行中（PID $(read_pid "$ONLINE_PID_FILE")，监听 ${ONLINE_HOST}:${ONLINE_PORT}）"
      curl --silent --max-time 2 "http://127.0.0.1:$ONLINE_PORT/health" && printf '\n' || true
    else
      info "联机 WebSocket 服务：未运行"
      ok=1
    fi
  fi

  if is_running "$WEB_PID_FILE"; then
    info "3D Web 服务：运行中（PID $(read_pid "$WEB_PID_FILE")，监听 ${WEB_HOST}:${WEB_PORT}）"
    curl --silent --max-time 2 "http://127.0.0.1:$WEB_PORT/health" && printf '\n' || true
  else
    info "3D Web 服务：未运行"
    ok=1
  fi
  return "$ok"
}

show_logs() {
  mkdir -p "$LOG_DIR"
  touch "$WEB_LOG" "$ONLINE_LOG"
  info "持续查看日志（$WEB_LOG, $ONLINE_LOG），按 Ctrl+C 退出。"
  tail -n 80 -f "$WEB_LOG" "$ONLINE_LOG"
}

show_help() {
  cat <<'EOF'
用法：./deploy.sh [命令]

  deploy   安装依赖、构建前后端并重启服务到 5993/8788 端口（默认，一键部署）
  restart  重新构建并重启服务
  update   拉取最新代码 + 更新上游 RZMajiang 引擎依赖后重新构建并重启
  build    仅构建 3D 前端与联机服务端产物
  start    直接启动已构建的服务
  stop     停止后台服务
  status   查看运行状态与健康检查结果
  logs     持续查看运行日志
  help     显示本帮助

可选环境变量（也可写入 .env.local）：
  MAHJONG_3D_HOST=0.0.0.0
  MAHJONG_3D_PORT=5993
  MAHJONG_ONLINE_HOST=127.0.0.1
  MAHJONG_ONLINE_PORT=8788
  MAHJONG_START_ONLINE_SERVER=1
  MAHJONG_ONLINE_CLIENT_TARGET=http://127.0.0.1:8788
  MAHJONG_AGENT_CLIENT_TARGET=http://127.0.0.1:8787
EOF
}

case "$COMMAND" in
  deploy)
    check_prerequisites
    install_dependencies
    build_application
    stop_application
    start_application
    ;;
  restart)
    build_application
    stop_application
    start_application
    ;;
  update)
    check_prerequisites
    info "拉取最新 3D 前端代码与上游 RZMajiang 依赖…"
    (cd "$PROJECT_DIR" && git pull --ff-only && npm update rzmajiang && node scripts/sync-rz-assets.mjs)
    build_application
    stop_application
    start_application
    ;;
  build)
    build_application
    ;;
  start)
    start_application
    ;;
  stop)
    stop_application
    ;;
  status)
    print_status
    ;;
  logs)
    show_logs
    ;;
  help|-h|--help)
    show_help
    ;;
  *)
    show_help
    fail "不支持的命令：$COMMAND"
    ;;
esac
