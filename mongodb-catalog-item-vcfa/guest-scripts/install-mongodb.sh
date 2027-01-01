#!/bin/bash
# Installs MongoDB on Ubuntu 24.04 with its data on a separate disk. Runs once from cloud-init.
# Settings: /etc/mongodb-setup.env. The admin password is generated here, never in the request,
# and saved in /root/mongodb-credentials.txt (root only).
# Progress: /var/log/mongodb-setup.log and the VM setting guestinfo.mongodb.status
#           (RUNNING <step> | DONE <summary> | FAILED <step>: <reason>)
set -Eeuo pipefail
umask 022
exec >> /var/log/mongodb-setup.log 2>&1
CRED=/root/mongodb-credentials.txt
DATA_DIR=/var/lib/mongodb
JS=/root/.mongodb-setup.js
STEP="start"
status() {
  echo "$(date '+%F %T') STATUS $1"
  vmware-rpctool "info-set guestinfo.mongodb.status $1" >/dev/null 2>&1 || true
}
step() { STEP="$1"; status "RUNNING $1"; }
fail() { trap - ERR; rm -f "$JS"; status "FAILED $STEP: $1"; exit 1; }
trap 'fail "command failed on line $LINENO, see /var/log/mongodb-setup.log"' ERR

. /etc/mongodb-setup.env
export DEBIAN_FRONTEND=noninteractive
APT="apt-get -y -o DPkg::Lock::Timeout=900"

step "checking settings"
[ "$(. /etc/os-release; echo $VERSION_CODENAME)" = "noble" ] || fail "this template needs Ubuntu 24.04"
grep -qw avx /proc/cpuinfo || fail "MongoDB needs a CPU with AVX and this VM does not have it (check the cluster EVC mode)"
if [ -n "$DB_CLIENTS" ]; then
  # 192.0.2.25/24 becomes 192.0.2.0/24
  DB_CLIENTS=$(python3 -c 'import sys, ipaddress; print(ipaddress.ip_network(sys.argv[1], strict=False))' "$DB_CLIENTS") || fail "allowed client network is not valid"
fi

step "preparing data disk"
if ! mountpoint -q "$DATA_DIR"; then
  # The data disk is the only empty disk of the requested size: no partitions, no filesystem
  WANT=$((DATA_DISK_GB * 1024 * 1024 * 1024)); DISK=""; FOUND=0
  for D in $(lsblk -bdnp -o NAME,SIZE,TYPE | awk -v s="$WANT" '$3=="disk" && $2==s {print $1}'); do
    [ "$(lsblk -np -o NAME "$D" | wc -l)" = "1" ] || continue
    [ -z "$(wipefs -n "$D")" ] || continue
    DISK="$D"; FOUND=$((FOUND + 1))
  done
  [ "$FOUND" = "1" ] || fail "expected 1 empty data disk of $DATA_DISK_GB GB, found $FOUND"
  command -v mkfs.xfs >/dev/null || { $APT update; $APT install xfsprogs; }
  mkfs.xfs -L mongodata "$DISK"
  mkdir -p "$DATA_DIR"
  echo "UUID=$(blkid -s UUID -o value "$DISK") $DATA_DIR xfs defaults,noatime 0 2" >> /etc/fstab
  systemctl daemon-reload
  mount "$DATA_DIR"
fi

step "reading package repositories"
if [ -n "$UBUNTU_MIRROR" ] && [ -f /etc/apt/sources.list.d/ubuntu.sources ]; then
  sed -i -E "s#^URIs:.*#URIs: $UBUNTU_MIRROR#" /etc/apt/sources.list.d/ubuntu.sources
fi
KEY=/etc/apt/keyrings/mongodb.asc
mkdir -p /etc/apt/keyrings
OK=no
for i in 1 2 3 4 5 6; do
  # The network can need a moment after the static IP is set
  if python3 -c 'import sys, urllib.request; open(sys.argv[2], "wb").write(urllib.request.urlopen(sys.argv[1], timeout=30).read())' "$DB_KEY" "$KEY"; then OK=yes; break; fi
  echo "key download failed, try $i of 6"; sleep 20
done
[ "$OK" = "yes" ] || fail "cannot download the repository key $DB_KEY"
chmod 644 "$KEY"
echo "deb [arch=amd64 signed-by=$KEY] $DB_REPO noble/mongodb-org/$DB_VERSION multiverse" > /etc/apt/sources.list.d/mongodb-org.list
OK=no
for i in 1 2 3 4 5 6; do
  if $APT -o APT::Update::Error-Mode=any update; then OK=yes; break; fi
  echo "apt update failed, try $i of 6"; sleep 20
done
[ "$OK" = "yes" ] || fail "package repositories cannot be reached ($DB_REPO and the Ubuntu archive)"

step "installing MongoDB $DB_VERSION"
$APT install mongodb-org
chown mongodb:mongodb "$DATA_DIR"
chmod 750 "$DATA_DIR"

step "applying memory settings"
# Recommended by MongoDB for 8.0 and later. Applied on every boot, before mongod starts.
cat > /etc/systemd/system/mongodb-memory-settings.service <<'EOF'
[Unit]
Description=Memory settings recommended for MongoDB 8.0 and later
DefaultDependencies=no
After=sysinit.target local-fs.target
Before=mongod.service

[Service]
Type=oneshot
ExecStart=/bin/sh -c 'echo always > /sys/kernel/mm/transparent_hugepage/enabled'
ExecStart=/bin/sh -c 'echo defer+madvise > /sys/kernel/mm/transparent_hugepage/defrag'
ExecStart=/bin/sh -c 'echo 0 > /sys/kernel/mm/transparent_hugepage/khugepaged/max_ptes_none'
ExecStart=/bin/sh -c 'echo 1 > /proc/sys/vm/overcommit_memory'

[Install]
WantedBy=basic.target
EOF
systemctl daemon-reload
systemctl enable --now mongodb-memory-settings.service
# mongosh: no usage data to MongoDB
printf 'mongosh:\n  enableTelemetry: false\n' > /etc/mongosh.conf

step "configuring MongoDB"
# Without a client network the database listens only inside the VM
BIND="127.0.0.1"; [ -n "$DB_CLIENTS" ] && BIND="0.0.0.0"
cat > /etc/mongod.conf <<EOF
storage:
  dbPath: $DATA_DIR
systemLog:
  destination: file
  logAppend: true
  path: /var/log/mongodb/mongod.log
net:
  port: 27017
  bindIp: $BIND
processManagement:
  timeZoneInfo: /usr/share/zoneinfo
security:
  authorization: enabled
EOF
systemctl enable mongod
systemctl restart mongod
for i in $(seq 1 30); do mongosh --quiet --eval 'db.runCommand({ping: 1}).ok' >/dev/null 2>&1 && break; sleep 2; done

# 28 characters, always with upper case, lower case and a digit
DB_PASS="$(openssl rand -hex 32 | cut -c1-25)Aa7"
install -m 600 /dev/null "$JS"
# MongoDB lets the first user be created without a login, from the VM itself only
cat > "$JS" <<EOF
db.getSiblingDB('admin').createUser({
  user: '$DB_ADMIN',
  pwd: '$DB_PASS',
  roles: ['userAdminAnyDatabase', 'readWriteAnyDatabase', 'dbAdminAnyDatabase', 'clusterMonitor']
});
EOF
mongosh --quiet --norc admin "$JS"
install -m 600 /dev/null "$CRED"
printf 'Database: MongoDB %s\nPort: 27017\nDatabase name: %s\nAdmin user: %s\nAdmin password: %s\n' "$DB_VERSION" "$DB_NAME" "$DB_ADMIN" "$DB_PASS" > "$CRED"

step "setting firewall"
command -v ufw >/dev/null || $APT install ufw
ufw allow 22/tcp
[ -n "$DB_CLIENTS" ] && ufw allow proto tcp from "$DB_CLIENTS" to any port 27017
ufw --force enable

step "testing login after restart"
systemctl restart mongod
cat > "$JS" <<EOF
db.getSiblingDB('admin').auth('$DB_ADMIN', '$DB_PASS');
const d = db.getSiblingDB('$DB_NAME');
d.setup_info.insertOne({created: new Date()});
if (d.setup_info.countDocuments() < 1) quit(1);
const w = db.adminCommand({getLog: 'startupWarnings'}).log;
print(db.version() + ', startup warnings: ' + w.length);
EOF
RESULT=""
for i in $(seq 1 20); do
  if RESULT=$(mongosh --quiet --norc "$JS" 2>/tmp/mongodb-test.err | tail -n 1) && [ -n "$RESULT" ]; then break; fi
  RESULT=""; sleep 3
done
rm -f "$JS"
[ -n "$RESULT" ] || { cat /tmp/mongodb-test.err; fail "test login did not work"; }
mountpoint -q "$DATA_DIR" || fail "$DATA_DIR is not on the data disk"
status "DONE MongoDB $RESULT, database $DB_NAME, admin user $DB_ADMIN"
