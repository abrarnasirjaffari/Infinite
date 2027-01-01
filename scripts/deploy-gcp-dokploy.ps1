param(
  [Parameter(Mandatory = $true)]
  [string]$ProjectId,

  [string]$Region = "us-central1",
  [string]$Zone = "us-central1-a",
  [string]$InstanceName = "infinite-prod-dokploy",
  [string]$MachineType = "e2-standard-2",
  [int]$DiskSizeGb = 50,
  [string]$DiskType = "pd-ssd"
)

$ErrorActionPreference = "Stop"

Write-Host "==> Configuring gcloud project: $ProjectId" -ForegroundColor Cyan
gcloud config set project $ProjectId

Write-Host "==> Enabling Compute Engine API..." -ForegroundColor Cyan
gcloud services enable compute.googleapis.com --project $ProjectId

$AddressName = "$InstanceName-ip"
Write-Host "==> Reserving static external IP ($AddressName) in $Region..." -ForegroundColor Cyan
$existingIp = gcloud compute addresses list --filter="name=$AddressName AND region:$Region" --format="value(address)" --project $ProjectId
if (-not $existingIp) {
  gcloud compute addresses create $AddressName --region=$Region --network-tier=PREMIUM --project $ProjectId
  $existingIp = gcloud compute addresses describe $AddressName --region=$Region --format="value(address)" --project $ProjectId
}
Write-Host "    Static IP: $existingIp" -ForegroundColor Green

Write-Host "==> Ensuring firewall rules (HTTP 80, HTTPS 443, Dokploy UI 3000)..." -ForegroundColor Cyan
$fwName = "allow-infinite-dokploy"
$existingFw = gcloud compute firewall-rules list --filter="name=$fwName" --format="value(name)" --project $ProjectId
if (-not $existingFw) {
  gcloud compute firewall-rules create $fwName `
    --project=$ProjectId `
    --direction=INGRESS `
    --priority=1000 `
    --network=default `
    --action=ALLOW `
    --rules="tcp:80,tcp:443,tcp:3000" `
    --source-ranges="0.0.0.0/0" `
    --target-tags=infinite-dokploy
}

$StartupScript = Join-Path $PSScriptRoot "gcp-dokploy-startup.sh"
Write-Host "==> Provisioning GCP VM ($InstanceName, $MachineType, ${DiskSizeGb}GB $DiskType)..." -ForegroundColor Cyan
gcloud compute instances create $InstanceName `
  --project=$ProjectId `
  --zone=$Zone `
  --machine-type=$MachineType `
  --network-interface="network-tier=PREMIUM,address=$existingIp,subnet=default" `
  --tags=infinite-dokploy `
  --image-family=ubuntu-2404-lts-amd64 `
  --image-project=ubuntu-os-cloud `
  --boot-disk-size="${DiskSizeGb}GB" `
  --boot-disk-type=$DiskType `
  --metadata-from-file="startup-script=$StartupScript"

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Green
Write-Host " GCP + Dokploy VM provisioned!" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "Static IP : $existingIp"
Write-Host "Dokploy UI: http://${existingIp}:3000  (wait ~2-3 min for first boot install)"
Write-Host ""
Write-Host "Point these DNS A records to $existingIp :"
Write-Host "  infiniteagent.site         -> $existingIp"
Write-Host "  app.infiniteagent.site     -> $existingIp"
Write-Host "  api.infiniteagent.site     -> $existingIp"
Write-Host "  dokploy.infiniteagent.site -> $existingIp"
Write-Host ""
Write-Host "Then in Dokploy:"
Write-Host "  1. Create a Docker Compose service from your GitHub repo"
Write-Host "  2. Set Compose Path to: docker-compose.dokploy.yml"
Write-Host "  3. Paste production .env variables and map the 3 domains with Let's Encrypt HTTPS."
