# MacBook 서버 운영

집에 두는 MacBook Pro를 상시 서버로 쓰고, [Tailscale Funnel](https://tailscale.com/kb/1311/tailscale-funnel)의 공개 HTTPS 주소로 휴대폰과 아무 PC에서 접속한다. 앱은 `127.0.0.1:3000`에만 바인딩하고, Funnel이 HTTPS를 받아 앱으로 전달한다. 공유기 포트는 열지 않는다.

Mac에서 Claude Code로 작업한다면 이 문서를 위에서부터 차례대로 진행하게 한다. 각 단계는 확인 명령으로 끝난다.

경로 예시는 다음과 같다. 다르게 쓰려면 아래 변수만 바꾼다.

```bash
export HARU_APP="$HOME/haru"                  # 저장소
export HARU_DB="$HOME/haru-data/planner.sqlite" # 이전 원본 경로. 실제 데이터는 이 경로 + .v2 폴더
export HARU_BACKUPS="$HOME/haru-backups"
```

## 1. 준비

1. Node.js는 `.nvmrc`의 버전(24.22.3)을 쓴다. nvm이 없으면 [nvm 설치](https://github.com/nvm-sh/nvm#installing-and-updating) 후 실행한다.

   ```bash
   cd "$HARU_APP" && nvm install && nvm alias default "$(cat .nvmrc)" && node -v
   ```

2. 저장소가 없으면 `git clone git@github.com:augLee/onedaymoara.git "$HARU_APP"`로 받는다. 이미 있으면 `git pull`.
3. `npm ci` 후 `npm run typecheck && npm run build && npm test`가 통과하는지 확인한다.

## 2. 기존 서버 정리와 백업

이미 이 Mac에서 하루모아를 실행 중이었다면 먼저 백업한다. 백업 전에는 기존 서버를 종료한다(`Control + C` 또는 4단계의 `launchctl bootout`).

```bash
OLD_DB="$HARU_APP/data/planner.sqlite"   # 기존 PLANNER_DB_PATH. .env.local에서 확인한다.
mkdir -p "$HARU_BACKUPS/manual-$(date +%Y%m%d)" && cp -R "$OLD_DB"* "$HARU_BACKUPS/manual-$(date +%Y%m%d)/"
ls -la "$HARU_BACKUPS/manual-$(date +%Y%m%d)"
```

`planner.sqlite`, 있으면 `-wal`, `-shm`, `.v2` 폴더가 모두 복사됐는지 본다. 이후 단계에서 문제가 생기면 이 복사본으로 되돌린다.

기존 데이터를 새 위치(`$HARU_DB`)로 옮기려면 서버가 꺼진 상태에서 같은 이름으로 복사한다.

```bash
mkdir -p "$(dirname "$HARU_DB")" && chmod 700 "$(dirname "$HARU_DB")"
cp -R "$OLD_DB"* "$(dirname "$HARU_DB")/"
```

### 이전 리허설 (기존 원본만 있고 .v2가 없는 경우)

운영 경로를 건드리기 전에 복사본으로 최초 등록을 시험한다.

```bash
REHEARSAL=/tmp/haru-rehearsal && rm -rf "$REHEARSAL" && mkdir -p "$REHEARSAL"
cp "$HARU_BACKUPS/manual-$(date +%Y%m%d)/planner.sqlite"* "$REHEARSAL/"
npm run build
PLANNER_DB_PATH="$REHEARSAL/planner.sqlite" HARU_SETUP_CODE="$(node -p "'r'.repeat(40)")" npx next start --hostname 127.0.0.1 --port 3001
```

브라우저에서 http://127.0.0.1:3001 → 최초 소유자 등록(설정 코드 `rrrr…` 40자). 그다음 다른 터미널에서 건수를 비교한다. 네 줄의 두 숫자가 같아야 한다.

```bash
for t in events tasks notes journals; do
  echo "$t: $(sqlite3 /tmp/haru-rehearsal/planner.sqlite "SELECT COUNT(*) FROM $t") → $(sqlite3 /tmp/haru-rehearsal/planner.sqlite.v2/owner/1.sqlite "SELECT COUNT(*) FROM $t")"
done
```

확인 후 3001 서버를 끄고 `rm -rf /tmp/haru-rehearsal`.

## 3. 환경 변수

`$HARU_APP/.env.local`을 만든다. Git에 들어가지 않는다.

```bash
cat > "$HARU_APP/.env.local" <<EOF
PLANNER_DB_PATH=$HARU_DB
HARU_SETUP_CODE=$(node -p "require('node:crypto').randomBytes(32).toString('hex')")
EOF
chmod 600 "$HARU_APP/.env.local"
```

`HARU_SETUP_CODE`는 최초 소유자 등록에만 쓰고, 등록이 끝나면 6단계에서 지운다. 이미 등록된 설치(.v2 폴더에 계정이 있음)라면 이 줄은 넣지 않는다.

## 4. 자동 실행 (launchd)

로그인하면 앱이 켜지고, 꺼지면 다시 켜지도록 LaunchAgent로 등록한다.

```bash
cd "$HARU_APP" && npm run build
NODE_BIN="$(command -v node)"
cat > ~/Library/LaunchAgents/com.harumoa.app.plist <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.harumoa.app</string>
  <key>WorkingDirectory</key><string>$HARU_APP</string>
  <key>ProgramArguments</key><array>
    <string>$NODE_BIN</string><string>node_modules/next/dist/bin/next</string>
    <string>start</string><string>--hostname</string><string>127.0.0.1</string><string>--port</string><string>3000</string>
  </array>
  <key>EnvironmentVariables</key><dict><key>NODE_ENV</key><string>production</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/harumoa.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/harumoa.log</string>
</dict></plist>
EOF
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.harumoa.app.plist
sleep 5 && curl -sI http://127.0.0.1:3000 | head -1
```

`HTTP/1.1 200 OK`가 나오면 된다. 자주 쓰는 명령:

| 작업 | 명령 |
|---|---|
| 재시작 | `launchctl kickstart -k gui/$(id -u)/com.harumoa.app` |
| 중지 | `launchctl bootout gui/$(id -u)/com.harumoa.app` |
| 로그 | `tail -f ~/Library/Logs/harumoa.log` |

Node 버전을 바꾸면 `NODE_BIN` 경로가 달라지므로 plist를 다시 만들고 `bootout` 후 `bootstrap`한다.

## 5. 잠자기와 전원

```bash
sudo pmset -c sleep 0 disksleep 0 displaysleep 10   # 전원 연결 중에는 잠들지 않음(화면만 꺼짐)
pmset -g | grep -E " sleep|disksleep|displaysleep"
```

- **덮개는 열어 둔다.** Apple Silicon MacBook은 외부 모니터 없이 덮개를 닫으면 잠든다.
- **배터리:** 시스템 설정 → 배터리 → "배터리 충전 최적화"를 켠다.
- **재부팅:** FileVault가 켜져 있으면 재부팅 후 한 번 로그인해야 앱이 시작된다. 시스템 설정 → 일반 → 소프트웨어 업데이트에서 macOS 업데이트 자동 설치를 끄고 직접 설치하면 예기치 않은 재부팅을 피할 수 있다.

## 6. 공개 전환 (Tailscale Funnel)

순서가 중요하다. **소유자 등록을 마친 뒤에** 공개한다.

1. Mac 브라우저에서 http://127.0.0.1:3000 → 최초 소유자 등록(설정 코드는 `.env.local`의 값). 이미 등록된 설치면 로그인만 확인한다.
2. `.env.local`에서 `HARU_SETUP_CODE` 줄을 지우고 재시작한다.

   ```bash
   sed -i '' '/^HARU_SETUP_CODE=/d' "$HARU_APP/.env.local" && launchctl kickstart -k gui/$(id -u)/com.harumoa.app
   ```

3. 기존 Serve 설정이 있으면 정리하고 Funnel을 켠다. HTTPS 인증서나 Funnel 권한 안내가 나오면 출력된 링크에서 허용한다. `--bg`라서 재부팅 후에도 유지된다.

   ```bash
   tailscale serve reset
   tailscale funnel --bg http://127.0.0.1:3000
   tailscale funnel status
   ```

   Mac 앱만 설치해 `tailscale` 명령이 없으면 `/Applications/Tailscale.app/Contents/MacOS/Tailscale`을 대신 쓴다.

4. 휴대폰에서 **Wi-Fi를 끄고 LTE로** `tailscale funnel status`에 나온 `https://….ts.net` 주소를 연다. Tailscale 앱이 없는 PC에서도 열어 본다.
5. 공개 주소에 스모크 테스트를 실행한다(Mac에서 처음 한 번 `npx playwright install --with-deps chromium`).

   ```bash
   E2E_BASE_URL=https://….ts.net npm run test:e2e
   ```

6. **로그인 시도 제한이 실제 접속자 주소로 동작하는지 확인한다.** 휴대폰(LTE)에서 틀린 비밀번호로 한 번 로그인한 뒤:

   ```bash
   sqlite3 "$HARU_DB.v2/accounts.sqlite" "SELECT key FROM login_failures ORDER BY time DESC LIMIT 3"
   ```

   `client:` 뒤가 휴대폰의 공인 IP면 정상이다. `client:127.0.0.1`이면 Funnel이 접속자 주소를 넘기지 않는 것이므로 주소별 제한은 모든 접속자에게 하나로 적용된다(이름별 5회 제한은 그대로 동작). 결과를 `docs/decisions.md`에 기록한다.

공개를 멈추려면 `tailscale funnel reset`. 공개 주소는 아무나 열 수 있으므로 두 계정 모두 길고 고유한 비밀번호를 쓴다.

## 7. 자동 백업

매일 03:00에 `scripts/backup.mjs`로 백업하고 최근 14개를 남긴다. 앱이 실행 중이어도 안전하다.

```bash
mkdir -p "$HARU_BACKUPS" && chmod 700 "$HARU_BACKUPS"
NODE_BIN="$(command -v node)"
cat > ~/Library/LaunchAgents/com.harumoa.backup.plist <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.harumoa.backup</string>
  <key>WorkingDirectory</key><string>$HARU_APP</string>
  <key>ProgramArguments</key><array>
    <string>$NODE_BIN</string><string>scripts/backup.mjs</string><string>$HARU_BACKUPS</string><string>14</string>
  </array>
  <key>EnvironmentVariables</key><dict><key>PLANNER_DB_PATH</key><string>$HARU_DB</string></dict>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>3</integer><key>Minute</key><integer>0</integer></dict>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/harumoa-backup.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/harumoa-backup.log</string>
</dict></plist>
EOF
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.harumoa.backup.plist
launchctl kickstart gui/$(id -u)/com.harumoa.backup && sleep 3 && tail -5 ~/Library/Logs/harumoa-backup.log
```

`N개 파일을 …에 백업했습니다.`가 나오면 된다. Mac 자체가 고장 날 때를 대비해 `$HARU_BACKUPS`를 외장 디스크나 본인 iCloud Drive 등 Mac 밖으로도 주기적으로 복사한다. 백업에는 개인 기록이 들어 있으므로 공유 폴더에 두지 않는다.

복구는 `docs/architecture.md`의 "이전 및 복구 순서"를 따른다. 백업 폴더 하나가 `.v2` 폴더 하나와 같은 구조다.

## 8. 업데이트 배포

```bash
cd "$HARU_APP" && git pull && npm ci && npm run typecheck && npm run build && npm test \
  && launchctl kickstart -k gui/$(id -u)/com.harumoa.app
```

배포 후 `E2E_BASE_URL=https://….ts.net npm run test:e2e`로 공개 주소를 확인한다. DB 구조가 바뀌는 업데이트라면 배포 전에 `launchctl kickstart gui/$(id -u)/com.harumoa.backup`으로 백업을 먼저 만든다.
