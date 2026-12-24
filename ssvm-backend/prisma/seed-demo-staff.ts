import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { seedDemoStaffAccount, DEMO_STAFF_CONFIG } from "../src/lib/demo-seed";

const prisma = new PrismaClient();

async function main() {
  const { school, user } = await seedDemoStaffAccount(prisma);
  console.log(
    `✅ Demo Staff Account seeded: ${DEMO_STAFF_CONFIG.employeeId} (${user.role}) in ${school.name} (${school.id})`
  );
}

main()
  .catch((err) => {
    console.error("❌ Demo staff seed aborted:", err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
