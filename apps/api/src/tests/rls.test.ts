import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../lib/prisma.js";

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
const databaseUrl = connectionString ?? "";

interface TableSecurityRow {
  table_name: string;
  rls_enabled: boolean;
  policy_count: number;
  anon_privileged: boolean;
  authenticated_privileged: boolean;
  public_privileged: boolean;
}

interface DefaultAclGrant {
  defacl_role: string;
  objtype: string;
  grantee: string;
  privilege_type: string;
}

interface RoleRow {
  rolname: string;
}

interface DefaultPrivilegeProbeRow {
  anon_privileged: boolean;
  authenticated_privileged: boolean;
  public_privileged: boolean;
}

interface CurrentUserRow {
  current_user: string;
}

const phase1Tables = [
  "_prisma_migrations",
  "audit_logs",
  "candidate_profiles",
  "dpdp_consents",
  "eligibility_evaluations",
  "eligibility_rule_versions",
  "exams",
  "extraction_logs",
  "notification_revisions",
  "notifications",
  "organisations",
  "recruitment_dates",
  "reminder_deliveries",
  "reminder_subscriptions",
  "reminders",
  "source_documents",
  "syllabus_items",
  "tracked_exam_dates",
  "tracked_exams",
  "users",
];

describe.skipIf(!connectionString)("public schema security", () => {
  let prisma: ReturnType<typeof createPrismaClient>;

  beforeAll(() => {
    prisma = createPrismaClient(databaseUrl);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("enables RLS with no policies and denies anon, authenticated and PUBLIC on every table", async () => {
    const rows = await prisma.$queryRaw<TableSecurityRow[]>`
      SELECT
        c.relname AS table_name,
        c.relrowsecurity AS rls_enabled,
        (
          SELECT count(*)::int
          FROM pg_policies p
          WHERE p.schemaname = 'public' AND p.tablename = c.relname
        ) AS policy_count,
        CASE
          WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
            THEN has_table_privilege(
              'anon',
              c.oid,
              'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'
            )
          ELSE false
        END AS anon_privileged,
        CASE
          WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated')
            THEN has_table_privilege(
              'authenticated',
              c.oid,
              'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'
            )
          ELSE false
        END AS authenticated_privileged,
        EXISTS (
          SELECT 1
          FROM aclexplode(
            COALESCE(c.relacl, acldefault('r', c.relowner))
          ) AS acl
          WHERE acl.grantee = 0
            AND acl.privilege_type IN (
              'SELECT',
              'INSERT',
              'UPDATE',
              'DELETE',
              'TRUNCATE',
              'REFERENCES',
              'TRIGGER'
            )
        ) AS public_privileged
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relkind IN ('r', 'p')
      ORDER BY c.relname
    `;

    const tableNames = rows.map((row) => row.table_name);
    expect(tableNames).toEqual(expect.arrayContaining(phase1Tables));

    const unsafeTables = rows
      .filter((row) => phase1Tables.includes(row.table_name))
      .filter(
        (row) =>
          !row.rls_enabled ||
          row.policy_count !== 0 ||
          row.anon_privileged ||
          row.authenticated_privileged ||
          row.public_privileged,
      )
      .map((row) => ({
        table: row.table_name,
        rls_enabled: row.rls_enabled,
        policy_count: row.policy_count,
        anon_privileged: row.anon_privileged,
        authenticated_privileged: row.authenticated_privileged,
        public_privileged: row.public_privileged,
      }));

    expect(unsafeTables).toEqual([]);
  });

  it("has no default privileges granting anon, authenticated or PUBLIC access", async () => {
    const rows = await prisma.$queryRaw<DefaultAclGrant[]>`
      SELECT
        r.rolname AS defacl_role,
        d.defaclobjtype::text AS objtype,
        COALESCE(g.rolname, 'PUBLIC') AS grantee,
        a.privilege_type
      FROM pg_default_acl d
      JOIN pg_namespace n ON n.oid = d.defaclnamespace
      JOIN pg_roles r ON r.oid = d.defaclrole
      CROSS JOIN LATERAL aclexplode(d.defaclacl) AS a
      LEFT JOIN pg_roles g ON g.oid = a.grantee
      WHERE n.nspname = 'public'
        AND r.rolname <> 'supabase_admin'
        AND (
          a.grantee = 0
          OR g.rolname IN ('anon', 'authenticated')
        )
      ORDER BY 1, 2, 3, 4
    `;

    expect(rows).toEqual([]);
  });

  it("does not give future tables default privileges to anon, authenticated or PUBLIC", async () => {
    const roles = await prisma.$queryRaw<RoleRow[]>`
      SELECT rolname
      FROM pg_roles
      WHERE rolname IN ('anon', 'authenticated')
      ORDER BY rolname
    `;
    expect(roles.map((role) => role.rolname)).toEqual([
      "anon",
      "authenticated",
    ]);

    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(
          "CREATE TABLE public.__phase1_default_priv_probe (id integer)",
        );

        const rows = await tx.$queryRaw<DefaultPrivilegeProbeRow[]>`
          SELECT
            has_table_privilege(
              'anon',
              'public.__phase1_default_priv_probe',
              'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'
            ) AS anon_privileged,
            has_table_privilege(
              'authenticated',
              'public.__phase1_default_priv_probe',
              'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'
            ) AS authenticated_privileged,
            EXISTS (
              SELECT 1
              FROM pg_class c
              CROSS JOIN LATERAL aclexplode(
                COALESCE(c.relacl, acldefault('r', c.relowner))
              ) AS acl
              WHERE c.oid = 'public.__phase1_default_priv_probe'::regclass
                AND acl.grantee = 0
                AND acl.privilege_type IN (
                  'SELECT',
                  'INSERT',
                  'UPDATE',
                  'DELETE',
                  'TRUNCATE',
                  'REFERENCES',
                  'TRIGGER'
                )
            ) AS public_privileged
        `;

        expect(rows).toEqual([
          {
            anon_privileged: false,
            authenticated_privileged: false,
            public_privileged: false,
          },
        ]);

        throw new Error("__rollback_default_privilege_probe__");
      }),
    ).rejects.toThrow("__rollback_default_privilege_probe__");

    const probe = await prisma.$queryRaw<{ oid: string | null }[]>`
      SELECT to_regclass('public.__phase1_default_priv_probe')::text AS oid
    `;
    expect(probe).toEqual([{ oid: null }]);
  });

  it(
    "denies direct table selects as anon and authenticated",
    async () => {
      const roles = await prisma.$queryRaw<RoleRow[]>`
        SELECT rolname
        FROM pg_roles
        WHERE rolname IN ('anon', 'authenticated')
        ORDER BY rolname
      `;
      expect(roles.map((role) => role.rolname)).toEqual([
        "anon",
        "authenticated",
      ]);

      for (const role of ["anon", "authenticated"] as const) {
        await prisma.$transaction(async (tx) => {
          await tx.$executeRawUnsafe(`SET LOCAL ROLE ${role}`);
          const rows = await tx.$queryRaw<CurrentUserRow[]>`
            SELECT current_user AS current_user
          `;
          expect(rows[0]?.current_user).toBe(role);
        });

        for (const table of phase1Tables) {
          await expect(
            prisma.$transaction(async (tx) => {
              await tx.$executeRawUnsafe(`SET LOCAL ROLE ${role}`);
              await tx.$queryRawUnsafe(
                `SELECT 1 FROM public."${table}" LIMIT 1`,
              );
            }),
          ).rejects.toThrow();
        }
      }
    },
    30_000,
  );
});
