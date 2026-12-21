# Build the contracts and deploy one of them to Stellar testnet (Windows).
# Needs the Stellar CLI: https://developers.stellar.org/docs/tools/cli
# Usage: ./scripts/deploy-testnet.ps1 [identity-name] [contract]
#   identity-name  default: signcerely-deployer
#   contract       signcerely_roles (default) or signcerely (the baseline contract)
param(
  [string]$Identity = "signcerely-deployer",
  [ValidateSet("signcerely_roles", "signcerely")]
  [string]$Contract = "signcerely_roles"
)
$ErrorActionPreference = "Stop"

$Network = "testnet"
$Wasm = "target/wasm32v1-none/release/$Contract.wasm"

# Native commands don't stop the script on failure by themselves.
function Check-Exit($what) {
  if ($LASTEXITCODE -ne 0) { throw "$what failed (exit code $LASTEXITCODE)" }
}

stellar keys address $Identity *> $null
if ($LASTEXITCODE -ne 0) {
  Write-Host "Creating and funding identity '$Identity' on $Network..."
  stellar keys generate $Identity --network $Network --fund
  Check-Exit "stellar keys generate"
}

Write-Host "Building..."
stellar contract build
Check-Exit "stellar contract build"

$Hash = (Get-FileHash -Algorithm SHA256 $Wasm).Hash.ToLower()
Write-Host "Wasm SHA-256: $Hash"

Write-Host "Deploying $Contract..."
$ContractId = (stellar contract deploy `
  --wasm $Wasm `
  --source-account $Identity `
  --network $Network `
  --alias $Contract) | Select-Object -Last 1
Check-Exit "stellar contract deploy"

Write-Host ""
Write-Host "Contract:    $Contract"
Write-Host "Contract ID: $ContractId"
Write-Host "Wasm SHA-256: $Hash"
Write-Host "Explorer:    https://stellar.expert/explorer/testnet/contract/$ContractId"
Write-Host ""
if ($Contract -eq "signcerely") {
  Write-Host "Put it in the app's .env.local as NEXT_PUBLIC_CONTRACT_ID=$ContractId"
} else {
  Write-Host "The app switches to this contract in Week 3. Add the ID to docs/DEPLOYMENTS.md."
}
