# Testnet deployments

Every Signcerely contract deployed to Stellar testnet. Deploy with the "Deploy to testnet" workflow or `scripts/deploy-testnet.sh` (`scripts/deploy-testnet.ps1` on Windows), then fill in the row.

| Contract | Contract ID | Wasm SHA-256 | Deployed (date) | How | Stellar Expert |
|---|---|---|---|---|---|
| `signcerely` (baseline) | `CDS3E7DNMFRC6XOJXK3F5ID32Y36RGR3PAXKZOR3NC3AYSERIO2XQ4ZV` | — | — | — | [Open](https://stellar.expert/explorer/testnet/contract/CDS3E7DNMFRC6XOJXK3F5ID32Y36RGR3PAXKZOR3NC3AYSERIO2XQ4ZV) |
| `signcerely_roles` | `CCRDGE2USN3SDICA2BZJ7CLJES4XYIBIBTKPP5FI4M35F2WBMOX6AF5J` | `e91321f4caea3ec1c429f26d29b4126c1592618f9b23493371a0c8c0960070d6` | 2026-12-22 | [Deploy to testnet workflow](https://github.com/kylavaloria/signcerely/actions/runs/50865256096) | [Open](https://stellar.expert/explorer/testnet/contract/CCRDGE2USN3SDICA2BZJ7CLJES4XYIBIBTKPP5FI4M35F2WBMOX6AF5J) |

The baseline contract stays live so documents already created on it can still be finished and verified. Neither contract has an admin or an upgrade entrypoint.

### Transactions

`signcerely_roles`:

- Upload Wasm: [`f001691f…3608`](https://stellar.expert/explorer/testnet/tx/f001691fa3b0ac6f7e44e9717dc74d717fb10b997927fb6fbe734c2e73583608)
- Deploy: [`25679066…4a1b`](https://stellar.expert/explorer/testnet/tx/2567906669a0566ecf7d7f2d7a5fd692fff19adcabbece3e6709b412f6724a1b)
