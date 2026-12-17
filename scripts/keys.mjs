import {Keypair} from '@solana/web3.js'
import {existsSync, readFileSync, mkdirSync, writeFileSync} from 'node:fs'

export function key(name) {
  mkdirSync('.devnet', {recursive:true, mode:0o700})
  const file = '.devnet/' + name + '.keypair.json'
  if (!existsSync(file)) {
    const kp = Keypair.generate()
    writeFileSync(file, JSON.stringify([...kp.secretKey]), {mode:0o600, flag:'wx'})
  }
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(file))))
}
if (import.meta.main) {
  for (const name of ['payer','program','buffer']) console.log(name, key(name).publicKey.toBase58())
}
