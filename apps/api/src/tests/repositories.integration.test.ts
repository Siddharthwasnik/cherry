import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../lib/prisma.js";
import { createPrismaAccountRepository } from "../repositories/account.repository.js";
import { createPrismaProfileRepository } from "../repositories/profile.repository.js";
import { createPrismaRecruitmentRepository } from "../repositories/recruitment.repository.js";
import { createPrismaTrackerRepository } from "../repositories/tracker.repository.js";

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
const databaseUrl = connectionString ?? "";

const ALLOWLISTED_TEST_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "aws-1-ap-south-1.pooler.supabase.com",
]);

function isAllowlistedTestDatabase(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return ALLOWLISTED_TEST_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

const shouldRun = isAllowlistedTestDatabase(databaseUrl);

describe.skipIf(!shouldRun)(
  "live-DB integration tests for profile, tracker, and recruitment repositories",
  () => {
    let prisma: ReturnType<typeof createPrismaClient>;

    beforeAll(() => {
      prisma = createPrismaClient(databaseUrl);
    });

    afterAll(async () => {
      await prisma.$disconnect();
    });

    it("enforces ProfileRepository isolation, consent erasure, and cascade deletion", async () => {
      const accounts = createPrismaAccountRepository(prisma);
      const profiles = createPrismaProfileRepository(prisma);
      const userA = randomUUID();
      const userB = randomUUID();

      try {
        await accounts.ensureUser(userA);
        await accounts.ensureUser(userB);
        await accounts.appendConsent(userA, "2026-12-19", "granted");
        await accounts.appendConsent(userB, "2026-12-19", "granted");

        const savedA = await profiles.upsertByUserId(userA, {
          dateOfBirth: "1999-05-15",
          category: "OBC_NCL",
          degree: "B.Tech CSE",
          pwbdApplicable: true,
          pwbdPercentage: 45,
          annualFamilyIncomeInr: 250000,
        });
        expect(savedA.userId).toBe(userA);

        // User B has no profile and cannot see User A's profile
        expect(await profiles.findByUserId(userB)).toBeNull();

        await profiles.upsertByUserId(userB, {
          dateOfBirth: "2000-01-01",
          category: "UR",
          degree: "B.E. IT",
        });

        // Withdrawing User A's consent erases User A's sensitive fields only
        await accounts.withdrawConsentAndEraseProfile(userA, "2026-12-19");
        const afterWithdrawA = await profiles.findByUserId(userA);
        expect(afterWithdrawA?.dateOfBirth).toBeNull();
        expect(afterWithdrawA?.category).toBeNull();
        expect(afterWithdrawA?.pwbdPercentage).toBeNull();
        expect(afterWithdrawA?.annualFamilyIncomeInr).toBeNull();

        const afterWithdrawB = await profiles.findByUserId(userB);
        expect(afterWithdrawB?.category).toBe("UR");

        // Deleting User A cascades to CandidateProfile & DpdpConsent
        await accounts.deleteUserAccount(userA);
        expect(await profiles.findByUserId(userA)).toBeNull();
        expect(await accounts.listConsents(userA)).toHaveLength(0);
        expect(await profiles.findByUserId(userB)).not.toBeNull();
      } finally {
        await accounts.deleteUserAccount(userA);
        await accounts.deleteUserAccount(userB);
      }
    }, 25_000);

    it("enforces TrackerRepository User A vs User B isolation on every method and cascade deletion", async () => {
      const accounts = createPrismaAccountRepository(prisma);
      const tracker = createPrismaTrackerRepository(prisma);
      const userA = randomUUID();
      const userB = randomUUID();

      try {
        await accounts.ensureUser(userA);
        await accounts.ensureUser(userB);

        const examA = await tracker.createExam(userA, {
          name: `ISRO SC ${userA.slice(0, 8)}`,
          organization: "ISRO",
          status: "preparing",
        });
        const dateA = await tracker.addExamDate(userA, examA.id, {
          label: "Exam Date",
          dateType: "exam_date",
          dateValue: "2027-03-10",
          status: "expected",
        });
        expect(dateA).not.toBeNull();

        const syllabusA = await tracker.addSyllabusItem(userA, examA.id, {
          title: "Operating Systems",
        });
        expect(syllabusA).not.toBeNull();

        // User B isolation across all TrackerRepository methods
        const listB = await tracker.listExams(userB, { limit: 20 });
        expect(listB.items).toHaveLength(0);
        expect(await tracker.listAllExamsForExport(userB)).toHaveLength(0);
        expect(await tracker.findExamById(userB, examA.id)).toBeNull();
        expect(
          await tracker.updateExam(userB, examA.id, { name: "Hijacked" }),
        ).toBeNull();
        expect(await tracker.deleteExam(userB, examA.id)).toBe(false);
        expect(
          await tracker.addExamDate(userB, examA.id, {
            label: "Hijack",
            dateType: "custom",
            status: "expected",
          }),
        ).toBeNull();
        expect(
          await tracker.findExamDateById(userB, examA.id, dateA!.id),
        ).toBeNull();
        expect(
          await tracker.updateExamDate(userB, examA.id, dateA!.id, {
            label: "Hijack",
          }),
        ).toBeNull();
        expect(
          await tracker.deleteExamDate(userB, examA.id, dateA!.id),
        ).toBe(false);
        expect(
          await tracker.addSyllabusItem(userB, examA.id, { title: "Hijack" }),
        ).toBeNull();
        expect(
          await tracker.updateSyllabusItem(
            userB,
            examA.id,
            syllabusA!.item.id,
            { isCompleted: true },
          ),
        ).toBeNull();
        expect(
          await tracker.deleteSyllabusItem(
            userB,
            examA.id,
            syllabusA!.item.id,
          ),
        ).toBeNull();

        // User A's record remains intact
        const fetchedA = await tracker.findExamById(userA, examA.id);
        expect(fetchedA?.name).toContain("ISRO SC");
        expect(fetchedA?.dates).toHaveLength(1);
        expect(fetchedA?.syllabusItems).toHaveLength(1);

        // Deleting User A cascades to tracked_exams, tracked_exam_dates, syllabus_items
        await accounts.deleteUserAccount(userA);
        expect(
          await prisma.trackedExam.findUnique({ where: { id: examA.id } }),
        ).toBeNull();
        expect(
          await prisma.trackedExamDate.findUnique({ where: { id: dateA!.id } }),
        ).toBeNull();
        expect(
          await prisma.syllabusItem.findUnique({
            where: { id: syllabusA!.item.id },
          }),
        ).toBeNull();
      } finally {
        await accounts.deleteUserAccount(userA);
        await accounts.deleteUserAccount(userB);
      }
    }, 30_000);

    it("enforces RecruitmentRepository verified-revision immutability, evidence, and audit logs", async () => {
      const recruitment = createPrismaRecruitmentRepository(prisma);
      const adminId = randomUUID();
      const suffix = adminId.slice(0, 8);
      let orgId = "";

      try {
        const org = await recruitment.createOrganisation(adminId, {
          name: `Live Org ${suffix}`,
          shortName: `LO${suffix.slice(0, 4)}`,
        });
        orgId = org.id;

        const exam = await recruitment.createExam(adminId, {
          organisationId: org.id,
          name: `Live Exam ${suffix}`,
          slug: `live-exam-${suffix}`,
        });

        const notif = await recruitment.createNotification(adminId, {
          examId: exam.id,
          title: `Live Notif ${suffix}`,
          advtNumber: `ADVT-${suffix}`,
          vacancies: 50,
        });
        expect(notif.currentRevisionNumber).toBe(1);

        const verified = await recruitment.verifyNotification(adminId, notif.id);
        expect(verified?.revisions[0]?.isVerified).toBe(true);
        expect(verified?.revisions[0]?.verifiedById).toBe(adminId);

        const doc = await recruitment.addSourceDocument(adminId, notif.id, {
          title: "Official PDF",
          sourceUrl: "https://example.gov.in/notif.pdf",
          storagePath: `notifications/${notif.id}/notif.pdf`,
          documentType: "pdf",
        });
        expect(doc?.storagePath).toBe(`notifications/${notif.id}/notif.pdf`);

        // Revising a verified notification creates Revision 2 while keeping Revision 1 verified
        const revised = await recruitment.reviseNotification(adminId, notif.id, {
          title: `Live Notif ${suffix} (Corrigendum)`,
          advtNumber: `ADVT-${suffix}`,
          vacancies: 65,
          evidenceDocumentId: doc!.id,
          evidencePage: 2,
          evidenceQuote: "Vacancies revised from 50 to 65.",
        });
        expect(revised?.currentRevisionNumber).toBe(2);
        expect(revised?.revisions).toHaveLength(2);

        const rev1 = revised?.revisions.find((r) => r.revisionNumber === 1);
        const rev2 = revised?.revisions.find((r) => r.revisionNumber === 2);
        expect(rev1?.isVerified).toBe(true);
        expect(rev1?.vacancies).toBe(50);
        expect(rev2?.isVerified).toBe(false);
        expect(rev2?.evidencePage).toBe(2);

        const dateRec = await recruitment.addRecruitmentDate(adminId, notif.id, {
          label: "Apply By",
          dateType: "application_end",
          dateValue: "2027-03-15",
          status: "confirmed",
          sourceDocumentId: doc!.id,
          evidencePage: 1,
          evidenceQuote: "Last date to apply: 15-03-2027",
        });
        expect(dateRec?.revisionNumber).toBe(2);

        const verifiedDate = await recruitment.verifyRecruitmentDate(
          adminId,
          notif.id,
          dateRec!.id,
        );
        expect(verifiedDate?.verifiedById).toBe(adminId);

        const logs = await recruitment.listAuditLogs({ limit: 20 });
        const adminLogs = logs.items.filter((l) => l.actorId === adminId);
        expect(adminLogs.length).toBeGreaterThanOrEqual(6);
      } finally {
        if (orgId) {
          await prisma.organisation.deleteMany({ where: { id: orgId } });
        }
        await prisma.auditLog.deleteMany({ where: { actorId: adminId } });
        await prisma.user.deleteMany({ where: { id: adminId } });
      }
    }, 30_000);
  },
);
