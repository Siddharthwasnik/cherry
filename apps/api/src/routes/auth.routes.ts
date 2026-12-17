import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { getUserId, requireAuth } from "../middleware/auth";
import { serializeUser } from "../services/dto";
import { ApiErrors, asyncHandler } from "../utils/errors";
import {
  AUTH_COOKIE,
  authCookieOptions,
  clearedAuthCookieOptions,
  signAuthToken,
} from "../utils/jwt";

export const authRouter = Router();

const BCRYPT_ROUNDS = 12;

// Used to keep login timing roughly constant whether or not the email exists,
// so the endpoint cannot be used to enumerate accounts.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync("cherry-dummy-password", BCRYPT_ROUNDS);

const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password must be at most 72 characters")
  .regex(/[A-Za-z]/, "Password must contain a letter")
  .regex(/\d/, "Password must contain a number");

const registerSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().toLowerCase().email().max(254),
    password: passwordSchema,
    // DPDP Act 2023: explicit consent must be recorded before storing
    // sensitive profile data (category, DOB, disability, income).
    dpdpConsent: z.literal(true, {
      errorMap: () => ({ message: "Consent is required to create an account" }),
    }),
    dpdpConsentVersion: z.string().trim().min(1).max(20),
  })
  .strict();

const loginSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(254),
    password: z.string().min(1).max(72),
  })
  .strict();

authRouter.post(
  "/register",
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
