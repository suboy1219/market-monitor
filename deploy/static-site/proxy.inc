# Fixed, public-only upstream. Never forward browser credentials or arbitrary URLs.
limit_req zone=market_monitor_api burst=10 nodelay;
limit_conn market_monitor_connections 4;
# This host has no IPv6 egress. Scope IPv4-only resolution to this fixed upstream.
resolver 1.1.1.1 8.8.8.8 ipv6=off valid=300s;
resolver_timeout 3s;
set $market_monitor_upstream market-monitor.market-monitor-1219.workers.dev;
proxy_pass https://$market_monitor_upstream$market_monitor_api_path$is_args$args;
proxy_http_version 1.1;
proxy_pass_request_headers off;
proxy_pass_request_body off;
proxy_set_header Content-Length "";
proxy_set_header Connection "";
proxy_set_header Host market-monitor.market-monitor-1219.workers.dev;
proxy_set_header User-Agent "Mozilla/5.0 MarketMonitor/1.0";
proxy_set_header Accept application/json;
proxy_ssl_server_name on;
proxy_ssl_name market-monitor.market-monitor-1219.workers.dev;
proxy_ssl_verify on;
proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;
proxy_ssl_verify_depth 4;
proxy_connect_timeout 5s;
proxy_read_timeout 45s;
proxy_send_timeout 5s;
proxy_next_upstream off;
proxy_max_temp_file_size 0;
proxy_hide_header Set-Cookie;
