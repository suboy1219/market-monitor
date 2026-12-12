#!/usr/bin/env python3
"""Render an unprivileged loopback-only nginx test without touching live config."""
from pathlib import Path
import re

root = Path(__file__).resolve().parent
template = (root / 'site.conf.template').read_text()
prefix, _, tls_server = template.split('server {', 2)
body = 'server {' + tls_server
body = re.sub(r'^\s*ssl_.*;\s*$', '', body, flags=re.M)
body = body.replace('listen __BIND_IP__:443 ssl;', 'listen 127.0.0.1:19129;')
body = body.replace('/var/www/market-monitor/current', str(root / 'public'))
body = body.replace('/etc/nginx/market-monitor/proxy.inc', str(root / 'proxy.inc'))
body = body.replace('/var/log/nginx/market-monitor-access.log', str(root / 'access.log'))
body = body.replace('/var/log/nginx/market-monitor-error.log', str(root / 'error.log'))
(root / 'canary.conf').write_text(
    f'daemon off;\nmaster_process off;\npid {root}/nginx.pid;\nerror_log {root}/error.log warn;\n'
    'events { worker_connections 64; }\nhttp {\ninclude /etc/nginx/mime.types;\n'
    f'client_body_temp_path {root}/client_body;\nproxy_temp_path {root}/proxy_temp;\n'
    + prefix + body + '\n}\n')
print(root / 'canary.conf')
