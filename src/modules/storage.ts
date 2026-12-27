import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DefaultAzureCredential } from '@azure/identity'
import { ContainerClient } from '@azure/storage-blob'

const account = process.env.AZURE_STORAGE_ACCOUNT
let client: ContainerClient | undefined
/** Workload Identity di AKS; tidak ada access key yang disimpan. */
const container = () => (client ??= new ContainerClient(`https://${account}.blob.core.windows.net/${process.env.AZURE_STORAGE_CONTAINER || 'screenshots'}`, new DefaultAzureCredential()))

const DIR = join(process.cwd(), '.data', 'screenshots')
function local() {
  // Disk pod hilang saat pod berganti; jangan sampai production diam-diam memakainya.
  if (process.env.NODE_ENV === 'production') throw new Error('AZURE_STORAGE_ACCOUNT wajib diisi di production')
  return DIR
}

export async function putImage(key: string, body: Buffer) {
  if (account) await container().getBlockBlobClient(key).uploadData(body, { blobHTTPHeaders: { blobContentType: 'image/webp' } })
  else {
    await mkdir(local(), { recursive: true })
    await writeFile(join(DIR, key), body)
  }
}
export const getImage = (key: string): Promise<Buffer> => (account ? container().getBlockBlobClient(key).downloadToBuffer() : readFile(join(local(), key)))
