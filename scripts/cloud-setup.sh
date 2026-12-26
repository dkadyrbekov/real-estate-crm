#!/bin/sh
# Поднимает проект с нуля в облачной сессии и в GitHub Actions: Node, Supabase CLI, пакеты, Docker, база, .env.local.
# Повторный запуск безопасен: сделанное пропускает. На Mac не нужен.
#   sh scripts/cloud-setup.sh        всё
#   sh scripts/cloud-setup.sh deps   только Node, CLI и пакеты (для setup script окружения: Docker там не работает)
set -e
cd "$(dirname "$0")/.."
[ "$(uname)" = Linux ] || { echo "Скрипт для облачной сессии (Linux). На Mac: npm ci и npm run db:start." >&2; exit 1; }

SUPABASE_VERSION=3.7.0
MAJOR=$(cat .nvmrc)
NODE_DIR="/opt/node$MAJOR"
BIN="$HOME/.local/bin"
mkdir -p "$BIN"
PATH="$BIN:$PATH"
export PATH

if [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null)" != "$MAJOR" ]; then
  if [ ! -x "$NODE_DIR/bin/node" ]; then
    echo "Ставлю Node $MAJOR"
    case "$(uname -m)" in x86_64) ARCH=x64 ;; aarch64) ARCH=arm64 ;; *) echo "Неизвестный процессор: $(uname -m)" >&2; exit 1 ;; esac
    URL="https://nodejs.org/dist/latest-v$MAJOR.x"
    TMP=$(mktemp -d)
    curl -fsSL "$URL/SHASUMS256.txt" -o "$TMP/sums"
    FILE=$(awk '{print $2}' "$TMP/sums" | grep "linux-$ARCH.tar.gz$")
    curl -fsSL "$URL/$FILE" -o "$TMP/$FILE"
    (cd "$TMP" && grep " $FILE\$" sums | sha256sum -c -)
    mkdir -p "$NODE_DIR"
    tar -xzf "$TMP/$FILE" -C "$NODE_DIR" --strip-components=1
    rm -rf "$TMP"
  fi
  for b in node npm npx; do ln -sf "$NODE_DIR/bin/$b" "$BIN/$b"; done
fi
echo "Node $(node -v)"

if [ "$(supabase --version 2>/dev/null)" != "$SUPABASE_VERSION" ]; then
  npm install -g --no-fund --no-audit "supabase@$SUPABASE_VERSION"
  if [ -x "$NODE_DIR/bin/supabase" ]; then ln -sf "$NODE_DIR/bin/supabase" "$BIN/supabase"; fi
fi
echo "Supabase CLI $(supabase --version)"

# npm ci сносит node_modules целиком, поэтому только когда lock-файл новее установленного.
if [ ! -f node_modules/.package-lock.json ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  npm ci --no-fund --no-audit
fi
if [ "$1" = deps ]; then exit 0; fi

if ! docker info >/dev/null 2>&1; then
  echo "Запускаю Docker"
  nohup dockerd >/tmp/dockerd.log 2>&1 &
  i=0
  until docker info >/dev/null 2>&1; do
    i=$((i + 1))
    [ "$i" -lt 60 ] || { echo "Docker не поднялся, лог: /tmp/dockerd.log" >&2; exit 1; }
    sleep 1
  done
fi
# Без служб, которыми не пользуются ни сайт, ни тесты: меньше образов качать. Нужна Studio: npm run db:stop && npm run db:start.
# Вывод в файл: CLI печатает ключи (локальные), в журнале они ни к чему.
# После перезапуска контейнера Docker поднимает старые службы сам, но не сразу: тогда только ждём.
i=0
while [ -n "$(docker ps -q -f name=supabase_db_kvartal)" ] && ! supabase status >/dev/null 2>&1 && [ "$i" -lt 30 ]; do
  i=$((i + 1))
  sleep 2
done
if ! supabase status >/dev/null 2>&1; then
  echo "Запускаю базу"
  supabase start -x studio,postgres-meta,edge-runtime,realtime,mailpit,imgproxy,logflare,vector >/tmp/supabase-start.log 2>&1 ||
    { tail -40 /tmp/supabase-start.log >&2; exit 1; }
fi

if [ ! -f .env.local ]; then
  supabase status -o json 2>/dev/null | node -e '
    const raw = require("node:fs").readFileSync(0, "utf8");
    const s = JSON.parse(raw.slice(raw.indexOf("{")));
    console.log(`NEXT_PUBLIC_SUPABASE_URL=${s.API_URL}
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${s.PUBLISHABLE_KEY}
SUPABASE_SECRET_KEY=${s.SECRET_KEY}`);' > .env.local.tmp
  mv .env.local.tmp .env.local
  echo "Создан .env.local (локальный стек)"
fi
echo "Готово"
