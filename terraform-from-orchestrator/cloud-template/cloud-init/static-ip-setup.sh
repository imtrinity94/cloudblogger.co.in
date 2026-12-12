#!/bin/bash
# Copy of the script that the cloud template writes with cloud-init (for reading).
# The ${...} values are filled in by VCF Automation at deploy time, so this file
# does not run on its own. Edit the copy inside lab-docker-host-ubuntu.yaml.
IP="${self.networks[0].address}"
MASK="${self.networks[0].netmask}"
GW="${self.networks[0].gateway}"
DNS="${join(self.networks[0].dns, ',')}"
DOMAIN="${self.networks[0].domain}"
PREFIX=0
for OCTET in $(echo "$MASK" | tr '.' ' '); do
  case "$OCTET" in
    255) PREFIX=$((PREFIX+8));; 254) PREFIX=$((PREFIX+7));; 252) PREFIX=$((PREFIX+6));;
    248) PREFIX=$((PREFIX+5));; 240) PREFIX=$((PREFIX+4));; 224) PREFIX=$((PREFIX+3));;
    192) PREFIX=$((PREFIX+2));; 128) PREFIX=$((PREFIX+1));;
  esac
done
NIC=$(ls /sys/class/net | grep -v '^lo$' | head -n 1)
rm -f /etc/netplan/*.yaml
cat > /etc/netplan/60-static.yaml <<EOF
network:
  version: 2
  ethernets:
    $NIC:
      dhcp4: false
      addresses: [$IP/$PREFIX]
      routes:
        - to: default
          via: $GW
      nameservers:
        addresses: [$DNS]
        search: [$DOMAIN]
EOF
chmod 600 /etc/netplan/60-static.yaml
netplan apply
sleep 10
