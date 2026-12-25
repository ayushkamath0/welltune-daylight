#!/bin/bash
(
set -eu
[[ "$APP_PASSWORD" =~ ^[0-9A-Fa-f]{64}$ ]] || exit 1
MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot <<SQL
CREATE USER 'daylight_app'@'%' IDENTIFIED BY '$APP_PASSWORD';
GRANT SELECT, INSERT, UPDATE, DELETE ON welltune_daylight.* TO 'daylight_app'@'%';
SQL
cp /var/lib/mysql/public_key.pem /exports/public.pem
chmod 644 /exports/public.pem
)
