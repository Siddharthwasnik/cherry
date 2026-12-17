import { changePasswordSchema, loginSchema, registerSchema } from "@cherry/shared";
import bcrypt from "bcryptjs";
import { Router } from "express";
import { env } from "../config/env";
import { prisma } from "../lib/prisma";
import { getUserId, requireAuth } from "../middleware/auth";
import { createAuthRateLimit } from "../middleware/rateLimit";
import { serializeUser } from "../services/dto";
import { removeUserDocumentDirectory, storageRoot } from "../services/storage.service";
import { ApiError, ApiErrors, asyncHandler } from "../utils/errors";
import {
  AUTH_COOKIE,
  authCookieOptions,
  clearedAuthCookieOptions,
  signAuthToken,
} from "../utils/jwt";

export const authRouter = Router();

const BCRYPT_ROUNDS = 12;

const registerRateLimit = createAuthRateLimit("register");
const loginRateLimit = createAuthRateLimit("login");
const passwordRateLimit = createAuthRateLimit("password");

// Used to keep login timing roughly constant whether or not the email exists,
// so the endpoint cannot be used to enumerate accounts.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync("cherry-dummy-password", BCRYPT_ROUNDS);

authRouter.post(
  "/register",
  registerRateLimit,
  asyncHandler(async (req, res) => {
    const body = registerSchema.parse(req.body);

    const existing = await prisma.user.findUnique({
      where: { email: body.email },
      select: { id: true },
    });

    if (existing) {
      throw ApiErrors.conflict("An account with this email already exists", "EMAIL_IN_USE");
    }

    const passwordHash = await bcrypt.hash(body.password, BCRYPT_ROUNDS);

    const user = await prisma.user.create({
      data: {
        name: body.name,
        email: body.email,
        passwordHash,
        dpdpConsentAt: new Date(),
        dpdpConsentVersion: body.dpdpConsentVersion,
      },
      select: {
        id: true,
        name: true,
        email: true,
        dpdpConsentAt: true,
        dpdpConsentVersion: true,
        createdAt: true,
      },
    });

    res.cookie(AUTH_COOKIE, signAuthToken(user.id), authCookieOptions());
    res.status(201).json({ user: serializeUser(user) });
  })
);

authRouter.post(
  "/login",
  loginRateLimit,
  asyncHandler(async (req, res) => {
    const body = loginSchema.parse(req.body);

    const user = await prisma.user.findUnique({
      where: { email: body.email },
      select: {
        id: true,
        name: true,
        email: true,
        passwordHash: true,
        dpdpConsentAt: true,
        dpdpConsentVersion: true,
        createdAt: true,
      },
    });

    const passwordMatches = await bcrypt.compare(
      body.password,
      user?.passwordHash ?? DUMMY_PASSWORD_HASH
    );

    if (!user || !passwordMatches) {
      throw ApiErrors.unauthorized("Invalid email or password");
    }

    res.cookie(AUTH_COOKIE, signAuthToken(user.id), authCookieOptions());
    res.json({ user: serializeUser(user) });
  })
);

authRouter.post("/logout", (_req, res) => {
  res.clearCookie(AUTH_COOKIE, clearedAuthCookieOptions());
  res.status(204).send();
});

authRouter.put(
  "/password",
  passwordRateLimit,
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);
    const body = changePasswordSchema.parse(req.body);

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });

    if (!user) {
      throw ApiErrors.unauthorized("Session no longer valid");
    }

    const passwordMatches = await bcrypt.compare(body.currentPassword, user.passwordHash);
    if (!passwordMatches) {
      throw new ApiError(400, "INVALID_CURRENT_PASSWORD", "Current password is incorrect");
    }

    const passwordHash = await bcrypt.hash(body.newPassword, BCRYPT_ROUNDS);
    await prisma.user.update({ where: { id: userId }, data: { passwordHash } });

    res.status(204).send();
  })
);

// DPDP Act 2023 erasure: deleting the user cascades to the candidate profile,
// opportunities, recruitment dates, eligibility rule versions, preparation
// records and application documents. Stored document files are removed too.
authRouter.delete(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);

    await prisma.user.deleteMany({ where: { id: userId } });
    await removeUserDocumentDirectory(storageRoot(env.STORAGE_ROOT), userId);

    res.clearCookie(AUTH_COOKIE, clearedAuthCookieOptions());
    res.status(204).send();
  })
);

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = getUserId(req);

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        dpdpConsentAt: true,
        dpdpConsentVersion: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw ApiErrors.unauthorized("Session no longer valid");
    }

    res.json({ user: serializeUser(user) });
  })
);
