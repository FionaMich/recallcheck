// Draws a GS1 DataMatrix for every pack in the synthetic pharmacy delivery and reads each one back.
// Run: npx tsx scripts/demo-codes.ts
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { prepareZXingModule as prepareReader, readBarcodes } from 'zxing-wasm/reader'
import { prepareZXingModule as prepareWriter, writeBarcode } from 'zxing-wasm/writer'
import { DELIVERY, elementString } from '../src/lib/demo-pharmacy'

const dist = dirname(createRequire(import.meta.url).resolve('zxing-wasm/writer'))
prepareWriter({ overrides: { wasmBinary: readFileSync(join(dist, '../../writer/zxing_writer.wasm')) } })
prepareReader({ overrides: { wasmBinary: readFileSync(join(dist, '../../reader/zxing_reader.wasm')) } })

const out = 'src/assets/samples/pharmacy'
mkdirSync(out, { recursive: true })
for (const pack of Object.values(DELIVERY).flat()) {
  const text = elementString(pack)
  const code = await writeBarcode(text, { format: 'DataMatrix', options: 'gs1', scale: 6 })
  if (code.error) throw new Error(`${pack.serial}: ${code.error}`)
  const png = new Uint8Array(await code.image!.arrayBuffer())
  const [hit] = await readBarcodes(png, { formats: ['DataMatrix'] })
  if (hit?.text !== text) throw new Error(`${pack.serial} reads back as ${hit?.text}`)
  writeFileSync(join(out, `${pack.serial}.png`), png)
  console.log(pack.serial, text)
}
