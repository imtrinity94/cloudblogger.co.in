#!/bin/bash
# Copy of the script that the cloud template writes with cloud-init (for reading).
# The ${...} values are filled in by VCF Automation at deploy time, so this file
# does not run on its own. Edit the copy inside lab-docker-host-ubuntu.yaml.
REMOTE_API="${input.enableRemoteApi}"
TEST_PAGE="${input.deployTestPage}"
API_PORT="${variable.dockerApiPort}"
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y docker.io
usermod -aG docker ${input.userName}
if [ "$REMOTE_API" = "true" ]; then
  mkdir -p /etc/systemd/system/docker.service.d
  printf '%s\n' '[Service]' 'ExecStart=' "ExecStart=/usr/bin/dockerd -H fd:// -H tcp://0.0.0.0:$API_PORT --containerd=/run/containerd/containerd.sock" > /etc/systemd/system/docker.service.d/10-remote-api.conf
fi
systemctl daemon-reload
systemctl enable docker
systemctl restart docker
if [ "$TEST_PAGE" = "true" ]; then
  docker run -d --name testpage --restart unless-stopped -p 80:80 nginx:stable
fi
