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

## Sample lease

`app/scripts/sample-lease.mjs` runs one made-up lease on `signcerely_roles`, with one Approver, one Signer and two Witnesses. It uses new test wallets each time and never prints or saves a secret key. From `app/`, after `npm ci`:

```bash
npm run sample-lease
```

It also tries two steps too early, a Signer before the approval and a Witness before the Signer. The contract refuses both during simulation, so they leave no transaction.

A scripted run on 2026-12-23:

- Create: [`5933d894…51b5`](https://stellar.expert/explorer/testnet/tx/5933d894df2ca617c5ec62214495da6630987c7b81ba5c0216fd82cacc8f51b5)
- Approve: [`e74bc5fe…9868`](https://stellar.expert/explorer/testnet/tx/e74bc5fe1c6e5723a6bf4497929e76bde34f3a0a4182be6d9a3d5f1bc8559868)
- Signer signs: [`c4453271…d0f0`](https://stellar.expert/explorer/testnet/tx/c4453271f6df3f3d902a1929eb7b80a30e1f4a26324d49754e9bf9069156d0f0)
- Witness 1 signs: [`05f97835…b55d`](https://stellar.expert/explorer/testnet/tx/05f97835d09c63d42baed98b8a673306d715194885917a63880d9bd263b5b55d)
- Witness 2 signs and completes it: [`5de7492c…5bad`](https://stellar.expert/explorer/testnet/tx/5de7492cdd063b6c93cff26bdab55e608eb6cf49576e0977aa13f5df51225bad)
