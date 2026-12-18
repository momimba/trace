# TRACE · Shared devnet receipts

Each row links to one transaction covering both Relics on MagicBlock EU. The timestamps are Unix seconds. Prices are raw SOL/USD × 10⁸, Lazer feed 6. Errors are absolute basis points. The lock and T0 are separate observations. Only the next five observations contribute to the mean.

The leader column uses the exact cumulative error. The program scores each account, and the coordinator ranks the pair. [Exact errors and slots](checkpoints.csv) · [Verification boundary](GATE.md) · [Browser checks](README.md)

## Judging preview QA

Room `ea33193cf9fd4e94b45ebe35b32eb322` · [Signed capture](judge-live-receipt.json) · T0 `1797610436`

| Paired ER transaction | Target | Published | Raw price | A error | B error | Leader |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| [Lock](https://explorer.solana.com/tx/24hgQwoYKTwubbxJxkdih2JimzEntFSsuUocFLTd47nL2WCy3nZ93v44XhcfdrQmFzLEy5wAbqb1DyRgxzJALZtM?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797610434 | 1797610433 | 5604984189 | — | — | — |
| [T0](https://explorer.solana.com/tx/4AB3yjMxaCS5GWkCZBkJ1WRJzLkK5iw1Ad4JFa6AdZWCi65T7MoXUhC3AbLv47yLyJCzrNpyhm9XmSn3BiftxNFR?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797610436 | 1797610436 | 5604786662 | — | — | — |
| [+4s](https://explorer.solana.com/tx/4exQLNwqoJjrYrzGXF7vF1rVYxfZAALBDZXk2bn8P9m1vsRkdhmhqcSrMWYXgbNtLxkdfH1XYHcvc87ttR8Q6KBe?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797610440 | 1797610440 | 5603433437 | 6.176291 | 8.403509 | A |
| [+8s](https://explorer.solana.com/tx/5RfTQHvHnJx1uEnEePFW4acYvCVWy3wZUVP8pjMVF4AB11Vt7Qpfhip2xzw8Ta9N923h3FtqNBANG95vSXrqVwsP?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797610444 | 1797610444 | 5604385063 | 1.820971 | 6.128029 | A |
| [+12s](https://explorer.solana.com/tx/4GK8mTJUXESkq7N8bFUiuuRpvYa4qgwiWL5XQLCvHVBcXcmEE91xRWEVBHrGyLwv1WKwPxZ3xXXrHAirEg6hLiQv?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797610448 | 1797610448 | 5604446774 | 3.078225 | 9.649975 | A |
| [+16s](https://explorer.solana.com/tx/2kQ481kksF4G7tJ5Xz7J8UvJQFuGJJCRyexS131wXFZGPB8CAtyriTiD6sStUq94zMLHGJgS46rDCzF5VCoY51Xe?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797610452 | 1797610451 | 5603500114 | 4.327045 | 0.872055 | A |
| [+20s](https://explorer.solana.com/tx/37odoB2TVC1T5axYBF1ETZH6uokzgWBUkwU7xyXcZjrxRChVNg2NBSh3R3J3aDX4hPvbZBezJkazMHegVK8e87uR?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797610456 | 1797610456 | 5603457165 | 4.686974 | 6.081874 | A |

| Device Wallet | ER account | ER accuracy | Mean error | Solana devnet | MagicBlock EU | Finalized devnet |
| --- | --- | ---: | ---: | --- | --- | --- |
| A · `81sTVEc7jo4Q4BeZjVL2qEF4zbqaishWsSmo2ZTRQAt3` | [#11000043](https://explorer.solana.com/address/9ENbWGvNcqAosaMsRxngbv7bGmXvobCtF6Fo3KRVZ9zg?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 66.52% | 4.017901148 | [Delegate](https://explorer.solana.com/tx/3m5zfBtxB6MD5DByMC7dZKeVCbpSuvQvCVHtz9PD36YNMWBK8wGHf4fu1UAAMJ9rTQ95MP8Ji9ydQfvMbzRCG7Xb?cluster=devnet) | [Commit](https://explorer.solana.com/tx/2vdcgb11L62aGD4d486pUpHFsQH2PJJjBx875qdbdKy2J5wUZBJExHGG5kwQH2xgTBaWyPYdkNP5BirszkkK5w3Z?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/QkFAYLkqnMMzhgYMShF8nMxgSqd9TYhceb3iwGzMgDUabrWMGepXZ31X5hciAre9KuALdYVpKjroeid8Gc3SHaa?cluster=devnet) |
| B · `D8At3Mq2jumYPvBjKpzEpHXWohFMxr49qE3zgYAVSi8c` | [#11000044](https://explorer.solana.com/address/7xzw8DXbPAbm589WqDfcDRcWuwGXHdcYgevomiL3GG5z?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 48.11% | 6.227088543 | [Delegate](https://explorer.solana.com/tx/4yGopkoX44GvLobWwur4DPEQsHur26XmJa7JAPAPy7ETeoDeqcMXh17APxrApD2Dj1DW96WBX8P8fEKkZ21sc2qg?cluster=devnet) | [Commit](https://explorer.solana.com/tx/424Qn2QFAaGs5tFggPsYbsFtTNmciaQ4Efcs4qY9S3hQMBbeYyHAUZ5We5o9msc1MMPf4XWqQHxkTKYr27pFMxkh?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/3ysURoMFs43TkCgkxqnrhae4jHfoN3jx1iUkyV4NwdNFU8Nrg4kQgUAnHCbQ4B2WX6wrSgyZFgkRJ3GWs4pi9CCE?cluster=devnet) |

**A won by 2.209187395 bps off-chain.** The final lead began at +4s.

## Recorded public duel 90631D

Room `90631d6a53764dc5a300d878b6830184` · [Signed capture](public-90631d-receipt.json) · T0 `1797607376`

| Paired ER transaction | Target | Published | Raw price | A error | B error | Leader |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| [Lock](https://explorer.solana.com/tx/5gGTDcXjagioJa8N4WrC7aG5E9y1WjZBQ8UpoS1euWHdAMCVEGwZYSRQmyFK2usuJ9Wx7p962jNLM2vLBNJRn2ir?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797607374 | 1797607374 | 5583730137 | — | — | — |
| [T0](https://explorer.solana.com/tx/2qQqfvr2EADRiWosjA1PuHcQE7P9PvrJaYq36nnEDFrK5pcrz9zchXU8B4XmTJEvKPDbN5MXH4upmVeGQMwjnrnH?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797607376 | 1797607376 | 5582518237 | — | — | — |
| [+4s](https://explorer.solana.com/tx/3hK5jkHd8kBs9nxC9o5kDPWrzYy33K5HofqRzPTCyxZLfCFhop53akpsdbT2tPurxQtdgD79mxKRKCQkKUu6tM4A?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797607380 | 1797607380 | 5584361987 | 4.598479 | 1.587679 | B |
| [+8s](https://explorer.solana.com/tx/5kqrzLt85Ugwimf2bCb96Cm9uMj65nHzs1PsjnwGMNGE2PuV53F3pvNYKXB1gh2EuD6uaWG4C87Z7JvuqBznMfCi?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797607384 | 1797607384 | 5584211190 | 7.875803 | 3.466603 | B |
| [+12s](https://explorer.solana.com/tx/5zzaU89n1fRbhbWwS6VXydmHRSGhP5MJnKjXmk8Fyk57gUcccjvJJcFdyUQp38RQNJgaLW948iKt6a6CWVq1SVHN?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797607388 | 1797607388 | 5583468226 | 5.552321 | 4.709221 | B |
| [+16s](https://explorer.solana.com/tx/TcC1LJ2QtB6nQ8qdmRkdrKB6NwUJQv4fYqPPvtG1kDrTXaxj9xNBtSFPwxNhR19eSot5LshcR3NegpkYo3vKuwb?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797607392 | 1797607392 | 5581462789 | 2.071631 | 1.714369 | B |
| [+20s](https://explorer.solana.com/tx/S3jHC6gHhVdmZQqWgaimCTgEZRDeNgrBTPuHFc9RfVqHrQNnsqhD6qpcUNuWfDBSpMUewwWLsKQYvRzLci7UnUW?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797607396 | 1797607396 | 5578465053 | 15.696294 | 10.425994 | B |

| Device Wallet | ER account | ER accuracy | Mean error | Solana devnet | MagicBlock EU | Finalized devnet |
| --- | --- | ---: | ---: | --- | --- | --- |
| A · `7C2znfaRy4gVtJxRzivz57cRTK86UFtnzcDVcNnoWGFt` | [#11000031](https://explorer.solana.com/address/Gyc5TYD12QGCbKcf1qQddtsi6QeWK8H4bPZSF3p6wQvS?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 40.35% | 7.158905512 | [Delegate](https://explorer.solana.com/tx/s13ZPZHhkyERbouV2rqVHXimN2rcHZUZ7pnkjhuRQe1EwRxqfuf85K2eQGJZWfhsbrfVhMS5NYzs6FuZicCpRee?cluster=devnet) | [Commit](https://explorer.solana.com/tx/3B4zN9vT49che36DejFqirPFuUFj1tzesPKAGG7kdj3kt252KUxVaqFM1d6VVt8E9upYkdHdkKVK2gXfV66u9c2A?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/FiVaMzg9LzbMRLaJpFMBbLP9eFY1mJqHLRB86Mr6mqPonNsnQayHFYZNzFKA9Qv9geBX1tryXC7jndj6jr1JG3s?cluster=devnet) |
| B · `GQP92UBib8YtbLZQAS7CWYJm7k9hgqVAGv3UHJEzVnh3` | [#11000032](https://explorer.solana.com/address/57gFYnsb37wwTc7XYjarhyzz3z3tUEnx2q8TjNPNuZGq?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 63.50% | 4.380773258 | [Delegate](https://explorer.solana.com/tx/4hWCH4mAhSNPkN9SqmLGgw5GYUL3ij3FSuWVPjmZQwZU224HYgJ3sHfzEzqM6xtsGM9PdMSjAhaU2SFpjDUvVG6w?cluster=devnet) | [Commit](https://explorer.solana.com/tx/4r8Sc37xcbM5b93tVjBow8Ce93SGrh2Y1fBZWb4yTbQGaiJoL9J7cRMXVyHs8N6zSRPJTJbg5aTy3jTEwT3WyPRt?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/4x57yA2GrZRkHetzBXoEvuXAyhKPyKFFq2sHbAYTezymzCuGsXa3UeKKQGqjCJZcERRC7vkyBujn4UFBjiRwaBSo?cluster=devnet) |

**B won by 2.778132254 bps off-chain.** The final lead began at +4s.

## Public launch QA

Room `5d007c62ed61479d9b780f167bcea7fe` · [Signed capture](release-qa-receipt.json) · T0 `1797605623`

| Paired ER transaction | Target | Published | Raw price | A error | B error | Leader |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| [Lock](https://explorer.solana.com/tx/4NseJHFcgP1omx7mDT7RnsvBuwmJpveaFdxtLtkeaLcxnvytbbu62CogNc6njG4m3RB1e8u9QXkFsg99ndq5rH74?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797605621 | 1797605621 | 5563517577 | — | — | — |
| [T0](https://explorer.solana.com/tx/2KVUUpdhtfqiRqeXm4bynsA87bfczgRGHhvD5mrD1nfHwnwdutbfodfz1HFYyMu9Mbci63DZU7mht2YCrRA8sBKf?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797605623 | 1797605623 | 5562570047 | — | — | — |
| [+4s](https://explorer.solana.com/tx/4xtrBRid8FyoxEV1zjoGdX1Ta9cgV1bFq3Eam1tDS2A17kY7so2C58JkXUTdc7qQHr43W9DSjZutWDViHvXt34r6?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797605627 | 1797605627 | 5562500113 | 0.083678 | 3.276222 | A |
| [+8s](https://explorer.solana.com/tx/5jJNkEC74KRG8Y6NpBgYaFinnu93UajAN1cwWcCVRo2MTnwadHNDRSvcC3AQR7iqfLHKeYQXkKAWPVMecJ74kNfN?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797605631 | 1797605631 | 5568117197 | 10.181679 | 7.099179 | A |
| [+12s](https://explorer.solana.com/tx/2UbHLAG7FMTFe9YTW7ggwZJAsNvd6ajqz5bQUXKuG3cjphfYqsKTfHyWKKnKFJcWfRgZzTfqrVRXHBRc28pB61v4?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797605635 | 1797605635 | 5572188023 | 7.301626 | 21.624626 | A |
| [+16s](https://explorer.solana.com/tx/3WgLxm2LqmDVnTNSviqLyVjftoNj8wKa8XfVLbct9qLkekX1Lv8hKtgJvi6pcbeUDg9tNXmUTdpEKv4AaYnUtuxu?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797605639 | 1797605639 | 5574110828 | 10.643910 | 21.797510 | A |
| [+20s](https://explorer.solana.com/tx/3Vh1ZM1erQ8RPoJ1L7cCUSTJP4asE6WR6ootZxAMSUpzG43Gmd857prwfYDfx8MoJTBTT3WZz7QRxweiQmNGBCiQ?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797605643 | 1797605643 | 5571320488 | 5.627632 | 13.631932 | A |

| Device Wallet | ER account | ER accuracy | Mean error | Solana devnet | MagicBlock EU | Finalized devnet |
| --- | --- | ---: | ---: | --- | --- | --- |
| A · `FFHtgRxL4kCYhAd1ENikTFmqpn3HURTqCsmD3svRzXWw` | [#11000029](https://explorer.solana.com/address/C1Zk9EKQ2q44L392Q5yKFkoSLBc3Mtehc2dYgJssaPPZ?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 43.61% | 6.767704816 | [Delegate](https://explorer.solana.com/tx/2NuxnJiKYByCm9fsKWkVQGdyk5759x4E7WWfVHyz5LnDsGohW9coZJSFDjAu6cMDMpu5DQZx3iC4ug8sTK2D1MV2?cluster=devnet) | [Commit](https://explorer.solana.com/tx/jJXm25tzvruodQ4JfqkFqJXPKA1x3GVKSER4Lfbq9TzVqCcST78tNNazzpbp1YmiXytQWX5hGKLMxoqV1z6yj33?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/ePRupMq2f7qqrqhAwVQr2GtdVr8szzY3cjMSCJKjqekP4xRs7B6wKM5CAaJrh2AfNUnWQ724rdFUQ727HyTiBGz?cluster=devnet) |
| B · `5ZGL215fMuCdAz4GjovT9ktpozy2mZjP4MTPqWDQ9tQC` | [#11000030](https://explorer.solana.com/address/Hy4uoGVjLVWyGVRYDQ7FEC1mdycmpF1CcKLcKGmh5S2k?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 0.00% | 13.485893801 | [Delegate](https://explorer.solana.com/tx/2Hw4CUWfxUtXUrTw99mFDD51KAwfYHuwiSRFUt4E7DiJJ2KG6kHvJWonSYfXb4QePHHb18Q8uvZDndCKPSWRTW1B?cluster=devnet) | [Commit](https://explorer.solana.com/tx/2BszRto66GUjhkeQgcXQkJADZ2hu2Md1HZrWpLLWxRbAnzVGJngdiaygQRbTq5ZB1CZz6zuJvwyJNhKTYBAVh2dX?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/5p3hmraccsf5RjwMaaApQEvQDH82jX66UckhhMYwimCMpV8WpNsxY4mXUN44WVFBcpVurrpFE6t8MwATYcasYb2s?cluster=devnet) |

**A won by 6.718188985 bps off-chain.** The final lead began at +4s.

## Release candidate

Room `bd3a6b4e45074e3795d6b3e2d1740881` · [Signed capture](rc-receipt.json) · T0 `1797591426`

| Paired ER transaction | Target | Published | Raw price | A error | B error | Leader |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| [Lock](https://explorer.solana.com/tx/ZUQLCQiPHF3ddCCpy5pGt2xEoavKqmHj43smbQgGQHWqvbXvJg2hPKgoQYkHTGgqbbnsAuRTp7VCiXXK2pQErmH?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797591424 | 1797591423 | 5537124518 | — | — | — |
| [T0](https://explorer.solana.com/tx/5PnaNp6vbxhm7tfM8ctb2NPESHPYRSXMSwvWTppUrKndmLgmxpUwRNkVZtKNK8nAk6yPygKgtiDFyh7wbmkpFRta?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797591426 | 1797591426 | 5537006399 | — | — | — |
| [+4s](https://explorer.solana.com/tx/5pYcVEQTFmVBhddWkNCHbWAK994bzRw9zeN1QoTMA5S1NKEPw9cHv6DJvvorYBHTy2jPRGS7PG97nEbWi97NEgE1?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797591430 | 1797591430 | 5537298486 | 0.678618 | 1.722282 | A |
| [+8s](https://explorer.solana.com/tx/q14bwWD3WcKGQWj51BB9pJRmKb4jWqyYn6AEEmmMc43fZ8grip4faA29P4yRgno9kpL6WW1CXRcPmZXdt5k3KZ5?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797591434 | 1797591434 | 5536921041 | 0.003059 | 2.218059 | A |
| [+12s](https://explorer.solana.com/tx/3Dck1opTip8bXAciUjSPzhGw2yLRDREK6mZBDC6YsBJiz93mPbyJ2cofwkoALDR2kWPJVmJg7RHzA23Kq5vU3PHq?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797591438 | 1797591438 | 5536303849 | 11.045826 | 1.525574 | B |
| [+16s](https://explorer.solana.com/tx/yo8v7GFxWrYUCq1yQbTDmUtWCsjUWddKVy344hbWZVZDZbc8B1MLtkUey7ZmNobz775asqSRfmji1uFbGxi7uvQ?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797591442 | 1797591442 | 5536000000 | 11.709987 | 1.234687 | B |
| [+20s](https://explorer.solana.com/tx/3Wr6SdhSEVvaM3NKb8DXkd2YeX8FxTQRpMRWWWgAfyDXi3N5tMSztTbg6cyHqzwYWbGDnTD1424ierVTcGceFLpJ?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797591446 | 1797591446 | 5535364404 | 12.857892 | 4.506792 | B |

| Device Wallet | ER account | ER accuracy | Mean error | Solana devnet | MagicBlock EU | Finalized devnet |
| --- | --- | ---: | ---: | --- | --- | --- |
| A · `2T9yctf4cBQUKmyeA1SKbh5JVF1uG7PDtA5yMEmhbmNq` | [#11000019](https://explorer.solana.com/address/3XVMmkMJ6a7wouSW6yxJjzYAtgkLFe8uUyf84v4ErBip?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 39.51% | 7.259076522 | [Delegate](https://explorer.solana.com/tx/cEAY1eLuSWUb8X74WqF6vddGKMt61LGVtw7D39zPzMYVvXj129vMyqZU917ZWy2WKqHaeEnMrRM8rGoisUh6Kni?cluster=devnet) | [Commit](https://explorer.solana.com/tx/5PvM9VUrum78hz9zEXn4Z3NTBwWcobHq2fuxEMsDtBaxtztW3t5HqcDNaYYoctxKdixS7oX5SjNfcWFZR4a2bPvj?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/fnzJwyCJJN18Top1EmJtykwhwFF7PhZHkLsBWaQMtKjs9Di12gpeQwwbnTVDa5X72824VTmh9tbcqfmhb25Tvmd?cluster=devnet) |
| B · `AgpQsvkCbQztB98LRL9KvYuufN2JnYdHzZ8cJaG8yqHf` | [#11000020](https://explorer.solana.com/address/EC3pG2F83qR51bTB2qgDEWtp9TnS7UUB3n1AqPnVz2k9?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 81.33% | 2.241478794 | [Delegate](https://explorer.solana.com/tx/5C9VdN5smKuzKdXEMheJCScTAubgGeRFFoKR6Zu61ktKYrcot4sXJRP3Fkv2pkULWAYyNjoFQVerdRyUiYtpDAHw?cluster=devnet) | [Commit](https://explorer.solana.com/tx/3ecf5swCg1TcRB619gbzPESaDsewR4pQc1PJujfL6WkY8mZyaD4KCN6JLbfWGbSYjTTufvVDbuuGLzqifoc2RuCA?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/5AVjtnuFVALzLkf2nNaa3xhwk4TnBf28N5ZPuAp6hshAi1Y2jbCsxX5dvF6jwidFWWJazN5vqTLGNoucZUB7KmCk?cluster=devnet) |

**B won by 5.017597728 bps off-chain.** The final lead began at +12s.

## Guest duel 1

Room `9e8db4eab79c449db28687232c129efb` · [Signed capture](guest-1-receipt.json) · T0 `1797586794`

| Paired ER transaction | Target | Published | Raw price | A error | B error | Leader |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| [Lock](https://explorer.solana.com/tx/5U3Phx8seDietNsHCaZJ15TnvijZBfLEMJz2uLT5tiUS7RVZALLpgiy1xG3rRnmF7eEtGWRz2FzsPHHGEWMSREWF?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586792 | 1797586792 | 5525900065 | — | — | — |
| [T0](https://explorer.solana.com/tx/4p322mX7gHmzYXZVqgf5CHRPoUuHzgpXawmFuCEgK5SGXEsqUspv4Zs4FQyBigpNS5ZjzASa5JqFhwuZ5jn7dQhR?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586794 | 1797586794 | 5524417450 | — | — | — |
| [+4s](https://explorer.solana.com/tx/2kodwY914KvVCRha3Fiu6RH42WNWvZkPVLTLBavtnuFQtoW1xnRAJ4mLfVZ25dapRAXAAV4puiPNKKFgsjsCpPrN?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586798 | 1797586798 | 5524048497 | 6.762641 | 1.332141 | B |
| [+8s](https://explorer.solana.com/tx/28G9uZEY3T76iDyJtKtw9JHdY7Eex79bjSs1ACf2Vou6cpwTTtXzKr4SCMDYP2HPir4Gr8RqfD5HTzDy1WHqA4kp?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586802 | 1797586802 | 5524916740 | 2.944788 | 0.903788 | B |
| [+12s](https://explorer.solana.com/tx/3PMZSesUu5EJr54B2ux4GX2VE8BAuh2jQNXw2VgQoDr2CLRVxGTfhGB1L3vemTuAwfyasud1hGaZkHbg49mkmMS6?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586806 | 1797586806 | 5524940636 | 1.475757 | 0.947043 | B |
| [+16s](https://explorer.solana.com/tx/5xHVz48Ee2MCMxebSkbuStVicuGdetpHPCWFXTn4Rk1o7EfiJJPr3GHBSEr9gGRmza3iY3TEn6LCS8E7ZpPSN74o?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586810 | 1797586810 | 5524937538 | 1.089265 | 2.941435 | B |
| [+20s](https://explorer.solana.com/tx/4RfXhovzkP7Utu8P9U2DBAoCTiFCchoN3C9kCjLfmd97zvdspJUtZGp3UCE4YHHQUrKNbfTCGoLZUo7LLft2oivY?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586814 | 1797586814 | 5524779734 | 1.627413 | 0.655787 | B |

| Device Wallet | ER account | ER accuracy | Mean error | Solana devnet | MagicBlock EU | Finalized devnet |
| --- | --- | ---: | ---: | --- | --- | --- |
| A · `DHCtHXT566hUubeHMHxbxysmAPYJv4838PLd1mNjMYBc` | [#11000015](https://explorer.solana.com/address/2sjcxsSBVWnmhC5HEWKYuyWUEL8SrG97PXXZWqJcxzzt?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 76.84% | 2.779972861 | [Delegate](https://explorer.solana.com/tx/4GSxsXX76bgP87UnD1qPNrHRvjDUFC3zSZhKBFWieabfxV3hAirAUKX1fyCtvqUBSg2Epx71gFLG7z8t5WX7V9AZ?cluster=devnet) | [Commit](https://explorer.solana.com/tx/5ueqUb7sopHjD975yVXXQcBWo1Z9EviUvoPEbtDHQPeGNUxzV391oDNdxbE5TtbdkWjNadxbcetYtVEBv4L8uQEi?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/32wn4ErAjD8fTujXdPg2dtzCbBoqhitLPVVA2GMj5ziuW91hshDRyWPPSNBATWHaLqFBRP9yAaS7Si4xcgHqh1ss?cluster=devnet) |
| B · `uMWdjxtSAeDvAQzAHibPZ2WLHv3xr4w7di7DytGM2oK` | [#11000016](https://explorer.solana.com/address/s3rwW67CCgUMmVrBehM6w7swkFSMc61S1d5YBzhtStJ?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 88.70% | 1.356038719 | [Delegate](https://explorer.solana.com/tx/kV8uYvfQJz6qQWTQKjnvQHHds9oneET2xpxZXQ7BhdLTkD5AFpFgCf9ApdKZM4RoXYHMw3YN4k3Vd8YUPCsayTY?cluster=devnet) | [Commit](https://explorer.solana.com/tx/4UrweLv21AxakFkaXjdtzasYWsqFYxq5ZHe5pxu56TBPzmWfovwohQcaqjmqFiCrveYGt149HJbu5FW4Cdf6cp74?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/3veEDN8FQHJHvaumTLvGyfyug7pgy9DSUnHQh58f5txCrbARBgB8kC83xCx1g7QGa7EEsvBjkYG3NTFzZhgYQDLW?cluster=devnet) |

**B won by 1.423934142 bps off-chain.** The final lead began at +4s.

## Guest duel 2

Room `10899f2a07c04159b3ed9346ab75a199` · [Signed capture](guest-2-receipt.json) · T0 `1797586829`

| Paired ER transaction | Target | Published | Raw price | A error | B error | Leader |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| [Lock](https://explorer.solana.com/tx/EEnZp3UDMLSViD5ayhxBFnSXenGE8QjV71hTzSo484MLqNSFu6zAWMa7pZu6T74kNCh4LLTT5B5CDV1QfX4Lmui?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586827 | 1797586827 | 5522903645 | — | — | — |
| [T0](https://explorer.solana.com/tx/Z651CyoevSrC3JqjkY6aytpoBscHMHuE7S1aQAJTp67zd6yXNsMhqd6bLv4Fn61YHR5HoVbgnmvGwjPULgoe1fd?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586829 | 1797586829 | 5522891362 | — | — | — |
| [+4s](https://explorer.solana.com/tx/CT2aWw9mWy2ePeifnHykohfrK2TKBMk6nWh7xcBdn3j772q5BBQLWDV3zFqWwreBdWhskw39KDam81eVfBGRYdJ?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586833 | 1797586833 | 5522903645 | 6.855140 | 2.227560 | B |
| [+8s](https://explorer.solana.com/tx/5b689xqkZmEG485j8hSYrdtKqzM3uzjaVf1SZMZUBnxdcEeegndjrp3EfaGhhUYMc1i5NCwP6CGHQXUPst2e9UQH?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586837 | 1797586837 | 5522921553 | 2.558135 | 2.009235 | B |
| [+12s](https://explorer.solana.com/tx/5qVZft8hsugWSZtuVXaAf5k7wpHEH1yegXCSTWcadh3CwgPvPmG6M3BzhC6Fyzk5pmFmn65uZBmVUhcBsFMTc94b?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586841 | 1797586841 | 5522935543 | 5.159304 | 2.874396 | B |
| [+16s](https://explorer.solana.com/tx/3UcgqLUsnx9N9Yx1od91xhhCvsfM8nx4vmQZYHSCvUdbiyT7iKK1xcLVTFrCYBBLZEZYGTpM9SF8nmwTdGrnDfxf?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586845 | 1797586845 | 5522246983 | 0.603842 | 0.583842 | B |
| [+20s](https://explorer.solana.com/tx/43GjkG6axKfUpbMUameTC3dG29vFbfCDCLqfFomcwmkNUBdt14M4uHQcVAjxKyWx5eMCJU1ho5h9dsbUtnZJHUc3?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586849 | 1797586849 | 5523008367 | 2.630955 | 1.329445 | B |

| Device Wallet | ER account | ER accuracy | Mean error | Solana devnet | MagicBlock EU | Finalized devnet |
| --- | --- | ---: | ---: | --- | --- | --- |
| A · `DHCtHXT566hUubeHMHxbxysmAPYJv4838PLd1mNjMYBc` | [#11000017](https://explorer.solana.com/address/7nFCfTXAsJLoCiwRk4xa2fqpiMLgJdE165STj6YzLx9B?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 70.33% | 3.561475110 | [Delegate](https://explorer.solana.com/tx/2DCN6ikRyb4qzFvM5S7ef1DJZG5mhKaSCFMQh9yu3qzrEib345qzPsWW6M7jJz9A8FbsgAWjhHcQicCFHJcxZg9h?cluster=devnet) | [Commit](https://explorer.solana.com/tx/3ET1WLkFPxG82utewcyDvKhQW6DUsnA4CrtcCQLDAd6Ef6aWSCUiBNGHcV76H6jQKKu6EjfU1ij1c8K5DeoXYLMV?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/2voEspXtrtc1pqvHPqZxAamppWJU73tC3UMPYD3LrtTQrEnniJk1QEnmgKkAfpv6YDSijuLPFjCDxrDWUkyEKrnD?cluster=devnet) |
| B · `uMWdjxtSAeDvAQzAHibPZ2WLHv3xr4w7di7DytGM2oK` | [#11000018](https://explorer.solana.com/address/EyijLNg3zKWKosCEYFVQVLqJpLdbUmzvXN8fpXtEMErB?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 84.96% | 1.804895657 | [Delegate](https://explorer.solana.com/tx/25pKWwU2Wj563PCTCTAv1wR74AnnufBFxHreUMzymSKf16H4PJiGXzFuq2rwB6yC1xq7es3naXSVDP8sbZ9jLMCf?cluster=devnet) | [Commit](https://explorer.solana.com/tx/2hu4kPPnLK6oFjJTWr9Nx3gM3jsm1MLxHSUaMQLp2T2V1VCVwtw7WrYYrrzG8ZM6UAZm7hfGgPGqMkSks3VMMNjh?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/58azdtcMAdNRuhio1Dt9VwrYZ2Lv6QvP32f5ARND9Tc3N2JpAT6JfmEKnyu3FgStQsBLFBSqK56g9htDPvAa6sUh?cluster=devnet) |

**B won by 1.756579453 bps off-chain.** The final lead began at +4s.

## Guest duel 3

Room `edd9a63cf8cd438f9a132cc4dc08507e` · [Signed capture](guest-3-receipt.json) · T0 `1797586865`

| Paired ER transaction | Target | Published | Raw price | A error | B error | Leader |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| [Lock](https://explorer.solana.com/tx/5Rgwi936Jgu1fi6nC2F2DVTMip8WiBvfsqxLavvtuFXXZf9MS748XyquHrfuHmZRscYCRw8dft9L9tkSYfsaAXK7?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586863 | 1797586863 | 5523500112 | — | — | — |
| [T0](https://explorer.solana.com/tx/3oHAgkNc3mSZFuy3PDX6T5Q6voun2cbcQRfi7rNen39QgYZQZ92ryeYMpv9SqX8gi11ZZdu82YkHUzNRTRSMMXHm?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586865 | 1797586865 | 5523500112 | — | — | — |
| [+4s](https://explorer.solana.com/tx/5oo4hx6PRWydBmnmpYKomQyD6oPZ9mGSmEJbX1Y1nyJ8mSc4KnSR5CQTfy9hVhkcXCPHGaYwFXVvUM6M3isT6heP?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586869 | 1797586869 | 5521943751 | 2.666608 | 4.817708 | A |
| [+8s](https://explorer.solana.com/tx/2mR1n3CgsyV9kWEn9aThBpfGAAsepmxBayUJUf2e2VEX6rnCK89Zb6MWudegUrfmGXULqmWGjZHv5ccS4QpNXvc2?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586873 | 1797586873 | 5521859768 | 2.818655 | 4.969755 | A |
| [+12s](https://explorer.solana.com/tx/3rGKVeiUz9ERyZgFNcbDp55jf8g1BtJBW7Ya3AcULghpJynJQnQdLpmNEaJqQWPxkcQ7kjUGTvHCRWPjSZHBxZbM?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586877 | 1797586877 | 5521904838 | 12.665158 | 2.888158 | B |
| [+16s](https://explorer.solana.com/tx/2nEAcyBfZZwvQedaBPUTAWrJWnLAEH5c8djP6LvUQgncKr6YceaBCRqs7HgqUY34E2M6WNNDtfPpQFXwzJm3K3RY?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586881 | 1797586881 | 5521904838 | 12.780558 | 2.888158 | B |
| [+20s](https://explorer.solana.com/tx/2kMLFfkmqszFhWH8BfM8UzCADyf3hZKY1Bz3J84mjkBxpfp36BqddQfoTYSzrvcHzMKy3bvwGrwLKJnR6xuFZrxC?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586885 | 1797586885 | 5521504600 | 13.505167 | 3.612767 | B |

| Device Wallet | ER account | ER accuracy | Mean error | Solana devnet | MagicBlock EU | Finalized devnet |
| --- | --- | ---: | ---: | --- | --- | --- |
| A · `DHCtHXT566hUubeHMHxbxysmAPYJv4838PLd1mNjMYBc` | [#11000021](https://explorer.solana.com/address/BQCGHtY5kUJxRBG59nAhxCCDGzRr7hu1zmWQmhxr4tpN?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 25.94% | 8.887229072 | [Delegate](https://explorer.solana.com/tx/zpxN9JaHF6aHvVo8Tn1fxABdTaKqn3ooG1U3WHgy8tsmi55Ysmjmr1ZkXWhceKYXyC8Hj9r4kEAcbobL91Rqts7?cluster=devnet) | [Commit](https://explorer.solana.com/tx/5qq8tzSDAFHZnCYu5hazf14gQkWwhUprBfdQe5r9FhzSoXm2v2PMGCrJkNaCVZmMdy75G3nY8mnX67Xyckuu18To?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/4j9zq6fdXiJB5BWQ3nZ9AMDNsKsZpQyUi6ja4V64gnSeeBzUQE4EHf5Hc6JF1xJqM2m2sDBowf9chW21ADWnFuvW?cluster=devnet) |
| B · `uMWdjxtSAeDvAQzAHibPZ2WLHv3xr4w7di7DytGM2oK` | [#11000022](https://explorer.solana.com/address/Gax23ysuNFS5sdiVWZajprvrYtCSKjLTP7JPiYuEX4oD?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 68.04% | 3.835309072 | [Delegate](https://explorer.solana.com/tx/N1ampvzd2QGRs4LBBynPczMnhivDBAkRYmVT8tMpUFejiz6VJmTLX1VpyPcqTby7k8252ep4HQUYS59rRkZbaxy?cluster=devnet) | [Commit](https://explorer.solana.com/tx/5Pfh7wCEfXhowM9SAe6qhGcGzGy2QSwWBRbiXpebtmfYGMCLP5mmjcxKuufQ7qwAUCzjTCkMdd7y9HLJbZRjYbHc?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/5ZkDL8rcDq5NVJuPjvoLSYsXmTvdN5wTK9XnYSdUFFKYCrXGqh71nJvguJUn8HJszxfUfuoR11wzA9SCD7CkMAt8?cluster=devnet) |

**B won by 5.051920000 bps off-chain.** The final lead began at +12s.

## WebKit reconnect

Room `c51d002222384d79a9af7d10c9d6caf2` · [Signed capture](away-receipt.json) · T0 `1797586625`

| Paired ER transaction | Target | Published | Raw price | A error | B error | Leader |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| [Lock](https://explorer.solana.com/tx/38kJ2dfiBX3XrtbJqsq7pZE9QR3iQrJ2t7j5GoZotDVSqEwq7CDj7S7hiEoo7HFH6psuiFHxXaLU45tFKqpRG5FH?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586623 | 1797586623 | 5532891713 | — | — | — |
| [T0](https://explorer.solana.com/tx/62BzADoiTFDAmEtbVCMtfgF52eLQpzegBWWgUm9o2P7KZ9sAiHVVt7Ds1AL8t7cyyofEmQgWyg2agJdboVMBjYzS?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586625 | 1797586625 | 5532871711 | — | — | — |
| [+4s](https://explorer.solana.com/tx/5yBR7UxVm8qFHp8ofsFBdW4j2PpjdsMK5APe7WhSfZWgJtC65ufUry5HYLzW1KmtPnh4V75bpNXrF3RxfT4uvyhx?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586629 | 1797586629 | 5532896860 | 0.134654 | 1.954546 | A |
| [+8s](https://explorer.solana.com/tx/coTP6165zZTo3Dp8eEQf1BWhWxaXtcqHHksYdB2ew7XY3qtY8w2zNR1BcQA9aZAxqQzWNCbHAD8PJ4E3ndMvkfK?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586633 | 1797586633 | 5532866060 | 0.078986 | 2.010214 | A |
| [+12s](https://explorer.solana.com/tx/22yyNXSA8PMaVwpc2H1bY5RPqFVbWPL5jX3v6yiqaMWmvwA8mDgN8T8DCgkPUP1Bj4SJD8Jv2ehCe919yjERke9e?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586637 | 1797586637 | 5532784519 | 10.009989 | 0.157589 | B |
| [+16s](https://explorer.solana.com/tx/3xXuZrQze6rkENwTFy3MF4EKtKzHzS5fM5Vur4ozxtUBavQ9V2JSGcSRJ1x7pivaVF4fCTpuKX8SfNzMTmYfJCmP?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586641 | 1797586641 | 5531871688 | 11.759521 | 1.807421 | B |
| [+20s](https://explorer.solana.com/tx/5phDaCsCkdo4bGbkpuFn7YF7Cxi1J1v9ZW7MAVHQLRYpFnuyNs1gi3NkDQWtyqWXDHF2q48QkEVgqBY29Gwu9oCR?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797586645 | 1797586645 | 5531875305 | 11.752984 | 1.800884 | B |

| Device Wallet | ER account | ER accuracy | Mean error | Solana devnet | MagicBlock EU | Finalized devnet |
| --- | --- | ---: | ---: | --- | --- | --- |
| A · `2jSXQP6XnG3DBWpcwtxFX1L5WZ8uuKMUhnbiqsM43qxp` | [#11000013](https://explorer.solana.com/address/7811YkJnBeVT6NksedJQxuaZ4qJsk9nwuwYt3r34Xywf?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 43.78% | 6.747226916 | [Delegate](https://explorer.solana.com/tx/2TdhvVTCKdDypyazZxavBepLbM6ZMdzNPAe6NS1Ryp5qFCqvwjGxZ3aMaoRPiM5zhZeb3TfQ2TbTMqdu5tqybwNT?cluster=devnet) | [Commit](https://explorer.solana.com/tx/372Hs9TGyvaAixRWRtWje5YhvzdEKhypGXihwjxLAMKcG7BgE3N4cEsWmXqdA1v388FufpQyaFQbj26WKcww1hjC?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/3pikhP169njxsrZRx4uatVKqH7oX8fhMEHJ5g5yU6AzvLmAFPEMLb4MUuYGN7Zsjg9WHzryLE5BCsZcxv7UFEeA3?cluster=devnet) |
| B · `FPCa2Z5NPoz4Vua6vB6ppV8KLBpzFm16hHygYfd9YBqj` | [#11000014](https://explorer.solana.com/address/CA72BBSowFgLjMrJmznSrCSu5seTpVywJMMwVinaEAKP?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 87.12% | 1.546130801 | [Delegate](https://explorer.solana.com/tx/5LaPxJDeMmayuoo3b48dqvykbBXdxFF7v2ca11k6aukmheR8VTiHL4zjV22zfSeWEarrZj5Cu4Ab5P1hd4hfDWJR?cluster=devnet) | [Commit](https://explorer.solana.com/tx/3sxN2TFMzDbqksVAcdmpCnM82LiQ2TinJ9HjGLqsmDiLqfgb249XBVTKAWUHKSQQmZBz833Qn3MSpqucu5wPKqQV?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/5XoSHRmFLfZ19dnqA8J6EKCBvvu8kx1yPTpkxnG6sawGxMXjHsxH1PwcRgV4WByTyfeH8Y3zv625y6A8iUUgCXeb?cluster=devnet) |

**B won by 5.201096116 bps off-chain.** The final lead began at +12s.

## Missing checkpoint

Room `d4478509d871463c96c82e44be2542ec` · [Signed capture](missing-receipt.json) · T0 `1797584834`

| Paired ER transaction | Target | Published | Raw price | A error | B error | Leader |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| [Lock](https://explorer.solana.com/tx/4XvAb8dhGYUuwuMYDr2dboupeaFkaHQcaCidaVtsuq6UEU1664Kut7hp5NynBoxzZXFA5ZEyG4L6PfeJonKH9eYB?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797584832 | 1797584832 | 5532815983 | — | — | — |
| [T0](https://explorer.solana.com/tx/4pjesoc43Yc4J7T3Zh2EULsr5u7rF1nwgqzvZAAPdUSHZYnDyK2MBgwEztjyX2k7iznZgCer9MbLUZcvbkYvTqu3?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797584834 | 1797584834 | 5532782680 | — | — | — |
| [+4s](https://explorer.solana.com/tx/2xsihE7GWdSBuEjS8zLLehbhtyLxeMuNi41CLi3r2C1kSAqe57HytU8pACyvVk8QVvZXTqLgcyr3YzhzosEFeet6?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797584838 | 1797584838 | 5532825402 | — | — | — |
| [+8s](https://explorer.solana.com/tx/4VNmx7LtjGsyJULDqfez915BFUdUMx24XmgxaAJEHL5WZFR8zg1kn7ubpuxu2DnqpPcVqgobtSaWnKWAMAHeK5vV?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797584842 | 1797584842 | 5531809829 | — | — | — |
| [+12s VOID](https://explorer.solana.com/tx/4JE7jZNityK5uNGBWJny1qfoyAacpuvisTpoCtBAwJnJhoP37dPzLufv8RRphCy5aE7d1QVaPa4Wbixu7yyjRySa?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797584846 | 1797584849 | 5531816636 | — | — | — |

Both accounts logged reason 4 and score sentinel 65535. A late observation is visible for diagnosis. Neither side received a final score or commit.

## Feasibility gate

Room `d240cc15752abb3e68b2db913fc3af7f` · [Signed capture](gate-receipt.json) · T0 `1797583325`

| Paired ER transaction | Target | Published | Raw price | A error | B error | Leader |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| [Lock](https://explorer.solana.com/tx/46W3rDto57Ka7ZQYD8XiTmZY3oFFnpbLhbBtkBXc5hojVP1U5uruxMUrFLWFZUZZbcsBeZtjP8ZCqsdVdchKWSqv?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797583323 | 1797583323 | 5532740041 | — | — | — |
| [T0](https://explorer.solana.com/tx/5Ry1b5T8rWr3ehnvXEJBXrqWTWnxVijH1G46Q54tCh5M5kudQ7NR13Pio5rP2iy5HE1rQx9djXwPiJTTnWaKuArA?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797583325 | 1797583325 | 5532747127 | — | — | — |
| [+4s](https://explorer.solana.com/tx/5XhUnVXnU8FQ5uoEytGcRM2Q6ohxaGK48PmPhUw9vgZMrFZ95m59VT8xoX7MG1jyoRxwmnd5ZN7YrySbmDeb4aS6?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797583329 | 1797583329 | 5532642463 | 1.799172 | 1.190828 | B |
| [+8s](https://explorer.solana.com/tx/2ety13WZfb178DRLFfdH8vpAN25rNRkzchjAF6Xr79octapTLhT2JDaKzMJ75vsmXAheWn3yLdnhxJqeQWSyfugQ?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797583333 | 1797583333 | 5532642463 | 1.569172 | 0.649172 | B |
| [+12s](https://explorer.solana.com/tx/4qbum1JpxzJPM69gSH4LSPDb4udz3MNaKST6hjPicqHbqLtGrfUVtB55aQvDFbSfDYkPP9zYhBmGZsAZTbb4P4n9?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797583337 | 1797583337 | 5532680764 | 1.950054 | 0.809946 | B |
| [+16s](https://explorer.solana.com/tx/NRB3tBdhQZLdfdUJyUpCxFdzSyX3BARqddCJGounrRw2G7azzRXaKq9iFhacwkDJybNyeE3z3yVxMxk8hS4i8iE?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797583341 | 1797583341 | 5532677053 | 0.103347 | 0.563347 | B |
| [+20s](https://explorer.solana.com/tx/2t6xSQNypTU2owWpT4AgrF39uY3LaVVTMyyrW1jVyh9aQ22jvBZE3MGckj98ZidcgJWXFFpkfy1xwQBJEj6EgDiB?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797583345 | 1797583345 | 5531700383 | 2.811906 | 2.351906 | B |

| Device Wallet | ER account | ER accuracy | Mean error | Solana devnet | MagicBlock EU | Finalized devnet |
| --- | --- | ---: | ---: | --- | --- | --- |
| A · `4UkJ17ZArodRSCDdQhjpaN353qLDGWpoQSqR6CQUqtAS` | [#11000001](https://explorer.solana.com/address/ELvE6i3Ls8nZtcDZFFRdJQurN75ZSsLVLk8e5ST22GiB?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 86.28% | 1.646730227 | [Delegate](https://explorer.solana.com/tx/4om9f8U1nEXiVWE71uyBNbyR7rsXxJUBdBFG5jFNG98HpxhozmeXtLMtQToUxjYURooJjD3VWi7DcNdSWMjjvHKG?cluster=devnet) | [Commit](https://explorer.solana.com/tx/4Zg4pAoKmbR9qmatr91NxaSZWMJozdyZFadmt3dij7CTfr6k7Fovfg5GjBA9Xm5jTT99VKxtXveEzEBUSr51rWv4?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/3EDAiSNqfPyRjymfLmp1mCUyynr49Lr9Fq3GcptdZ81MpJe9TJpvxs5xU8oMXjgcaYvbEWEp5vVKZZ6FGmaink6h?cluster=devnet) |
| B · `2wzPK3KbLKf8S4LBepmgBc6LPqV6RYRTL7wLTe26cfSE` | [#11000002](https://explorer.solana.com/address/AeggePN1QfU7KguEWUNHJrJtqSNHEmwd5T1iWUb4ss1C?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 90.73% | 1.113039823 | [Delegate](https://explorer.solana.com/tx/5rE4Y4Qik4yY1hVt8n8XPxBneqXdvrHa8re8PRkjq9iGNHX7A8hvLjUQ5R1AEo8bW44iwjk59bnzPMVRjZ1Da9ux?cluster=devnet) | [Commit](https://explorer.solana.com/tx/2c9DjwEjDo6A8aWEJUd7XYv376r3vKzqf7xWxRoTX34EJDP57QCy1hKJ88GESGTDTD26eoqRwFeRWDgYeL1rg9ss?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/533EKKLDni6j2kXHkLb2qE4pv1UYtF2r1TTR1APNyMyVpaqpHxtUAtSkLH37ZQLo1iw2Fo28tfbF346CRT8KTB7r?cluster=devnet) |

**B won by 0.533690403 bps off-chain.** The final lead began at +4s.

## Trial 1

Room `8c5a3c297c0d4b3b95b3c201e29af017` · [Signed capture](series-1-receipt.json) · T0 `1797585666`

| Paired ER transaction | Target | Published | Raw price | A error | B error | Leader |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| [Lock](https://explorer.solana.com/tx/272BE7QPVgUd6Yjv8juRHRZhvEuWajxW7rAumLGM38YrKj1ZbUvm8Jwc1ydgvC3QaEdsAo8rmujgr7CaeQVtA2t3?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585664 | 1797585664 | 5516788947 | — | — | — |
| [T0](https://explorer.solana.com/tx/zgtLaeYzPMZtCzWUcPCuwdXVp7iix89DMCVpkQtzyMDEFrfhU9oz7b9SEzHTyTmsWaQmwwhKyuCeZqpyZTTj3B9?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585666 | 1797585666 | 5518820885 | — | — | — |
| [+4s](https://explorer.solana.com/tx/5yoJfGS2M7rpN1zW8tomfEiAutsHKgNaWZaSyJSa3ypcEsnshXeXLD7meFtTNHNzsRe5YBQswMJzpuyVNggVYybw?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585670 | 1797585670 | 5518825535 | 7.438926 | 2.008426 | B |
| [+8s](https://explorer.solana.com/tx/3RYUJqTousKp8aWS6WinudBoV9Rqeb99e1nELLZjqw9TZUFTKyTEZWQvqSnbMUFtdiRYzWzzDk4yh3pNYgwvrkv8?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585674 | 1797585674 | 5519768028 | 3.757205 | 1.716205 | B |
| [+12s](https://explorer.solana.com/tx/35gj358rwtYP8iGu6G2VxUEmQRb5fLhsrgJY64a2rtYL75HZzphD1X65XheBwqpavybAdQ2kJRYNYjx19Jn35wFX?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585678 | 1797585678 | 5518825883 | 2.413744 | 0.009056 | B |
| [+16s](https://explorer.solana.com/tx/32yykppmFrDXN7A4RDgYKxgxYjwnLN4haPkJePMvcpmv5tRuQ9nMes8gW7vB2T9RxTNdC9VMUV8HqwFtxbZnFF5c?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585682 | 1797585682 | 5519341170 | 1.087953 | 2.942747 | B |
| [+20s](https://explorer.solana.com/tx/EtQPeh64r9nc22BtwEaKN5bnv8rLHcxD5Q6eezZvoBYsenS6bkVe3vgBFopFQumgDgjfLLo47oJGkETc5uaoa61?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585686 | 1797585686 | 5519785805 | 0.534783 | 1.748417 | B |

| Device Wallet | ER account | ER accuracy | Mean error | Solana devnet | MagicBlock EU | Finalized devnet |
| --- | --- | ---: | ---: | --- | --- | --- |
| A · `DzET3bmMoBz1euFUw9u7ygByJjzBig4o5DX9nYjCqgym` | [#11000007](https://explorer.solana.com/address/7LFvN3kWCzAQXQk87qBrGnTzZgiu2haRBGKjb55Kddn1?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 74.62% | 3.046522234 | [Delegate](https://explorer.solana.com/tx/66SwDdigmckfgUa3fAztUD6xcBBQjt1wCdrMmV22Jq6S6rhaEaexUbxR1jKaY8NDfFEwEKkmhzieu85jP6xmFmnU?cluster=devnet) | [Commit](https://explorer.solana.com/tx/56M5PP5zY7Q8kNAKvXo6srYAZqsMUKsnxgVsLwsxoxj5Ph2nFmCQjuui44vjmWykDxojNHFX8LQeNa9Eb1fKazJT?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/5yUWbfA6jxyzB2DQVxEYt2BUASNCgnjCDpgL3h8wk114a5ojQx4tqfgeTddVyG6doqiQCdMciA3hd3SaurV5kjQj?cluster=devnet) |
| B · `ExY3DQtsPuuPxRo4CQYybbDgG8rfKuGpmfx98fPHUSJg` | [#11000008](https://explorer.solana.com/address/9zruZcFxDQLAZYJX4gXpwFjB2s2xLnvzPHo98yuTKKzf?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 85.96% | 1.684970196 | [Delegate](https://explorer.solana.com/tx/5KHHG587UrJekTKVVE1GumbTv7TXrgZCf24My8cVdu78UTqNcD3URnv6xCF6W7Vt52wEJn9gq5dDEGZ1idJTXNov?cluster=devnet) | [Commit](https://explorer.solana.com/tx/w1h9oNKs5rCQscEDo9uos64ddL8FLevxxQ3kqRrFjUo4ZAEoFk21Mgi23qkLe2cgb9znfdgVh8MFuNQxTKmkSSY?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/Zv4qHvuezWK1aSSSGb4xqJaFBfzedNGFv1SxSd48Wippbrra5XN1t64xzKybB16dFFrV2tSd5CcJvNrgXp9ayhE?cluster=devnet) |

**B won by 1.361552038 bps off-chain.** The final lead began at +4s.

## Trial 2

Room `44b1932ecbe843dba97179139ba557b7` · [Signed capture](series-2-receipt.json) · T0 `1797585703`

| Paired ER transaction | Target | Published | Raw price | A error | B error | Leader |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| [Lock](https://explorer.solana.com/tx/x9gJAtYwkAeZ7NMDhFiYdMQtiRkC7c17xoUrHwYqf8dvzcMhqg7wBxPVRcoMHGJhFNLVtNqosWjg9gJuHCZwdxq?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585701 | 1797585701 | 5520768842 | — | — | — |
| [T0](https://explorer.solana.com/tx/3JstWUPENcor1HsFMa752fqzvPPBTWi5G6Ro8JZ7eSbisJhAAW4h495pnpUJTFHMN2Pp5urF3VLWRZh4cpFebLpK?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585703 | 1797585703 | 5520784597 | — | — | — |
| [+4s](https://explorer.solana.com/tx/4MmSQNU9ndhSjxUdAh6t7jRh3WJRBegWy6ksR7NoubxWo1v9apzDrZpbQCVZomEs2NSrExMTxFjSYnx2mJevRQZV?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585707 | 1797585707 | 5521783378 | 8.642029 | 0.440671 | B |
| [+8s](https://explorer.solana.com/tx/263X8bMrMcg7FFg9EC4CMkmFCAnvt2X85m3z734Y2zAa7KNGzT1k5CJJWrFpRLX8rSdRK1vvVkfjYJqRRw4W7UAL?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585711 | 1797585711 | 5522680021 | 0.820451 | 1.369351 | B |
| [+12s](https://explorer.solana.com/tx/3unYi8D2bvvtd6WCYU2hAq8Josq8yxzwv3cpHSoz5GP4KamnEfqeK1bRwUx93NV7Kz8z9XjJNEDTg9VXWrmsVE2s?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585715 | 1797585715 | 5522337555 | 2.426370 | 5.607330 | B |
| [+16s](https://explorer.solana.com/tx/589ijb4bPZ5GaAZxEv7U3CMeEENfhK9Lbd118c5V4AKfQoaTxfiapVgAAYiPVVKyDtinqCV2f4LT8q33Ycbk56RJ?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585719 | 1797585719 | 5521821911 | 2.441825 | 2.461825 | B |
| [+20s](https://explorer.solana.com/tx/4jGSg4ovTsgTfeZjUbRCzR3YcH84t1SMiL2akKNwc2BTT81hRLxx9dzDrSoNA85FheGd3QigabEG9sVMH68Fe5Aa?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585723 | 1797585723 | 5522420737 | 5.382701 | 1.422301 | B |

| Device Wallet | ER account | ER accuracy | Mean error | Solana devnet | MagicBlock EU | Finalized devnet |
| --- | --- | ---: | ---: | --- | --- | --- |
| A · `DzET3bmMoBz1euFUw9u7ygByJjzBig4o5DX9nYjCqgym` | [#11000011](https://explorer.solana.com/address/HKit4Bwi4R1YErqhLsvTqqrh4YV8HPkfsswuBs2z3CY9?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 67.15% | 3.942675088 | [Delegate](https://explorer.solana.com/tx/RSdT12HG572XScz6fA5uoZ6i7QwXWAL1f6wXT515Caxd2Myp5NLYeo3VxR6KB3ddDrdUJa5iXCN8zjZ4Mj46VZV?cluster=devnet) | [Commit](https://explorer.solana.com/tx/2T4P8Mkj9Q5icy1GebFShbTPcEBC1QeN2XaG6mD6RJbMeKjpaqf5H62p8wT2AAaoWXrjofp6ainQU1Pm2rcazp91?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/5LnCGuiTKHuUZrpgXiEXrqFaQeHa4BeQqhRFfZzrUauAkaDWW9ZBQdmUPv52fQP5SUH9ApiCChoLFmsXTSf4AgXb?cluster=devnet) |
| B · `ExY3DQtsPuuPxRo4CQYybbDgG8rfKuGpmfx98fPHUSJg` | [#11000012](https://explorer.solana.com/address/FxkBkQwnNbJx2rgVW9duJJDgsTFRsiskvUEENsLzYa7q?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 81.17% | 2.260295553 | [Delegate](https://explorer.solana.com/tx/3gf7kkJF5A4jEXeAAYWRiNc9g2FvdXPHysoq6FZS9VAzhZRPmwcHqKwEVhRr1QCJQaZ7Bt4fgs9C2EjBtikdDdKf?cluster=devnet) | [Commit](https://explorer.solana.com/tx/4fkDq3oiEdj3djheoNUUMgw4hYJuT5dGTiAyDnRYzCHXiJgYAcrimz6sC9nZ1Z4r59LnaQRCC6DgnHryweHcCz4f?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/3SSRYWshabt3tBGDjKCC2mBjp3S2XyKQ7t6WYzig6q6QGsmKni26BUw9XpYqnbhdm7pengsjvq2aKD8YYW33CrwQ?cluster=devnet) |

**B won by 1.682379535 bps off-chain.** The final lead began at +4s.

## Trial 3

Room `f6617ac9c59c4b4dbab5e676eda7f9e8` · [Signed capture](series-3-receipt.json) · T0 `1797585739`

| Paired ER transaction | Target | Published | Raw price | A error | B error | Leader |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| [Lock](https://explorer.solana.com/tx/2e5A57GKpsztedp3hri8Nh6enzpW55xrBzwesFCvsmWzs9Ey9M761h7SvsSB8DkuU595EvyWGCUTx2qNwfJ4nqNf?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585737 | 1797585737 | 5522223607 | — | — | — |
| [T0](https://explorer.solana.com/tx/5vSHJvMZmB8TAZmdJRXMMfmg7Ek7DkJjmoC6LvhpKYx2U9WmYewuf4gG1wtcYce3LhknpVNpSk6PMp7ZZX9B5EZm?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585739 | 1797585739 | 5522276100 | — | — | — |
| [+4s](https://explorer.solana.com/tx/2MurPQvygWTgYhdrCRfCZ4fgZyagAira9vJh5ZEcBL7HESUrnfDo3d2D3aeMXJD7LsEb2GvpAuKKH3eRpAuP835Z?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585743 | 1797585743 | 5521821911 | 2.822467 | 0.822467 | B |
| [+8s](https://explorer.solana.com/tx/3Fcos6D1ibgMukbFNJYtCykTVyvC1nXbj56agkEgjvn8Xe2QnbjrBB1hwq6q77kmjY2S7BmZPyEC1Ns7rG9HPiVx?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585747 | 1797585747 | 5521821911 | 4.822467 | 1.177533 | B |
| [+12s](https://explorer.solana.com/tx/5hzxKxQzJQzqcR6HjEni3X9pdSM5jC52dMErTJqHA1BkCETTn2uWq1jfNPj46J8im9dnN99t4jgmeKtFVDidvicv?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585751 | 1797585751 | 5521786521 | 2.886553 | 3.113447 | B |
| [+16s](https://explorer.solana.com/tx/2cqPvrnSgH7oe9dG485yLpKFVuZScGGecgfsxoQMk5EDvFf5Zw3DWppfaNMVYvVVX52TWqsMdFu8UHRt6xuwhAFr?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585755 | 1797585755 | 5521783382 | 0.892237 | 1.107763 | B |
| [+20s](https://explorer.solana.com/tx/4tyh1xnmcckfeXwVE8kc4oyu71WhtMzhCHudijN9eLojwB48oAUG1xr2EQyAei5zJHxxSzY5GspbR2e9Q9btU2y7?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797585759 | 1797585759 | 5521821911 | 0.822467 | 0.822467 | B |

| Device Wallet | ER account | ER accuracy | Mean error | Solana devnet | MagicBlock EU | Finalized devnet |
| --- | --- | ---: | ---: | --- | --- | --- |
| A · `DzET3bmMoBz1euFUw9u7ygByJjzBig4o5DX9nYjCqgym` | [#11000009](https://explorer.solana.com/address/6CDX7BTGMf41QLdQ2BSWH7tfwaJk4Er66eZqhTc9YSTA?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 79.59% | 2.449238233 | [Delegate](https://explorer.solana.com/tx/3zyJtmiRt8fesQ4EZ8kiHt5mZCkhYbRRXPaufJsc684tbBca646YLLyG2p8z9DHWegnEaAU1uj3C52QRLTdVhgzd?cluster=devnet) | [Commit](https://explorer.solana.com/tx/26rWwoyCW1bE9gTa6q7gkg5qBweXBLtcRksqnbmBwVmuN99zSUcujcS3JJta8JcYgWM65csyziUGq5k5fp5jjnFP?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/4k4i9tssaCitcRWUGNsTjvtv2Buf7krLinFTNBZ2F49UQt9ncP4PFuFNUhGRQt17EXHF4UUBxoSaLR1ZctnUFt86?cluster=devnet) |
| B · `ExY3DQtsPuuPxRo4CQYybbDgG8rfKuGpmfx98fPHUSJg` | [#11000010](https://explorer.solana.com/address/8qkdqj29twyjDH4k9J8CUufY1jjVSJ2HqJ89MWmM1K7e?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 88.27% | 1.408735387 | [Delegate](https://explorer.solana.com/tx/2PaYU6TgWrmhZBxPbUYS7tPhFC9UcHZoMMCi9aSqZdG6ETTyMmZKm6H5a2bwVvwdH6Aeb6vBiUYHmyz8mr2aXBTU?cluster=devnet) | [Commit](https://explorer.solana.com/tx/635QDvsSjK7Y15aPxKDyfRScbzPiun7GtENzMNcdmW5QRaViWTossUUJrQTLjzJBNasZbSjXdG5JTpM987TYsntZ?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/2m78ZinWMHMrpyia1EMaNBL173ymC5rf3Xf5SLAy8shcsQkh2tk8RdpAPDVGe2e88pPYzVXHbCWEYcp23QaowLS5?cluster=devnet) |

**B won by 1.040502846 bps off-chain.** The final lead began at +4s.

## Local browser run

Room `503b59f3529340dbb5f848f1568bb6b2` · [Signed capture](local-receipt.json) · T0 `1797584732`

| Paired ER transaction | Target | Published | Raw price | A error | B error | Leader |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| [Lock](https://explorer.solana.com/tx/22HumXvZYBZdrtECFJGbGvGS2MB8Ef7PKe2N83srCW9UMu5PgPvkLNyMEUSgztJhHvchuBjkY4icfS6xcNXZR6Jx?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797584730 | 1797584729 | 5532714333 | — | — | — |
| [T0](https://explorer.solana.com/tx/viVBQL5Ran5XrF4gnpMftCFsmStHZfcCC5Q9FZ5zCtdgFUTWQQuA83sv4yzK3daB7w6cUTktqufo2jFJk7Zswez?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797584732 | 1797584732 | 5531771222 | — | — | — |
| [+4s](https://explorer.solana.com/tx/mcFs4F37iFVyTgoQxBT9kJ4Cp4Zk8PLrBVSmL7T5qdFwDPE7k6iWs7RmipCa4jqLzcpMQHYbRXeP4WJL7hnCBqw?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797584736 | 1797584736 | 5532139222 | 8.095748 | 2.665248 | B |
| [+8s](https://explorer.solana.com/tx/5TruYYL6mzqabjM41Az8NxYhP82gPo6SejR6z6kBjJMd8ifzYaqAHxKx4ymJNX8USTKJZS9LgWLoAfW4x6M8aob3?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797584740 | 1797584740 | 5532133230 | 2.695416 | 0.654416 | B |
| [+12s](https://explorer.solana.com/tx/Zn7D5XqxtUyd41kvhNEXYkU8oAxFrMEUHuwG7cQhXJU5mLwP7LyRGF1artFdWU19mTzXo61JZAmdjHh7BgXdVk2?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797584744 | 1797584744 | 5532008244 | 1.994326 | 0.428474 | B |
| [+16s](https://explorer.solana.com/tx/2GoyCoZFzfqQsxJADT52cke7F2aQE2omNFmLaHWkwPgBQcuqJzbvP1vizz6JJM62oqVmcGY8LTSUq8GuCxbYU1ZY?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797584748 | 1797584748 | 5532720039 | 0.315486 | 3.715214 | B |
| [+20s](https://explorer.solana.com/tx/JxcMjJXP6ziGBQpRued56XyWReTrK4PATWr51PUKUDtkT44fiySKXtuidLWahQAX4K8NadMJzDfpwt6vmsZZVi8?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 1797584752 | 1797584752 | 5532999754 | 0.062334 | 2.220866 | B |

| Device Wallet | ER account | ER accuracy | Mean error | Solana devnet | MagicBlock EU | Finalized devnet |
| --- | --- | ---: | ---: | --- | --- | --- |
| A · `BanznMoRkt2asqfsjZMTxvCpv26XeMSE4jE8m5jTt62F` | [#11000003](https://explorer.solana.com/address/BYfzvAC17sEfCSYr3F6ZSAG6FzsawTEMh6ccET1jhd4w?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 78.07% | 2.632662176 | [Delegate](https://explorer.solana.com/tx/5NAYUScbTuxiqJ1KACneuX2wjJaqgoPMCodhTeMSFSogLWJxGZw32ycYZcbRzvUEvU9Dg6LXj4oUhqwB8uHpfVD4?cluster=devnet) | [Commit](https://explorer.solana.com/tx/4MoMjBkx226hLnV2rT356CnqpTko8ZmY1gvixGcKjYY4ao3MzrkCLf79mxdbDHGMWQFwVXxwR4wnKpQRZEt7axGy?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/366B8HrFYscVx7cHsC5Q5v9N17jmvpVaQXVNvdFpsRrYjZUTsTh2f6NaJRBMcCy7AcGvoVQpDb1M9kpGbBCQsvTK?cluster=devnet) |
| B · `CgVomsCfRgQZ4VHEkaC32AMWqgaPezSPZR7Kv5sxaRPd` | [#11000004](https://explorer.solana.com/address/EiC1K915P6CkKf6V8izgtRnGGzqirHCHrbbZimiafEnA?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | 83.86% | 1.936843472 | [Delegate](https://explorer.solana.com/tx/46GQn3nFFW96qG16ugAE2PTwiDooBQEEr4FD1vmJzZHUV3AeGXak4k8x8fNRNfKBFdE6JafckySvYgdtnjZaSkJg?cluster=devnet) | [Commit](https://explorer.solana.com/tx/3xm3n17zoYAEtQZy6P43kK2wwZ4Hvdd6PaC4hRCoRJr4FYh6zQn5A1oHjgKyXVStFMS5XRGre4LEgycaoxzJ4gai?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app) | [Snapshot](https://explorer.solana.com/tx/2Y3u4eURtwpPwPeeASQvVHhqmcnnDNrSRh2GX8v2TANJ2pyeUHbZGCQ36xRP5RS3q89BZo58MH3p3ufvEtRJVgSu?cluster=devnet) |

**B won by 0.695818705 bps off-chain.** The final lead began at +4s.
