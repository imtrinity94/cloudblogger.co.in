#!/bin/bash
# Gives the first NIC a static IPv4 address, gateway and DNS through netplan.
# Settings: /etc/mongodb-setup.env. Log: /var/log/mongodb-setup.log
exec >> /var/log/mongodb-setup.log 2>&1
. /etc/mongodb-setup.env
NIC=$(ls /sys/class/net | grep -v '^lo$' | head -n 1)
DNS=$(echo "$NET_DNS" | tr -d ' ' | sed 's/,/, /g')
# From now on netplan owns the network, not cloud-init
echo 'network: {config: disabled}' > /etc/cloud/cloud.cfg.d/99-disable-network-config.cfg
mkdir -p /root/netplan-backup
mv /etc/netplan/*.yaml /root/netplan-backup/ 2>/dev/null
cat > /etc/netplan/60-static.yaml <<EOF
network:
  version: 2
  ethernets:
    $NIC:
      dhcp4: false
      dhcp6: false
      addresses: [$NET_IP/$NET_PREFIX]
      routes:
        - to: default
          via: $NET_GATEWAY
      nameservers:
        addresses: [$DNS]
        search: [$NET_DOMAIN]
EOF
chmod 600 /etc/netplan/60-static.yaml
netplan apply
echo "$(date '+%F %T') network: $NIC set to $NET_IP/$NET_PREFIX, gateway $NET_GATEWAY"
