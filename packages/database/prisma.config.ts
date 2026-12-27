import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Migrations need the direct connection (port 5432). The API connects through the pooler (DATABASE_URL).
  datasource: { url: process.env.DIRECT_URL ?? "" },
});
