import { PrismaClient, type Prisma } from '@prisma/client'

const g = globalThis as { prisma?: PrismaClient }
export const db = g.prisma ?? new PrismaClient()
if (process.env.NODE_ENV !== 'production') g.prisma = db

export type Tx = Prisma.TransactionClient
/** Batas 20 detik: perubahan kontrak API menelusuri seluruh graf untuk menandai flow. */
export const inTx = <T>(fn: (tx: Tx) => Promise<T>) => db.$transaction(fn, { timeout: 20_000, maxWait: 5_000 })
