import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../lib/prisma.js";

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
const databaseUrl = connectionString ?? "";

interface ConstraintRow {
  conname: string;
  table_name: string;
  definition: string;
}

interface TableSecurityRow {
  table_name: string;
  rls_enabled: boolean;
  policy_count: number;
  anon_privileged: boolean;
  authenticated_privileged: boolean;
  public_privileged: boolean;
}

const phase2Tables = [
  "audit_logs",
  "exams",
  "notification_revisions",
  "notifications",
  "organisations",
  "recruitment_dates",
  "source_documents",
] as const;

const expectedPhase2Constraints: Record<string, string> = {
  notification_revisions_evidence_page_check: "notification_revisions",
  notification_revisions_revision_number_check: "notification_revisions",
  notification_revisions_vacancies_check: "notification_revisions",
  notification_revisions_verification_consistent_check: "notification_revisions",
  recruitment_dates_evidence_page_check: "recruitment_dates",
  recruitment_dates_source_required_check: "recruitment_dates",
  recruitment_dates_value_required_check: "recruitment_dates",
  recruitment_dates_verification_consistent_check: "recruitment_dates",
  source_documents_document_type_check: "source_documents",
};

describe.skipIf(!connectionString)("Phase 2 database schema, constraints, cascades, and RLS", () => {
  let prisma: ReturnType<typeof createPrismaClient>;

  beforeAll(() => {
    prisma = createPrismaClient(databaseUrl);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function withFixture<T>(
    fn: (ctx: {
      adminId: string;
      orgId: string;
      examId: string;
      notificationId: string;
    }) => Promise<T>,
  ): Promise<T> {
    const adminId = randomUUID();
    const suffix = adminId.slice(0, 8);
    await prisma.user.create({ data: { id: adminId } });

    let orgId = "";
    try {
      const org = await prisma.organisation.create({
        data: { name: `Test Org ${suffix}` },
      });
      orgId = org.id;

      const exam = await prisma.exam.create({
        data: {
          organisationId: org.id,
          name: `Test Exam ${suffix}`,
          slug: `test-exam-${suffix}`,
        },
      });

      const notification = await prisma.$transaction(async (tx) => {
        const created = await tx.notification.create({
          data: {
            examId: exam.id,
            title: `Test Notif ${suffix}`,
            currentRevisionNumber: 1,
          },
        });
        await tx.notificationRevision.create({
          data: {
            notificationId: created.id,
            revisionNumber: 1,
            title: created.title,
            isVerified: false,
            createdById: adminId,
          },
        });
        return created;
      });

      return await fn({
        adminId,
        orgId: org.id,
        examId: exam.id,
        notificationId: notification.id,
      });
    } finally {
      if (orgId) {
        await prisma.organisation.deleteMany({ where: { id: orgId } });
      }
      await prisma.auditLog.deleteMany({ where: { actorId: adminId } });
      await prisma.user.deleteMany({ where: { id: adminId } });
    }
  }

  it("contains all expected Phase 2 CHECK constraints", async () => {
    const rows = await prisma.$queryRaw<ConstraintRow[]>`
      SELECT
        conname,
        conrelid::regclass::text AS table_name,
        pg_get_constraintdef(oid) AS definition
      FROM pg_constraint
      WHERE contype = 'c'
        AND connamespace = 'public'::regnamespace
        AND conrelid::regclass::text IN (
          'notification_revisions',
          'source_documents',
          'recruitment_dates'
        )
      ORDER BY conname
    `;

    expect(rows.map((r) => r.conname)).toEqual(
      Object.keys(expectedPhase2Constraints).sort(),
    );
    for (const row of rows) {
      expect(row.table_name).toBe(expectedPhase2Constraints[row.conname]);
    }
  });

  it("enforces notification_revisions CHECK constraints and current_revision_fkey", async () => {
    await withFixture(async ({ adminId, examId, notificationId }) => {
      // Negative vacancies rejected
      await expect(
        prisma.notificationRevision.create({
          data: {
            notificationId,
            revisionNumber: 2,
            title: "Rev 2",
            vacancies: -1,
            createdById: adminId,
          },
        }),
      ).rejects.toThrow();

      // Evidence page < 1 rejected
      await expect(
        prisma.notificationRevision.create({
          data: {
            notificationId,
            revisionNumber: 2,
            title: "Rev 2",
            evidencePage: 0,
            createdById: adminId,
          },
        }),
      ).rejects.toThrow();

      // isVerified = true without verifiedById/verifiedAt rejected
      await expect(
        prisma.notificationRevision.create({
          data: {
            notificationId,
            revisionNumber: 2,
            title: "Rev 2",
            isVerified: true,
            createdById: adminId,
          },
        }),
      ).rejects.toThrow();

      // Notification pointing to non-existent revision rejected on commit
      await expect(
        prisma.notification.create({
          data: {
            examId,
            title: `Orphan Notif ${adminId.slice(0, 8)}`,
            currentRevisionNumber: 99,
          },
        }),
      ).rejects.toThrow();
    });
  }, 20_000);

  it("enforces source_documents and recruitment_dates CHECK constraints", async () => {
    await withFixture(async ({ adminId, notificationId }) => {
      await expect(
        prisma.sourceDocument.create({
          data: {
            notificationId,
            title: "Bad Doc",
            sourceUrl: "https://example.com/doc.docx",
            documentType: "docx",
            extractionModel: "gemini-3.5-flash-lite",
          },
        }),
      ).rejects.toThrow();

      // Confirmed date without source or sourceDocumentId rejected
      await expect(
        prisma.recruitmentDate.create({
          data: {
            notificationId,
            revisionNumber: 1,
            label: "Apply By",
            dateType: "application_end",
            dateValue: new Date("2027-02-01T00:00:00.000Z"),
            status: "confirmed",
          },
        }),
      ).rejects.toThrow();

      // Confirmed date without dateValue rejected
      await expect(
        prisma.recruitmentDate.create({
          data: {
            notificationId,
            revisionNumber: 1,
            label: "Apply By",
            dateType: "application_end",
            status: "confirmed",
            source: "https://example.com",
          },
        }),
      ).rejects.toThrow();

      // verifiedById without verifiedAt rejected
      await expect(
        prisma.recruitmentDate.create({
          data: {
            notificationId,
            revisionNumber: 1,
            label: "Expected",
            dateType: "exam_date",
            status: "expected",
            verifiedById: adminId,
          },
        }),
      ).rejects.toThrow();
    });
  }, 20_000);

  it("enforces uniqueness constraints including one date per type per revision", async () => {
    await withFixture(async ({ adminId, orgId, examId, notificationId }) => {
      // Duplicate exam name in same org rejected
      await expect(
        prisma.exam.create({
          data: {
            organisationId: orgId,
            name: `Test Exam ${adminId.slice(0, 8)}`,
            slug: `different-slug-${adminId.slice(0, 8)}`,
          },
        }),
      ).rejects.toThrow();

      // Duplicate dateType in same revision rejected
      await prisma.recruitmentDate.create({
        data: {
          notificationId,
          revisionNumber: 1,
          label: "Exam Date",
          dateType: "exam_date",
          status: "expected",
        },
      });

      await expect(
        prisma.recruitmentDate.create({
          data: {
            notificationId,
            revisionNumber: 1,
            label: "Duplicate Exam Date",
            dateType: "exam_date",
            status: "expected",
          },
        }),
      ).rejects.toThrow();

      // Partial unique index on (exam_id, advt_number) allows multiple NULL advt_numbers
      const secondNotif = await prisma.$transaction(async (tx) => {
        const created = await tx.notification.create({
          data: {
            examId,
            title: `Second Notif ${adminId.slice(0, 8)}`,
            advtNumber: null,
            currentRevisionNumber: 1,
          },
        });
        await tx.notificationRevision.create({
          data: {
            notificationId: created.id,
            revisionNumber: 1,
            title: created.title,
            createdById: adminId,
          },
        });
        return created;
      });
      expect(secondNotif.id).toBeTruthy();
    });
  }, 20_000);

  it("cascades organisation deletion and restricts deleting referenced admin users", async () => {
    await withFixture(async ({ adminId, orgId, notificationId }) => {
      // Cannot delete user referenced by notification_revisions.created_by_id
      await expect(
        prisma.user.delete({ where: { id: adminId } }),
      ).rejects.toThrow();

      // Deleting organisation cascades to exam, notification, revisions
      await prisma.organisation.delete({ where: { id: orgId } });

      const remainingNotif = await prisma.notification.findUnique({
        where: { id: notificationId },
      });
      expect(remainingNotif).toBeNull();
    });
  }, 20_000);

  it("enables RLS with no policies and denies anon, authenticated and PUBLIC on all Phase 2 tables", async () => {
    const rows = await prisma.$queryRaw<TableSecurityRow[]>`
      SELECT
        c.relname AS table_name,
        c.relrowsecurity AS rls_enabled,
        (
          SELECT count(*)::int
          FROM pg_policies p
          WHERE p.schemaname = n.nspname
            AND p.tablename = c.relname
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
        AND c.relname IN (
          'audit_logs',
          'exams',
          'notification_revisions',
          'notifications',
          'organisations',
          'recruitment_dates',
          'source_documents'
        )
      ORDER BY c.relname
    `;

    expect(rows.map((r) => r.table_name)).toEqual([...phase2Tables]);
    for (const row of rows) {
      expect(row.rls_enabled).toBe(true);
      expect(row.policy_count).toBe(0);
      expect(row.anon_privileged).toBe(false);
      expect(row.authenticated_privileged).toBe(false);
      expect(row.public_privileged).toBe(false);
    }
  }, 20_000);
});
