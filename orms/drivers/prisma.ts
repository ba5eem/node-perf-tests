import { PrismaClient } from '@prisma/client';
import type { OrmDriver, UserRecord } from '../types.js';

export function createPrismaDriver(connectionString: string): OrmDriver {
  let prisma: PrismaClient | null = null;

  const getClient = (): PrismaClient => {
    if (!prisma) {
      throw new Error('prisma driver is not connected');
    }
    return prisma;
  };

  return {
    id: 'prisma',
    label: 'Prisma',

    async connect() {
      prisma = new PrismaClient({
        datasources: {
          db: { url: connectionString },
        },
      });
      await prisma.$connect();
    },

    async insert(name: string): Promise<UserRecord> {
      return getClient().users.create({
        data: { name },
        select: { id: true, name: true },
      });
    },

    async selectById(id: number): Promise<UserRecord | null> {
      return getClient().users.findUnique({
        where: { id },
        select: { id: true, name: true },
      });
    },

    async update(id: number, name: string): Promise<UserRecord> {
      return getClient().users.update({
        where: { id },
        data: { name },
        select: { id: true, name: true },
      });
    },

    async delete(id: number): Promise<void> {
      await getClient().users.delete({ where: { id } });
    },

    async disconnect() {
      if (prisma) {
        await prisma.$disconnect();
        prisma = null;
      }
    },
  };
}
