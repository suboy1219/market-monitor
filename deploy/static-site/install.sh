#!/usr/bin/env bash
set -euo pipefail

# Run only the reviewed deployment bundle, as root via the existing root-agent.
# No package installation, new daemon, CPG route, firewall change or service restart.
cd -- "$(dirname -- "$(readlink -f -- "$0")")"
[[ $EUID == 0 ]] || { echo 'Run through cpg-root-agent as root.'; exit 1; }
[[ ${1:-} == prepare || ${1:-} == publish ]] || { echo 'Usage: install.sh prepare|publish'; exit 1; }
MODE=$1
APP=/var/www/market-monitor
CONF=/etc/nginx/conf.d/market-monitor-s1219.conf
OWNCONF=/etc/nginx/market-monitor
PUBLIC_IP=47.75.127.139
BIND_IP=$(ip -4 route get 1.1.1.1 | awk '{for(i=1;i<=NF;i++) if($i=="src") {print $(i+1); exit}}')
[[ $BIND_IP =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo 'Cannot determine nginx bind address.'; exit 1; }
[[ -f SHA256SUMS && ! -L SHA256SUMS ]] || exit 1
sha256sum --check --strict SHA256SUMS
for file in public/index.html public/market/index.html public/market/app.js public/market/manifest.webmanifest public/market/icon.svg public/market/apple-touch-icon.png site.conf.template proxy.inc install.sh certbot-isolated.py reload-nginx.sh market-monitor-acme.service market-monitor-acme.timer; do
    [[ -f $file && ! -L $file ]] || { echo "Missing or symlinked deployment file: $file"; exit 1; }
done
if [[ -e $APP || -L $APP ]]; then
    [[ ! -L $APP && -f $APP/.market-monitor-owner ]] || { echo 'Existing target is not owned by this deployment; stopping.'; exit 1; }
fi
if [[ -e $CONF ]]; then
    grep -q '^# Market Monitor only\.' "$CONF" || { echo 'Refusing to replace an unrelated nginx configuration.'; exit 1; }
fi
[[ ! -L $OWNCONF ]] || exit 1
[[ ! -e $OWNCONF || -f $APP/.market-monitor-owner ]] || { echo 'Unrelated nginx include directory exists.'; exit 1; }
[[ ! -e $APP/current || -L $APP/current ]] || { echo 'Current release path is not a symlink.'; exit 1; }
nginx -t

# Fingerprints and public status only. Never read or copy CPG credentials or data.
BASELINE=$(mktemp -d /var/tmp/market-monitor-check.XXXXXX)
find /etc/nginx -type f \( -name '*.conf' -o -path '/etc/nginx/sites-enabled/*' \) ! -path "$CONF" ! -path "$OWNCONF/*" -print0 | sort -z | xargs -0 sha256sum > "$BASELINE/nginx-before.sha256"
for route in /app/ledger /app/screener /app/monitor; do
    status=$(curl --max-time 15 -sS -o /dev/null -w '%{http_code}' --resolve sh1219.xyz:443:"$BIND_IP" "https://sh1219.xyz$route")
    printf '%s %s\n' "$route" "$status" >> "$BASELINE/cpg-before.txt"
done
systemctl list-units --type=service --state=running --no-legend --plain | awk '{print $1}' | sort | xargs -r systemctl show -p Id -p MainPID | grep -E '^(Id|MainPID)=' > "$BASELINE/pids-before.txt"

install -d -o root -g root -m 0755 "$APP" "$APP/releases" "$APP/acme" "$OWNCONF"
printf '%s\n' 'market-monitor standalone static site' > "$APP/.market-monitor-owner"
RELEASE=$(sha256sum SHA256SUMS | cut -c1-16)
DEST="$APP/releases/$RELEASE"
install -d -o root -g root -m 0755 "$DEST"
install -d -o root -g root -m 0755 "$DEST/market"
install -o root -g root -m 0644 public/index.html "$DEST/index.html"
for file in index.html app.js manifest.webmanifest icon.svg apple-touch-icon.png; do
    install -o root -g root -m 0644 "public/market/$file" "$DEST/market/$file"
done

# Save only our site's previous files for a failed reload / endpoint check.
[[ ! -f $CONF ]] || cp -a "$CONF" "$BASELINE/site-before.conf"
[[ ! -f $OWNCONF/proxy.inc ]] || cp -a "$OWNCONF/proxy.inc" "$BASELINE/proxy-before.inc"
[[ ! -L $APP/current ]] || readlink "$APP/current" > "$BASELINE/current-before.txt"
rollback() {
    trap - ERR
    echo 'Deployment failed. Restoring only Market Monitor configuration.'
    if [[ -f $BASELINE/site-before.conf ]]; then cp -a "$BASELINE/site-before.conf" "$CONF"; else rm -f -- "$CONF"; fi
    if [[ -f $BASELINE/proxy-before.inc ]]; then cp -a "$BASELINE/proxy-before.inc" "$OWNCONF/proxy.inc"; else rm -f -- "$OWNCONF/proxy.inc"; fi
    if [[ -f $BASELINE/current-before.txt ]]; then ln -sfn "$(cat "$BASELINE/current-before.txt")" "$APP/current"; else rm -f -- "$APP/current"; fi
    nginx -t && systemctl reload nginx
    echo "Diagnostics retained in $BASELINE"
    exit 1
}
trap rollback ERR

if [[ $MODE == prepare ]]; then
    if [[ ! -f $CONF ]]; then
        cat > "$CONF" <<'NGINX'
# Market Monitor only. ACME preparation; no CPG route is edited.
server {
    listen 80;
    server_name s1219.cn;
    access_log /var/log/nginx/market-monitor-access.log;
    error_log /var/log/nginx/market-monitor-error.log warn;
    location ^~ /.well-known/acme-challenge/ { root /var/www/market-monitor/acme; default_type text/plain; }
    location / { return 503; }
}
NGINX
    fi
else
    [[ -f $CONF ]] || { echo 'Run prepare before publish so the ACME challenge has its own virtual host.'; false; }
    # Require real authoritative DNS before requesting a certificate or exposing the app.
    RESOLVED=$(dig +short @dns19.hichina.com s1219.cn A | sort -u)
    [[ $RESOLVED == "$PUBLIC_IP" ]] || { echo "s1219.cn must have exactly A=$PUBLIC_IP (currently ${RESOLVED:-empty})."; false; }
    [[ $(curl -sS --max-time 15 -o /dev/null -w '%{http_code}' https://market-monitor.market-monitor-1219.workers.dev/health) == 200 ]]
    # Separate CA account, keys, renewal config and logs. Do not read CPG certificates.
    install -d -o root -g root -m 0700 /etc/market-monitor-acme /var/lib/market-monitor-acme /var/log/market-monitor-acme "$APP/tools"
    install -o root -g root -m 0600 certbot-isolated.py "$APP/tools/certbot-isolated.py"
    install -o root -g root -m 0700 reload-nginx.sh "$APP/tools/reload-nginx.sh"
    /usr/bin/python3 -I -S "$APP/tools/certbot-isolated.py" certonly --webroot -w "$APP/acme" -d s1219.cn --cert-name s1219.cn \
        --config-dir /etc/market-monitor-acme --work-dir /var/lib/market-monitor-acme --logs-dir /var/log/market-monitor-acme \
        --non-interactive --keep-until-expiring --agree-tos --register-unsafely-without-email
    install -o root -g root -m 0644 proxy.inc "$OWNCONF/proxy.inc"
    sed "s/__BIND_IP__/$BIND_IP/g" site.conf.template > "$CONF"
    ln -sfn "$DEST" "$APP/current"
fi

nginx -t
systemctl reload nginx
if [[ $MODE == publish ]]; then
    # Graceful reload returns before new TLS workers necessarily accept connections.
    # Retry readiness with full certificate verification; never use --insecure.
    READY=0
    for attempt in {1..10}; do
        if [[ $(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' --resolve s1219.cn:443:"$BIND_IP" https://s1219.cn/market/ 2>/dev/null) == 200 ]]; then
            READY=1
            break
        fi
        sleep 1
    done
    [[ $READY == 1 ]]
    [[ $(curl -sS --max-time 15 --resolve s1219.cn:443:"$BIND_IP" https://s1219.cn/) == *'href="/market/"'* ]]
    [[ $(curl -sS --max-time 45 -o /dev/null -w '%{http_code}' --resolve s1219.cn:443:"$BIND_IP" https://s1219.cn/market/v1/indices) == 200 ]]
    [[ $(curl -sS --max-time 15 -o /dev/null -w '%{http_code}' --resolve s1219.cn:443:"$BIND_IP" https://s1219.cn/.env) == 404 ]]
fi
sha256sum --check --strict "$BASELINE/nginx-before.sha256"
for route in /app/ledger /app/screener /app/monitor; do
    status=$(curl --max-time 15 -sS -o /dev/null -w '%{http_code}' --resolve sh1219.xyz:443:"$BIND_IP" "https://sh1219.xyz$route")
    printf '%s %s\n' "$route" "$status" >> "$BASELINE/cpg-after.txt"
done
diff -u "$BASELINE/cpg-before.txt" "$BASELINE/cpg-after.txt"
while IFS= read -r unit; do systemctl show -p Id -p MainPID "$unit"; done < <(sed -n 's/^Id=//p' "$BASELINE/pids-before.txt") > "$BASELINE/pids-after.txt"
diff -u "$BASELINE/pids-before.txt" "$BASELINE/pids-after.txt"
trap - ERR
if [[ $MODE == publish ]]; then
    install -o root -g root -m 0644 market-monitor-acme.service /etc/systemd/system/market-monitor-acme.service
    install -o root -g root -m 0644 market-monitor-acme.timer /etc/systemd/system/market-monitor-acme.timer
    systemd-analyze verify /etc/systemd/system/market-monitor-acme.service /etc/systemd/system/market-monitor-acme.timer
    systemctl daemon-reload
    systemctl enable --now market-monitor-acme.timer
fi
echo "Verified: existing nginx files, CPG endpoint status, and existing service main PIDs are unchanged."
echo "Mode: $MODE; release: $RELEASE; diagnostics: $BASELINE"
