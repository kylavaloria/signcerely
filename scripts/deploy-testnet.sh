#!/usr/bin/env bash
# Build the contracts and deploy one of them to Stellar testnet.
# Needs the Stellar CLI: https://developers.stellar.org/docs/tools/cli
# Usage: ./scripts/deploy-testnet.sh [identity-name] [contract]
#   identity-name  default: signcerely-deployer
#   contract       signcerely_roles (default) or signcerely (the baseline contract)
set -euo pipefail

IDENTITY="${1:-signcerely-deployer}"
CONTRACT="${2:-signcerely_roles}"
NETWORK="testnet"

case "$CONTRACT" in
  signcerely_roles | signcerely) ;;
  *)
    echo "Unknown contract '$CONTRACT'. Use signcerely_roles or signcerely." >&2
    exit 1
    ;;
esac
WASM="target/wasm32v1-none/release/$CONTRACT.wasm"

if ! stellar keys address "$IDENTITY" >/dev/null 2>&1; then
  echo "Creating and funding identity '$IDENTITY' on $NETWORK..."
  stellar keys generate "$IDENTITY" --network "$NETWORK" --fund
fi

echo "Building..."
stellar contract build

if command -v sha256sum >/dev/null 2>&1; then
  HASH=$(sha256sum "$WASM" | cut -d' ' -f1)
else
  HASH=$(shasum -a 256 "$WASM" | cut -d' ' -f1)
fi
echo "Wasm SHA-256: $HASH"

echo "Deploying $CONTRACT..."
CONTRACT_ID=$(stellar contract deploy \
  --wasm "$WASM" \
  --source-account "$IDENTITY" \
  --network "$NETWORK" \
  --alias "$CONTRACT")

echo
echo "Contract:    $CONTRACT"
echo "Contract ID: $CONTRACT_ID"
echo "Wasm SHA-256: $HASH"
echo "Explorer:    https://stellar.expert/explorer/testnet/contract/$CONTRACT_ID"
echo
if [ "$CONTRACT" = "signcerely" ]; then
  echo "Put it in the app's .env.local as NEXT_PUBLIC_CONTRACT_ID=$CONTRACT_ID"
else
  echo "The app switches to this contract in Week 3. Add the ID to docs/DEPLOYMENTS.md."
fi
