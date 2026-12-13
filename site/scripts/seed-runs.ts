import { seedRunsAndGuestWorkspace } from "../src/server/auth";

async function main(): Promise<void> {
  await seedRunsAndGuestWorkspace();
  console.log("seeded sensorlake runs and guest workspace");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
