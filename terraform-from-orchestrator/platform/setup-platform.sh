#!/bin/bash
# Sets up the Terraform platform VM: SeaweedFS (S3 state + log store) and Gitea (module repo).
# Run as a user in the docker group. Fill in the five values below first.
set -euo pipefail

PLATFORM_IP="10.20.44.226"        # this VM's IP address
S3_ADMIN_SECRET="change-me-1"     # secret key of the S3 admin identity
S3_TF_SECRET="change-me-2"        # secret key of the S3 'terraform' identity (used by vRO)
GITEA_ADMIN_PW="change-me-3"      # Gitea admin user 'tfadmin'
GITEA_BOT_PW="change-me-4"        # Gitea read-only user 'vro-terraform'

SEAWEEDFS_IMAGE="chrislusf/seaweedfs:4.57"
GITEA_IMAGE="gitea/gitea:28.4.0"
BASE="$HOME/tfplatform"
mkdir -p "$BASE/seaweed" "$BASE/gitea"
chmod 700 "$BASE"

# --- S3 identities: an admin, and a 'terraform' user limited to the two buckets
cat > "$BASE/s3.json" <<JSON
{
  "identities": [
    { "name": "admin",
      "credentials": [ { "accessKey": "tfplatadmin", "secretKey": "$S3_ADMIN_SECRET" } ],
      "actions": [ "Admin", "Read", "Write", "List", "Tagging" ] },
    { "name": "terraform",
      "credentials": [ { "accessKey": "terraform", "secretKey": "$S3_TF_SECRET" } ],
      "actions": [ "Read:tfstate", "Write:tfstate", "List:tfstate", "Tagging:tfstate",
                   "Read:tflogs", "Write:tflogs", "List:tflogs" ] }
  ]
}
JSON
chmod 600 "$BASE/s3.json"

docker run -d --name seaweedfs --restart unless-stopped -p 8333:8333 \
  -v "$BASE/seaweed:/data" -v "$BASE/s3.json:/etc/seaweedfs/s3.json:ro" \
  "$SEAWEEDFS_IMAGE" server -dir=/data -s3 -s3.port=8333 -s3.config=/etc/seaweedfs/s3.json

docker run -d --name gitea --restart unless-stopped -p 3000:3000 \
  -v "$BASE/gitea:/data" \
  -e GITEA__security__INSTALL_LOCK=true \
  -e GITEA__server__ROOT_URL="http://$PLATFORM_IP:3000/" \
  -e GITEA__database__DB_TYPE=sqlite3 \
  -e GITEA__service__DISABLE_REGISTRATION=true \
  "$GITEA_IMAGE"

echo "Waiting for SeaweedFS and Gitea..."
for i in $(seq 1 60); do
  curl -s -o /dev/null "http://127.0.0.1:8333/" && curl -sf -o /dev/null "http://127.0.0.1:3000/api/healthz" && break
  sleep 5
done

# --- buckets: tfstate (versioned) and tflogs
S3="curl -sf --aws-sigv4 aws:amz:us-east-1:s3 -u tfplatadmin:$S3_ADMIN_SECRET"
$S3 -X PUT "http://127.0.0.1:8333/tfstate" -o /dev/null
$S3 -X PUT "http://127.0.0.1:8333/tflogs" -o /dev/null
$S3 -X PUT "http://127.0.0.1:8333/tfstate?versioning" -o /dev/null \
  --data '<VersioningConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Status>Enabled</Status></VersioningConfiguration>'

# --- Gitea users, organisation, repository and read token for vRO
docker exec -u git gitea gitea admin user create --admin --username tfadmin \
  --password "$GITEA_ADMIN_PW" --email tfadmin@example.local --must-change-password=false
docker exec -u git gitea gitea admin user create --username vro-terraform \
  --password "$GITEA_BOT_PW" --email vro-terraform@example.local --must-change-password=false

API="http://127.0.0.1:3000/api/v1"
ADM="tfadmin:$GITEA_ADMIN_PW"
curl -sf -u "$ADM" -H 'Content-Type: application/json' -o /dev/null \
  -d '{"username":"infra","visibility":"private"}' "$API/orgs"
curl -sf -u "$ADM" -H 'Content-Type: application/json' -o /dev/null \
  -d '{"name":"terraform-modules","private":true,"default_branch":"main"}' "$API/orgs/infra/repos"
curl -sf -u "$ADM" -X PUT -H 'Content-Type: application/json' -o /dev/null \
  -d '{"permission":"read"}' "$API/repos/infra/terraform-modules/collaborators/vro-terraform"
TOKEN=$(curl -sf -u "vro-terraform:$GITEA_BOT_PW" -H 'Content-Type: application/json' \
  -d '{"name":"vro","scopes":["read:repository"]}' "$API/users/vro-terraform/tokens" \
  | python3 -c 'import sys,json; print(json.load(sys.stdin)["sha1"])')
echo "Read token for vRO (LAB_TerraformGit/token): $TOKEN"
