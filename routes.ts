import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  getDb,
  saveDb,
  UPLOADS_DIR,
  computeCandidateCompletion,
  getSupabaseClient,
  isSupabaseConfigured,
  type StoredUser,
} from './store.ts';
import {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  isValidHttpUrl,
  resolveSafeUploadPath,
  createRateLimiter,
  type TokenPayload,
} from './security.ts';
import type {
  User,
  UserRole,
  FullCandidateProfile,
  Job,
  ApplicationStatus,
} from '../src/types/careerhub.ts';

interface AuthRequest extends Request {
  auth?: TokenPayload;
  currentUser?: StoredUser;
}

const authLimiter = createRateLimiter({ windowMs: 60_000, max: 30 });
const writeLimiter = createRateLimiter({ windowMs: 60_000, max: 60 });

function sanitizeUser(u: StoredUser): User {
  const { passwordHash: _ph, ...rest } = u;
  return rest;
}

function buildFullCandidateProfile(candidateId: string): FullCandidateProfile | null {
  const db = getDb();
  const profile = db.candidateProfiles.find((c) => c.id === candidateId);
  if (!profile) return null;
  const user = db.users.find((u) => u.id === profile.userId);
  if (!user) return null;

  const education = db.education.filter((e) => e.candidateId === candidateId);
  const workExperience = db.workExperience.filter((w) => w.candidateId === candidateId);
  const skills = db.skills.filter((s) => s.candidateId === candidateId);
  const certifications = db.certifications.filter((c) => c.candidateId === candidateId);
  const resumes = db.resumes
    .filter((r) => r.candidateId === candidateId)
    .map(({ filePath: _fp, ...rest }) => rest);

  const safeUser = sanitizeUser(user);
  return {
    ...profile,
    user: safeUser,
    education,
    workExperience,
    skills,
    certifications,
    resumes,
    completionPercent: computeCandidateCompletion(
      safeUser,
      profile,
      education.length,
      workExperience.length,
      skills.length,
      resumes.length,
    ),
  };
}

function enrichJob(job: Job, candidateProfileId?: string | null): Job {
  const db = getDb();
  const company = db.companies.find((c) => c.id === job.companyId);
  const category = db.categories.find((cat) => cat.id === job.categoryId);
  const applicationsCount = db.applications.filter((a) => a.jobId === job.id).length;
  const hasApplied = candidateProfileId
    ? db.applications.some((a) => a.jobId === job.id && a.candidateId === candidateProfileId)
    : false;
  const isSaved = candidateProfileId
    ? db.savedJobs.some((s) => s.jobId === job.id && s.candidateId === candidateProfileId)
    : false;

  return {
    ...job,
    company,
    category,
    applicationsCount,
    hasApplied,
    isSaved,
  };
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session token' });
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.id === payload.sub);
  if (!user || !user.isActive) {
    res.status(403).json({ error: 'Account is disabled or unavailable' });
    return;
  }
  req.auth = payload;
  req.currentUser = user;
  next();
}

function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length).trim();
    const payload = verifyToken(token);
    if (payload) {
      const user = getDb().users.find((u) => u.id === payload.sub && u.isActive);
      if (user) {
        req.auth = payload;
        req.currentUser = user;
      }
    }
  }
  next();
}

function requireRole(...roles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.currentUser || !roles.includes(req.currentUser.role)) {
      res.status(403).json({ error: 'Insufficient permissions for this action' });
      return;
    }
    next();
  };
}

function addNotification(userId: string, title: string, message: string, type: 'info' | 'success' | 'warning' | 'error' = 'info', link?: string) {
  const db = getDb();
  db.notifications.unshift({
    id: `notif-${crypto.randomUUID()}`,
    userId,
    title,
    message,
    type,
    link,
    isRead: false,
    createdAt: new Date().toISOString(),
  });
}

// Configure Multer for safe memory buffering before strict validation and confined disk/Supabase write
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

export function createApiRouter() {
  const router = express.Router();

  // ---------------- HEALTH & SYSTEM INFO ----------------
  router.get('/health', (_req, res) => {
    const db = getDb();
    res.json({
      status: 'ok',
      supabaseConfigured: isSupabaseConfigured(),
      googleOAuthConfigured: Boolean(process.env.GOOGLE_CLIENT_ID?.trim()),
      adminClaimed: db.adminClaimed,
      envAdminPasscodeConfigured: Boolean(process.env.ADMIN_PASSCODE?.trim()),
    });
  });

  // ---------------- AUTHENTICATION ----------------
  router.get('/auth/admin-status', (_req, res) => {
    const db = getDb();
    res.json({
      adminClaimed: db.adminClaimed,
      envPasscodeConfigured: Boolean(process.env.ADMIN_PASSCODE?.trim()),
    });
  });

  router.post('/auth/claim-admin', authLimiter, (req, res) => {
    const schema = z.object({
      fullName: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(150),
      password: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input' });
      return;
    }
    const db = getDb();
    if (process.env.ADMIN_PASSCODE?.trim()) {
      res.status(403).json({ error: 'Admin access is managed by server environment configuration.' });
      return;
    }
    if (db.adminClaimed || db.users.some((u) => u.role === 'ADMIN')) {
      res.status(409).json({ error: 'Administrator account has already been claimed.' });
      return;
    }
    const emailLower = parsed.data.email.toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === emailLower)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const now = new Date().toISOString();
    const adminUser: StoredUser = {
      id: `usr-admin-${crypto.randomUUID()}`,
      email: emailLower,
      passwordHash: hashPassword(parsed.data.password),
      fullName: parsed.data.fullName,
      role: 'ADMIN',
      avatarUrl: null,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    db.users.push(adminUser);
    db.adminClaimed = true;
    saveDb(db);

    const token = signToken({ sub: adminUser.id, email: adminUser.email, role: adminUser.role });
    res.status(201).json({ token, user: sanitizeUser(adminUser) });
  });

  router.post('/auth/register/candidate', authLimiter, (req, res) => {
    const schema = z.object({
      fullName: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(150),
      password: z.string().min(8).max(128),
      location: z.string().trim().max(120).optional().default(''),
      desiredRole: z.string().trim().max(120).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
      return;
    }

    const db = getDb();
    const emailLower = parsed.data.email.toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === emailLower)) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }

    const now = new Date().toISOString();
    const userId = `usr-${crypto.randomUUID()}`;
    const newUser: StoredUser = {
      id: userId,
      email: emailLower,
      passwordHash: hashPassword(parsed.data.password),
      fullName: parsed.data.fullName,
      role: 'CANDIDATE',
      avatarUrl: null,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    const profileId = `cand-${crypto.randomUUID()}`;
    db.users.push(newUser);
    db.candidateProfiles.push({
      id: profileId,
      userId,
      headline: parsed.data.desiredRole ? `Aspiring ${parsed.data.desiredRole}` : '',
      bio: '',
      phone: '',
      location: parsed.data.location,
      experienceYears: 0,
      desiredRole: parsed.data.desiredRole,
      expectedSalary: null,
      linkedinUrl: '',
      githubUrl: '',
      portfolioUrl: '',
      availability: 'Immediate',
      updatedAt: now,
    });
    addNotification(
      userId,
      'Welcome to CareerHub',
      'Complete your candidate profile and upload a resume to start applying to open roles.',
      'info',
      '/candidate/profile',
    );
    saveDb(db);

    const token = signToken({ sub: newUser.id, email: newUser.email, role: newUser.role });
    res.status(201).json({ token, user: sanitizeUser(newUser) });
  });

  router.post('/auth/register/recruiter', authLimiter, (req, res) => {
    const schema = z.object({
      fullName: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(150),
      password: z.string().min(8).max(128),
      jobTitle: z.string().trim().min(2).max(120),
      companyName: z.string().trim().min(2).max(120),
      industry: z.string().trim().min(2).max(100),
      companySize: z.string().trim().min(2).max(60),
      headquarters: z.string().trim().min(2).max(120),
      websiteUrl: z.string().trim().max(240).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
      return;
    }
    if (!isValidHttpUrl(parsed.data.websiteUrl)) {
      res.status(400).json({ error: 'Company website must start with http:// or https://' });
      return;
    }

    const db = getDb();
    const emailLower = parsed.data.email.toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === emailLower)) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }

    const now = new Date().toISOString();
    const userId = `usr-${crypto.randomUUID()}`;
    const newUser: StoredUser = {
      id: userId,
      email: emailLower,
      passwordHash: hashPassword(parsed.data.password),
      fullName: parsed.data.fullName,
      role: 'RECRUITER',
      avatarUrl: null,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    const slugBase = parsed.data.companyName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    let company = db.companies.find(
      (c) => c.name.toLowerCase() === parsed.data.companyName.toLowerCase() || c.slug === slugBase,
    );
    if (!company) {
      company = {
        id: `comp-${crypto.randomUUID()}`,
        name: parsed.data.companyName,
        slug: `${slugBase}-${crypto.randomBytes(2).toString('hex')}`,
        logoUrl: null,
        industry: parsed.data.industry,
        size: parsed.data.companySize,
        headquarters: parsed.data.headquarters,
        websiteUrl: parsed.data.websiteUrl,
        foundedYear: new Date().getFullYear(),
        description: `${parsed.data.companyName} is hiring on CareerHub.`,
        isVerified: false,
        createdAt: now,
        updatedAt: now,
      };
      db.companies.push(company);
    }

    db.users.push(newUser);
    db.recruiterProfiles.push({
      id: `rec-${crypto.randomUUID()}`,
      userId,
      companyId: company.id,
      jobTitle: parsed.data.jobTitle,
      phone: '',
    });
    addNotification(
      userId,
      'Recruiter Workspace Ready',
      `Your recruiter account for ${company.name} is active. You can publish job listings immediately.`,
      'success',
      '/recruiter/post-job',
    );
    saveDb(db);

    const token = signToken({ sub: newUser.id, email: newUser.email, role: newUser.role });
    res.status(201).json({ token, user: sanitizeUser(newUser) });
  });

  router.post('/auth/login', authLimiter, (req, res) => {
    const schema = z.object({
      email: z.string().trim().email().max(150),
      password: z.string().min(1).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid email and password' });
      return;
    }

    const db = getDb();
    const emailLower = parsed.data.email.toLowerCase();

    // Check server-configured ADMIN_PASSCODE override if present
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      const existingAdmin = db.users.find((u) => u.role === 'ADMIN' && u.email.toLowerCase() === emailLower);
      const pwdBuf = Buffer.from(parsed.data.password);
      const envBuf = Buffer.from(envPasscode);
      if (pwdBuf.length === envBuf.length && crypto.timingSafeEqual(pwdBuf, envBuf)) {
        let adminUser = existingAdmin;
        if (!adminUser) {
          const now = new Date().toISOString();
          adminUser = {
            id: `usr-admin-${crypto.randomUUID()}`,
            email: emailLower,
            passwordHash: hashPassword(envPasscode),
            fullName: 'Platform Administrator',
            role: 'ADMIN',
            avatarUrl: null,
            isActive: true,
            createdAt: now,
            updatedAt: now,
          };
          db.users.push(adminUser);
          db.adminClaimed = true;
          saveDb(db);
        }
        const token = signToken({ sub: adminUser.id, email: adminUser.email, role: 'ADMIN' });
        res.json({ token, user: sanitizeUser(adminUser) });
        return;
      }
    }

    const user = db.users.find((u) => u.email.toLowerCase() === emailLower);
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }
    if (!user.isActive) {
      res.status(403).json({ error: 'This account has been deactivated by an administrator' });
      return;
    }

    const token = signToken({ sub: user.id, email: user.email, role: user.role });
    res.json({ token, user: sanitizeUser(user) });
  });

  // Non-admin Demo Role Quick-Sign-In (never permits ADMIN login)
  router.post('/auth/demo', authLimiter, (req, res) => {
    const schema = z.object({ role: z.enum(['CANDIDATE', 'RECRUITER']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Demo login is only available for Candidate or Recruiter preview accounts' });
      return;
    }
    const db = getDb();
    const targetEmail =
      parsed.data.role === 'CANDIDATE' ? 'arjun.mehta@careerhub.demo' : 'elena.vance@vanguard.demo';
    const user = db.users.find((u) => u.email === targetEmail && u.role === parsed.data.role);
    if (!user || !user.isActive) {
      res.status(404).json({ error: 'Demo account not available' });
      return;
    }
    const token = signToken({ sub: user.id, email: user.email, role: user.role });
    res.json({ token, user: sanitizeUser(user) });
  });

  router.post('/auth/forgot-password', authLimiter, (req, res) => {
    const schema = z.object({ email: z.string().trim().email() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid email address' });
      return;
    }
    res.json({
      message:
        'If an account exists for that email address, password recovery instructions have been queued.',
    });
  });

  router.get('/auth/me', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    const user = sanitizeUser(req.currentUser!);
    const candidateProfile =
      user.role === 'CANDIDATE'
        ? buildFullCandidateProfile(
            db.candidateProfiles.find((c) => c.userId === user.id)?.id || '',
          )
        : null;
    const recruiterRaw =
      user.role === 'RECRUITER'
        ? db.recruiterProfiles.find((r) => r.userId === user.id) || null
        : null;
    const recruiterProfile = recruiterRaw
      ? {
          ...recruiterRaw,
          company: db.companies.find((c) => c.id === recruiterRaw.companyId),
        }
      : null;
    const unreadNotifications = db.notifications.filter(
      (n) => n.userId === user.id && !n.isRead,
    ).length;

    res.json({ user, candidateProfile, recruiterProfile, unreadNotifications });
  });

  // ---------------- PUBLIC DISCOVERY ROUTES ----------------
  router.get('/stats/public', (_req, res) => {
    const db = getDb();
    res.json({
      activeJobs: db.jobs.filter((j) => j.isActive).length,
      companies: db.companies.length,
      verifiedCompanies: db.companies.filter((c) => c.isVerified).length,
      candidates: db.candidateProfiles.length,
      applications: db.applications.length,
    });
  });

  router.get('/categories', (_req, res) => {
    const db = getDb();
    const categories = db.categories.map((cat) => ({
      ...cat,
      jobCount: db.jobs.filter((j) => j.categoryId === cat.id && j.isActive).length,
    }));
    res.json({ categories });
  });

  router.get('/companies', (req, res) => {
    const db = getDb();
    const search = String(req.query.q || '').trim().toLowerCase();
    const verifiedOnly = req.query.verified === 'true';

    let list = db.companies.map((c) => ({
      ...c,
      openJobsCount: db.jobs.filter((j) => j.companyId === c.id && j.isActive).length,
    }));

    if (search) {
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(search) ||
          c.industry.toLowerCase().includes(search) ||
          c.headquarters.toLowerCase().includes(search),
      );
    }
    if (verifiedOnly) {
      list = list.filter((c) => c.isVerified);
    }

    res.json({ companies: list });
  });

  router.get('/companies/:slug', optionalAuth, (req: AuthRequest, res) => {
    const db = getDb();
    const company = db.companies.find(
      (c) => c.slug === req.params.slug || c.id === req.params.slug,
    );
    if (!company) {
      res.status(404).json({ error: 'Company not found' });
      return;
    }
    const candidateProfileId =
      req.currentUser?.role === 'CANDIDATE'
        ? db.candidateProfiles.find((c) => c.userId === req.currentUser!.id)?.id
        : null;

    const jobs = db.jobs
      .filter((j) => j.companyId === company.id && j.isActive)
      .map((j) => enrichJob(j, candidateProfileId));

    res.json({
      company: { ...company, openJobsCount: jobs.length },
      jobs,
    });
  });

  router.get('/jobs', optionalAuth, (req: AuthRequest, res) => {
    const db = getDb();
    const candidateProfileId =
      req.currentUser?.role === 'CANDIDATE'
        ? db.candidateProfiles.find((c) => c.userId === req.currentUser!.id)?.id
        : null;

    const q = String(req.query.q || '').trim().toLowerCase();
    const companyQuery = String(req.query.company || '').trim().toLowerCase();
    const location = String(req.query.location || '').trim().toLowerCase();
    const category = String(req.query.category || '').trim().toLowerCase();
    const employmentType = String(req.query.employmentType || '').trim();
    const experienceLevel = String(req.query.experienceLevel || '').trim();
    const workMode = String(req.query.workMode || '').trim();
    const minSalary = Number(req.query.minSalary || 0);
    const featured = req.query.featured === 'true';
    const sort = String(req.query.sort || 'newest');
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 9)));

    let filtered = db.jobs
      .filter((j) => j.isActive)
      .map((j) => enrichJob(j, candidateProfileId));

    if (featured) {
      filtered = filtered.filter((j) => j.isFeatured);
    }
    if (q) {
      filtered = filtered.filter(
        (j) =>
          j.title.toLowerCase().includes(q) ||
          j.description.toLowerCase().includes(q) ||
          (j.company?.name.toLowerCase().includes(q) ?? false) ||
          j.skillsRequired.some((s) => s.toLowerCase().includes(q)),
      );
    }
    if (companyQuery) {
      filtered = filtered.filter(
        (j) => j.company?.name.toLowerCase().includes(companyQuery) ?? false,
      );
    }
    if (location) {
      filtered = filtered.filter(
        (j) =>
          j.location.toLowerCase().includes(location) ||
          j.workMode.toLowerCase().includes(location),
      );
    }
    if (category) {
      filtered = filtered.filter(
        (j) =>
          j.category?.slug.toLowerCase() === category ||
          j.category?.name.toLowerCase() === category ||
          j.categoryId === category,
      );
    }
    if (employmentType) {
      filtered = filtered.filter((j) => j.employmentType === employmentType);
    }
    if (experienceLevel) {
      filtered = filtered.filter((j) => j.experienceLevel === experienceLevel);
    }
    if (workMode) {
      filtered = filtered.filter((j) => j.workMode === workMode);
    }
    if (minSalary > 0) {
      filtered = filtered.filter((j) => j.salaryMax >= minSalary);
    }

    if (sort === 'salary_desc') {
      filtered.sort((a, b) => b.salaryMax - a.salaryMax);
    } else if (sort === 'relevance' && q) {
      filtered.sort((a, b) => {
        const aTitle = a.title.toLowerCase().includes(q) ? 2 : 0;
        const bTitle = b.title.toLowerCase().includes(q) ? 2 : 0;
        if (aTitle !== bTitle) return bTitle - aTitle;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    } else {
      filtered.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;
    const items = filtered.slice(start, start + limit);

    res.json({
      jobs: items,
      pagination: { page: safePage, limit, total, totalPages },
    });
  });

  router.get('/jobs/:id', optionalAuth, (req: AuthRequest, res) => {
    const db = getDb();
    const jobIndex = db.jobs.findIndex((j) => j.id === req.params.id);
    if (jobIndex === -1) {
      res.status(404).json({ error: 'Job listing not found' });
      return;
    }

    db.jobs[jobIndex].viewsCount += 1;
    saveDb(db);

    const candidateProfileId =
      req.currentUser?.role === 'CANDIDATE'
        ? db.candidateProfiles.find((c) => c.userId === req.currentUser!.id)?.id
        : null;

    const job = enrichJob(db.jobs[jobIndex], candidateProfileId);
    const similarJobs = db.jobs
      .filter(
        (j) =>
          j.id !== job.id &&
          j.isActive &&
          (j.categoryId === job.categoryId || j.experienceLevel === job.experienceLevel),
      )
      .slice(0, 3)
      .map((j) => enrichJob(j, candidateProfileId));

    res.json({ job, similarJobs });
  });

  router.post('/jobs/:id/report', writeLimiter, (req, res) => {
    const schema = z.object({ reason: z.string().trim().min(5).max(300) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please describe why you are reporting this listing.' });
      return;
    }
    const db = getDb();
    const job = db.jobs.find((j) => j.id === req.params.id);
    if (!job) {
      res.status(404).json({ error: 'Job listing not found' });
      return;
    }
    job.isReported = true;
    job.reportReason = parsed.data.reason;
    saveDb(db);
    res.json({ message: 'Listing flagged for administrator review.' });
  });

  router.post('/contact', writeLimiter, (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      email: z.string().trim().email().max(150),
      subject: z.string().trim().min(3).max(150),
      message: z.string().trim().min(10).max(2000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please complete all fields' });
      return;
    }
    const db = getDb();
    db.contactMessages.unshift({
      id: `msg-${crypto.randomUUID()}`,
      ...parsed.data,
      status: 'New',
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.status(201).json({ message: 'Thank you for contacting CareerHub. Our team will respond shortly.' });
  });

  router.post('/newsletter', writeLimiter, (req, res) => {
    const schema = z.object({ email: z.string().trim().email().max(150) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid email address' });
      return;
    }
    const db = getDb();
    const emailLower = parsed.data.email.toLowerCase();
    if (!db.newsletterSubscribers.some((s) => s.email === emailLower)) {
      db.newsletterSubscribers.push({
        id: `sub-${crypto.randomUUID()}`,
        email: emailLower,
        createdAt: new Date().toISOString(),
      });
      saveDb(db);
    }
    res.json({ message: 'Subscribed to weekly CareerHub role alerts.' });
  });

  // ---------------- FILE UPLOADS & AUTHORIZED DOWNLOADS ----------------
  router.post(
    '/upload/resume',
    requireAuth,
    requireRole('CANDIDATE'),
    writeLimiter,
    upload.single('file'),
    async (req: AuthRequest, res) => {
      try {
        if (!req.file) {
          res.status(400).json({ error: 'Please choose a PDF or DOCX resume file (max 5 MB)' });
          return;
        }
        const allowedMimes = new Set([
          'application/pdf',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/msword',
        ]);
        const ext = path.extname(req.file.originalname).toLowerCase();
        if (!allowedMimes.has(req.file.mimetype) || !['.pdf', '.docx', '.doc'].includes(ext)) {
          res.status(400).json({ error: 'Only PDF, DOC, and DOCX files are permitted' });
          return;
        }
        if (ext === '.pdf' && !req.file.buffer.subarray(0, 4).toString('utf8').startsWith('%PDF')) {
          res.status(400).json({ error: 'Invalid PDF file signature' });
          return;
        }

        const db = getDb();
        const candidateProfile = db.candidateProfiles.find((c) => c.userId === req.currentUser!.id);
        if (!candidateProfile) {
          res.status(404).json({ error: 'Candidate profile not found' });
          return;
        }

        const safeFileName = `resume-${crypto.randomUUID()}${ext}`;
        const resolved = resolveSafeUploadPath(UPLOADS_DIR, safeFileName);
        if (!resolved) {
          res.status(400).json({ error: 'Invalid upload destination' });
          return;
        }
        if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
        fs.writeFileSync(resolved, req.file.buffer);

        // Mirror to Supabase Storage when configured
        const supabase = getSupabaseClient();
        const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || 'careerhub-assets';
        if (supabase) {
          await supabase.storage
            .from(bucket)
            .upload(`resumes/${safeFileName}`, req.file.buffer, {
              contentType: req.file.mimetype,
              upsert: false,
            })
            .catch((e) => console.error('Supabase storage upload warning:', e));
        }

        const title = String(req.body.title || req.file.originalname.replace(/\.[^.]+$/, '')).slice(0, 120);
        const makePrimary = req.body.isPrimary === 'true' || !db.resumes.some((r) => r.candidateId === candidateProfile.id);

        if (makePrimary) {
          db.resumes
            .filter((r) => r.candidateId === candidateProfile.id)
            .forEach((r) => {
              r.isPrimary = false;
            });
        }

        const newResume = {
          id: `res-${crypto.randomUUID()}`,
          candidateId: candidateProfile.id,
          title,
          fileName: path.basename(req.file.originalname).slice(0, 140),
          filePath: safeFileName,
          mimeType: req.file.mimetype,
          fileSizeBytes: req.file.size,
          isPrimary: makePrimary,
          createdAt: new Date().toISOString(),
        };
        db.resumes.unshift(newResume);
        saveDb(db);

        const { filePath: _fp, ...safeResume } = newResume;
        res.status(201).json({ resume: safeResume });
      } catch (err) {
        console.error('Resume upload failed:', err);
        res.status(500).json({ error: 'Failed to upload resume' });
      }
    },
  );

  router.post(
    '/upload/image',
    requireAuth,
    writeLimiter,
    upload.single('file'),
    async (req: AuthRequest, res) => {
      try {
        if (!req.file) {
          res.status(400).json({ error: 'Please select a PNG, JPEG, or WEBP image (max 2 MB)' });
          return;
        }
        if (req.file.size > 2 * 1024 * 1024) {
          res.status(400).json({ error: 'Image size must be 2 MB or less' });
          return;
        }
        const allowedMimes = new Set(['image/png', 'image/jpeg', 'image/webp']);
        const ext = path.extname(req.file.originalname).toLowerCase();
        if (!allowedMimes.has(req.file.mimetype) || !['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
          res.status(400).json({ error: 'Only PNG, JPG, and WEBP images are allowed' });
          return;
        }

        const safeFileName = `img-${crypto.randomUUID()}${ext}`;
        const resolved = resolveSafeUploadPath(UPLOADS_DIR, safeFileName);
        if (!resolved) {
          res.status(400).json({ error: 'Invalid upload target' });
          return;
        }
        if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
        fs.writeFileSync(resolved, req.file.buffer);

        const imageUrl = `/api/uploads/${safeFileName}`;
        const purpose = String(req.body.purpose || 'avatar');
        const db = getDb();

        if (purpose === 'company_logo' && req.currentUser!.role === 'RECRUITER') {
          const rec = db.recruiterProfiles.find((r) => r.userId === req.currentUser!.id);
          const company = rec ? db.companies.find((c) => c.id === rec.companyId) : null;
          if (company) {
            company.logoUrl = imageUrl;
            company.updatedAt = new Date().toISOString();
          }
        } else {
          const user = db.users.find((u) => u.id === req.currentUser!.id);
          if (user) {
            user.avatarUrl = imageUrl;
            user.updatedAt = new Date().toISOString();
          }
        }
        saveDb(db);
        res.status(201).json({ url: imageUrl });
      } catch (err) {
        console.error('Image upload failed:', err);
        res.status(500).json({ error: 'Failed to upload image' });
      }
    },
  );

  // Publicly serves safe uploaded images only (resumes require RBAC endpoint below)
  router.get('/uploads/:filename', (req, res) => {
    const filename = path.basename(req.params.filename);
    if (!filename.startsWith('img-')) {
      res.status(403).json({ error: 'Direct access restricted' });
      return;
    }
    const resolved = resolveSafeUploadPath(UPLOADS_DIR, filename);
    if (!resolved || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    res.sendFile(resolved);
  });

  // Authorized Resume Download for Candidate Owner, Reviewing Recruiter, or Admin
  router.get('/resumes/:id/download', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    const resume = db.resumes.find((r) => r.id === req.params.id);
    if (!resume) {
      res.status(404).json({ error: 'Resume not found' });
      return;
    }

    const user = req.currentUser!;
    let authorized = user.role === 'ADMIN';

    if (!authorized && user.role === 'CANDIDATE') {
      const cand = db.candidateProfiles.find((c) => c.userId === user.id);
      if (cand && cand.id === resume.candidateId) authorized = true;
    }

    if (!authorized && user.role === 'RECRUITER') {
      const rec = db.recruiterProfiles.find((r) => r.userId === user.id);
      if (rec) {
        const recJobIds = new Set(db.jobs.filter((j) => j.recruiterId === rec.id).map((j) => j.id));
        authorized = db.applications.some(
          (a) => a.resumeId === resume.id && recJobIds.has(a.jobId),
        );
      }
    }

    if (!authorized) {
      res.status(403).json({ error: 'You are not authorized to download this resume' });
      return;
    }

    const resolved = resolveSafeUploadPath(UPLOADS_DIR, resume.filePath);
    if (!resolved || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Resume file missing on server' });
      return;
    }
    res.download(resolved, resume.fileName);
  });

  // ---------------- CANDIDATE ROUTES ----------------
  router.get('/candidate/profile', requireAuth, requireRole('CANDIDATE'), (req: AuthRequest, res) => {
    const db = getDb();
    const prof = db.candidateProfiles.find((c) => c.userId === req.currentUser!.id);
    if (!prof) {
      res.status(404).json({ error: 'Candidate profile not found' });
      return;
    }
    res.json({ profile: buildFullCandidateProfile(prof.id) });
  });

  router.put('/candidate/profile', requireAuth, requireRole('CANDIDATE'), (req: AuthRequest, res) => {
    const schema = z.object({
      fullName: z.string().trim().min(2).max(100),
      headline: z.string().trim().max(200),
      bio: z.string().trim().max(2000),
      phone: z.string().trim().max(40),
      location: z.string().trim().max(120),
      experienceYears: z.coerce.number().int().min(0).max(60),
      desiredRole: z.string().trim().max(120),
      expectedSalary: z.coerce.number().int().min(0).max(2_000_000).nullable(),
      linkedinUrl: z.string().trim().max(250),
      githubUrl: z.string().trim().max(250),
      portfolioUrl: z.string().trim().max(250),
      availability: z.string().trim().max(60),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile fields' });
      return;
    }
    if (
      !isValidHttpUrl(parsed.data.linkedinUrl) ||
      !isValidHttpUrl(parsed.data.githubUrl) ||
      !isValidHttpUrl(parsed.data.portfolioUrl)
    ) {
      res.status(400).json({ error: 'External URLs must begin with http:// or https://' });
      return;
    }

    const db = getDb();
    const user = db.users.find((u) => u.id === req.currentUser!.id)!;
    const prof = db.candidateProfiles.find((c) => c.userId === user.id)!;

    user.fullName = parsed.data.fullName;
    user.updatedAt = new Date().toISOString();
    Object.assign(prof, {
      headline: parsed.data.headline,
      bio: parsed.data.bio,
      phone: parsed.data.phone,
      location: parsed.data.location,
      experienceYears: parsed.data.experienceYears,
      desiredRole: parsed.data.desiredRole,
      expectedSalary: parsed.data.expectedSalary,
      linkedinUrl: parsed.data.linkedinUrl,
      githubUrl: parsed.data.githubUrl,
      portfolioUrl: parsed.data.portfolioUrl,
      availability: parsed.data.availability,
      updatedAt: new Date().toISOString(),
    });
    saveDb(db);
    res.json({ profile: buildFullCandidateProfile(prof.id) });
  });

  // Education CRUD
  router.post('/candidate/education', requireAuth, requireRole('CANDIDATE'), (req: AuthRequest, res) => {
    const schema = z.object({
      institution: z.string().trim().min(2).max(160),
      degree: z.string().trim().min(2).max(100),
      fieldOfStudy: z.string().trim().min(2).max(120),
      startYear: z.coerce.number().int().min(1950).max(2035),
      endYear: z.coerce.number().int().min(1950).max(2035).nullable(),
      grade: z.string().trim().max(40).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid education entry' });
      return;
    }
    const db = getDb();
    const prof = db.candidateProfiles.find((c) => c.userId === req.currentUser!.id)!;
    const item = { id: `edu-${crypto.randomUUID()}`, candidateId: prof.id, ...parsed.data };
    db.education.push(item);
    saveDb(db);
    res.status(201).json({ education: item });
  });

  router.delete('/candidate/education/:id', requireAuth, requireRole('CANDIDATE'), (req: AuthRequest, res) => {
    const db = getDb();
    const prof = db.candidateProfiles.find((c) => c.userId === req.currentUser!.id)!;
    db.education = db.education.filter((e) => !(e.id === req.params.id && e.candidateId === prof.id));
    saveDb(db);
    res.json({ ok: true });
  });

  // Work Experience CRUD
  router.post('/candidate/experience', requireAuth, requireRole('CANDIDATE'), (req: AuthRequest, res) => {
    const schema = z.object({
      companyName: z.string().trim().min(2).max(140),
      jobTitle: z.string().trim().min(2).max(140),
      location: z.string().trim().max(120).optional().default(''),
      startDate: z.string().trim().min(4).max(30),
      endDate: z.string().trim().max(30).nullable(),
      isCurrent: z.boolean().default(false),
      description: z.string().trim().max(1500).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid experience entry' });
      return;
    }
    const db = getDb();
    const prof = db.candidateProfiles.find((c) => c.userId === req.currentUser!.id)!;
    const item = { id: `exp-${crypto.randomUUID()}`, candidateId: prof.id, ...parsed.data };
    db.workExperience.unshift(item);
    saveDb(db);
    res.status(201).json({ experience: item });
  });

  router.delete('/candidate/experience/:id', requireAuth, requireRole('CANDIDATE'), (req: AuthRequest, res) => {
    const db = getDb();
    const prof = db.candidateProfiles.find((c) => c.userId === req.currentUser!.id)!;
    db.workExperience = db.workExperience.filter((e) => !(e.id === req.params.id && e.candidateId === prof.id));
    saveDb(db);
    res.json({ ok: true });
  });

  // Skills CRUD
  router.post('/candidate/skills', requireAuth, requireRole('CANDIDATE'), (req: AuthRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(1).max(60),
      proficiency: z.enum(['Beginner', 'Intermediate', 'Advanced', 'Expert']).default('Intermediate'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid skill name' });
      return;
    }
    const db = getDb();
    const prof = db.candidateProfiles.find((c) => c.userId === req.currentUser!.id)!;
    if (db.skills.some((s) => s.candidateId === prof.id && s.name.toLowerCase() === parsed.data.name.toLowerCase())) {
      res.status(409).json({ error: 'Skill already listed on profile' });
      return;
    }
    const skill = { id: `sk-${crypto.randomUUID()}`, candidateId: prof.id, ...parsed.data };
    db.skills.push(skill);
    saveDb(db);
    res.status(201).json({ skill });
  });

  router.delete('/candidate/skills/:id', requireAuth, requireRole('CANDIDATE'), (req: AuthRequest, res) => {
    const db = getDb();
    const prof = db.candidateProfiles.find((c) => c.userId === req.currentUser!.id)!;
    db.skills = db.skills.filter((s) => !(s.id === req.params.id && s.candidateId === prof.id));
    saveDb(db);
    res.json({ ok: true });
  });

  // Certifications CRUD
  router.post('/candidate/certifications', requireAuth, requireRole('CANDIDATE'), (req: AuthRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(160),
      issuingOrganization: z.string().trim().min(2).max(140),
      issueDate: z.string().trim().min(4).max(30),
      credentialUrl: z.string().trim().max(250).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid certification' });
      return;
    }
    if (!isValidHttpUrl(parsed.data.credentialUrl)) {
      res.status(400).json({ error: 'Credential URL must begin with http:// or https://' });
      return;
    }
    const db = getDb();
    const prof = db.candidateProfiles.find((c) => c.userId === req.currentUser!.id)!;
    const cert = { id: `cert-${crypto.randomUUID()}`, candidateId: prof.id, ...parsed.data };
    db.certifications.push(cert);
    saveDb(db);
    res.status(201).json({ certification: cert });
  });

  router.delete('/candidate/certifications/:id', requireAuth, requireRole('CANDIDATE'), (req: AuthRequest, res) => {
    const db = getDb();
    const prof = db.candidateProfiles.find((c) => c.userId === req.currentUser!.id)!;
    db.certifications = db.certifications.filter((c) => !(c.id === req.params.id && c.candidateId === prof.id));
    saveDb(db);
    res.json({ ok: true });
  });

  // Resume management
  router.patch('/candidate/resumes/:id/primary', requireAuth, requireRole('CANDIDATE'), (req: AuthRequest, res) => {
    const db = getDb();
    const prof = db.candidateProfiles.find((c) => c.userId === req.currentUser!.id)!;
    const target = db.resumes.find((r) => r.id === req.params.id && r.candidateId === prof.id);
    if (!target) {
      res.status(404).json({ error: 'Resume not found' });
      return;
    }
    db.resumes.filter((r) => r.candidateId === prof.id).forEach((r) => {
      r.isPrimary = r.id === target.id;
    });
    saveDb(db);
    res.json({ ok: true });
  });

  router.delete('/candidate/resumes/:id', requireAuth, requireRole('CANDIDATE'), (req: AuthRequest, res) => {
    const db = getDb();
    const prof = db.candidateProfiles.find((c) => c.userId === req.currentUser!.id)!;
    const usedInApp = db.applications.some((a) => a.resumeId === req.params.id);
    if (usedInApp) {
      res.status(409).json({ error: 'This resume is attached to an active application and cannot be deleted.' });
      return;
    }
    db.resumes = db.resumes.filter((r) => !(r.id === req.params.id && r.candidateId === prof.id));
    saveDb(db);
    res.json({ ok: true });
  });

  // Saved Jobs & Saved Searches
  router.get('/candidate/saved-jobs', requireAuth, requireRole('CANDIDATE'), (req: AuthRequest, res) => {
    const db = getDb();
    const prof = db.candidateProfiles.find((c) => c.userId === req.currentUser!.id)!;
    const items = db.savedJobs
      .filter((s) => s.candidateId === prof.id)
      .map((s) => {
        const job = db.jobs.find((j) => j.id === s.jobId);
        return { ...s, job: job ? enrichJob(job, prof.id) : undefined };
      })
      .filter((s) => Boolean(s.job));
    res.json({ savedJobs: items });
  });

  router.post('/candidate/saved-jobs', requireAuth, requireRole('CANDIDATE'), (req: AuthRequest, res) => {
    const schema = z.object({ jobId: z.string().min(1) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Job ID required' });
      return;
    }
    const db = getDb();
    const prof = db.candidateProfiles.find((c) => c.userId === req.currentUser!.id)!;
    const existingIdx = db.savedJobs.findIndex(
      (s) => s.jobId === parsed.data.jobId && s.candidateId === prof.id,
    );
    if (existingIdx !== -1) {
      db.savedJobs.splice(existingIdx, 1);
      saveDb(db);
      res.json({ saved: false });
      return;
    }
    db.savedJobs.unshift({
      id: `sav-${crypto.randomUUID()}`,
      jobId: parsed.data.jobId,
      candidateId: prof.id,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.json({ saved: true });
  });

  router.get('/candidate/saved-searches', requireAuth, requireRole('CANDIDATE'), (req: AuthRequest, res) => {
    const db = getDb();
    const prof = db.candidateProfiles.find((c) => c.userId === req.currentUser!.id)!;
    res.json({ savedSearches: db.savedSearches.filter((s) => s.candidateId === prof.id) });
  });

  router.post('/candidate/saved-searches', requireAuth, requireRole('CANDIDATE'), (req: AuthRequest, res) => {
    const schema = z.object({
      label: z.string().trim().min(2).max(100),
      query: z.string().trim().max(120).optional().default(''),
      location: z.string().trim().max(120).optional().default(''),
      category: z.string().trim().max(120).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Label required for saved search' });
      return;
    }
    const db = getDb();
    const prof = db.candidateProfiles.find((c) => c.userId === req.currentUser!.id)!;
    const item = {
      id: `ss-${crypto.randomUUID()}`,
      candidateId: prof.id,
      ...parsed.data,
      createdAt: new Date().toISOString(),
    };
    db.savedSearches.unshift(item);
    saveDb(db);
    res.status(201).json({ savedSearch: item });
  });

  router.delete('/candidate/saved-searches/:id', requireAuth, requireRole('CANDIDATE'), (req: AuthRequest, res) => {
    const db = getDb();
    const prof = db.candidateProfiles.find((c) => c.userId === req.currentUser!.id)!;
    db.savedSearches = db.savedSearches.filter((s) => !(s.id === req.params.id && s.candidateId === prof.id));
    saveDb(db);
    res.json({ ok: true });
  });

  // Candidate Applications & Duplicate Prevention
  router.get('/candidate/applications', requireAuth, requireRole('CANDIDATE'), (req: AuthRequest, res) => {
    const db = getDb();
    const prof = db.candidateProfiles.find((c) => c.userId === req.currentUser!.id)!;
    const apps = db.applications
      .filter((a) => a.candidateId === prof.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((a) => {
        const job = db.jobs.find((j) => j.id === a.jobId);
        const resume = db.resumes.find((r) => r.id === a.resumeId);
        const interviews = db.interviews.filter((i) => i.applicationId === a.id);
        return {
          ...a,
          job: job ? enrichJob(job, prof.id) : undefined,
          resume: resume ? (({ filePath: _fp, ...r }) => r)(resume) : undefined,
          interviews,
        };
      });
    res.json({ applications: apps });
  });

  router.post('/applications', requireAuth, requireRole('CANDIDATE'), writeLimiter, (req: AuthRequest, res) => {
    const schema = z.object({
      jobId: z.string().min(1),
      resumeId: z.string().min(1),
      coverLetter: z.string().trim().max(3000).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Job and resume selection are required' });
      return;
    }

    const db = getDb();
    const prof = db.candidateProfiles.find((c) => c.userId === req.currentUser!.id);
    if (!prof) {
      res.status(404).json({ error: 'Candidate profile not found' });
      return;
    }

    const job = db.jobs.find((j) => j.id === parsed.data.jobId && j.isActive);
    if (!job) {
      res.status(404).json({ error: 'This job listing is no longer active' });
      return;
    }

    const resume = db.resumes.find((r) => r.id === parsed.data.resumeId && r.candidateId === prof.id);
    if (!resume) {
      res.status(400).json({ error: 'Selected resume not found in your profile' });
      return;
    }

    // Duplicate application check (unique constraint enforcement)
    if (db.applications.some((a) => a.jobId === job.id && a.candidateId === prof.id)) {
      res.status(409).json({ error: 'You have already applied to this job listing.' });
      return;
    }

    const now = new Date().toISOString();
    const application = {
      id: `app-${crypto.randomUUID()}`,
      jobId: job.id,
      candidateId: prof.id,
      resumeId: resume.id,
      coverLetter: parsed.data.coverLetter,
      status: 'Applied' as ApplicationStatus,
      recruiterNotes: '',
      createdAt: now,
      updatedAt: now,
    };
    db.applications.unshift(application);

    const rec = db.recruiterProfiles.find((r) => r.id === job.recruiterId);
    if (rec) {
      addNotification(
        rec.userId,
        'New Job Application Received',
        `${req.currentUser!.fullName} applied for ${job.title}.`,
        'info',
        '/recruiter/applicants',
      );
    }
    addNotification(
      req.currentUser!.id,
      'Application Submitted',
      `Your application for ${job.title} has been submitted.`,
      'success',
      '/candidate/applications',
    );
    saveDb(db);

    res.status(201).json({ application });
  });

  // ---------------- RECRUITER ROUTES ----------------
  router.get('/recruiter/company', requireAuth, requireRole('RECRUITER'), (req: AuthRequest, res) => {
    const db = getDb();
    const rec = db.recruiterProfiles.find((r) => r.userId === req.currentUser!.id);
    const company = rec ? db.companies.find((c) => c.id === rec.companyId) : null;
    if (!rec || !company) {
      res.status(404).json({ error: 'Company profile not found' });
      return;
    }
    res.json({ recruiter: rec, company });
  });

  router.put('/recruiter/company', requireAuth, requireRole('RECRUITER'), (req: AuthRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      industry: z.string().trim().min(2).max(100),
      size: z.string().trim().min(2).max(60),
      headquarters: z.string().trim().min(2).max(120),
      websiteUrl: z.string().trim().max(240),
      foundedYear: z.coerce.number().int().min(1800).max(2030).nullable(),
      description: z.string().trim().min(10).max(2500),
      jobTitle: z.string().trim().min(2).max(120),
      phone: z.string().trim().max(40),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid company details' });
      return;
    }
    if (!isValidHttpUrl(parsed.data.websiteUrl)) {
      res.status(400).json({ error: 'Website URL must start with http:// or https://' });
      return;
    }
    const db = getDb();
    const rec = db.recruiterProfiles.find((r) => r.userId === req.currentUser!.id)!;
    const company = db.companies.find((c) => c.id === rec.companyId)!;
    Object.assign(company, {
      name: parsed.data.name,
      industry: parsed.data.industry,
      size: parsed.data.size,
      headquarters: parsed.data.headquarters,
      websiteUrl: parsed.data.websiteUrl,
      foundedYear: parsed.data.foundedYear,
      description: parsed.data.description,
      updatedAt: new Date().toISOString(),
    });
    rec.jobTitle = parsed.data.jobTitle;
    rec.phone = parsed.data.phone;
    saveDb(db);
    res.json({ company, recruiter: rec });
  });

  router.get('/recruiter/jobs', requireAuth, requireRole('RECRUITER'), (req: AuthRequest, res) => {
    const db = getDb();
    const rec = db.recruiterProfiles.find((r) => r.userId === req.currentUser!.id);
    if (!rec) {
      res.status(404).json({ error: 'Recruiter profile not found' });
      return;
    }
    const jobs = db.jobs
      .filter((j) => j.recruiterId === rec.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((j) => enrichJob(j));
    res.json({ jobs });
  });

  const jobPayloadSchema = z.object({
    title: z.string().trim().min(3).max(160),
    categoryId: z.string().min(1),
    location: z.string().trim().min(2).max(120),
    workMode: z.enum(['Remote', 'Hybrid', 'On-site']),
    employmentType: z.enum(['Full-Time', 'Part-Time', 'Contract', 'Internship']),
    experienceLevel: z.enum(['Entry Level', 'Mid Level', 'Senior', 'Lead / Principal']),
    minExperienceYears: z.coerce.number().int().min(0).max(40),
    salaryMin: z.coerce.number().int().min(1000).max(2_000_000),
    salaryMax: z.coerce.number().int().min(1000).max(2_000_000),
    description: z.string().trim().min(20).max(5000),
    responsibilities: z.array(z.string().trim().min(2)).min(1).max(15),
    qualifications: z.array(z.string().trim().min(2)).min(1).max(15),
    skillsRequired: z.array(z.string().trim().min(1)).min(1).max(20),
    applicationDeadline: z.string().trim().min(8).max(30),
    isFeatured: z.boolean().optional().default(false),
  });

  router.post('/recruiter/jobs', requireAuth, requireRole('RECRUITER'), writeLimiter, (req: AuthRequest, res) => {
    const parsed = jobPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid job posting fields' });
      return;
    }
    if (parsed.data.salaryMax < parsed.data.salaryMin) {
      res.status(400).json({ error: 'Maximum salary must be greater than or equal to minimum salary' });
      return;
    }
    const db = getDb();
    const rec = db.recruiterProfiles.find((r) => r.userId === req.currentUser!.id)!;
    const now = new Date().toISOString();
    const job: Job = {
      id: `job-${crypto.randomUUID()}`,
      ...parsed.data,
      companyId: rec.companyId,
      recruiterId: rec.id,
      currency: 'USD',
      isActive: true,
      isReported: false,
      viewsCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    db.jobs.unshift(job);
    saveDb(db);
    res.status(201).json({ job: enrichJob(job) });
  });

  router.put('/recruiter/jobs/:id', requireAuth, requireRole('RECRUITER'), (req: AuthRequest, res) => {
    const parsed = jobPayloadSchema.partial().extend({ isActive: z.boolean().optional() }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update fields' });
      return;
    }
    const db = getDb();
    const rec = db.recruiterProfiles.find((r) => r.userId === req.currentUser!.id)!;
    const job = db.jobs.find((j) => j.id === req.params.id && j.recruiterId === rec.id);
    if (!job) {
      res.status(404).json({ error: 'Job posting not found in your workspace' });
      return;
    }
    Object.assign(job, parsed.data, { updatedAt: new Date().toISOString() });
    saveDb(db);
    res.json({ job: enrichJob(job) });
  });

  router.delete('/recruiter/jobs/:id', requireAuth, requireRole('RECRUITER'), (req: AuthRequest, res) => {
    const db = getDb();
    const rec = db.recruiterProfiles.find((r) => r.userId === req.currentUser!.id)!;
    const exists = db.jobs.some((j) => j.id === req.params.id && j.recruiterId === rec.id);
    if (!exists) {
      res.status(404).json({ error: 'Job not found in your workspace' });
      return;
    }
    db.jobs = db.jobs.filter((j) => j.id !== req.params.id);
    db.applications = db.applications.filter((a) => a.jobId !== req.params.id);
    db.savedJobs = db.savedJobs.filter((s) => s.jobId !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  router.get('/recruiter/applications', requireAuth, requireRole('RECRUITER'), (req: AuthRequest, res) => {
    const db = getDb();
    const rec = db.recruiterProfiles.find((r) => r.userId === req.currentUser!.id)!;
    const recJobs = db.jobs.filter((j) => j.recruiterId === rec.id);
    const recJobIds = new Set(recJobs.map((j) => j.id));

    const jobIdFilter = String(req.query.jobId || '').trim();
    const statusFilter = String(req.query.status || '').trim();
    const search = String(req.query.q || '').trim().toLowerCase();

    let apps = db.applications
      .filter((a) => recJobIds.has(a.jobId))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((a) => {
        const job = recJobs.find((j) => j.id === a.jobId);
        const candidate = buildFullCandidateProfile(a.candidateId);
        const resume = db.resumes.find((r) => r.id === a.resumeId);
        const interviews = db.interviews.filter((i) => i.applicationId === a.id);
        return {
          ...a,
          job: job ? enrichJob(job) : undefined,
          candidate: candidate || undefined,
          resume: resume ? (({ filePath: _fp, ...r }) => r)(resume) : undefined,
          interviews,
        };
      });

    if (jobIdFilter) apps = apps.filter((a) => a.jobId === jobIdFilter);
    if (statusFilter) apps = apps.filter((a) => a.status === statusFilter);
    if (search) {
      apps = apps.filter(
        (a) =>
          (a.candidate?.user.fullName.toLowerCase().includes(search) ?? false) ||
          (a.candidate?.headline.toLowerCase().includes(search) ?? false) ||
          (a.candidate?.skills.some((s) => s.name.toLowerCase().includes(search)) ?? false),
      );
    }

    res.json({ applications: apps });
  });

  router.patch('/recruiter/applications/:id/status', requireAuth, requireRole('RECRUITER'), (req: AuthRequest, res) => {
    const schema = z.object({
      status: z.enum([
        'Applied',
        'Under Review',
        'Shortlisted',
        'Interview Scheduled',
        'Selected',
        'Rejected',
      ]),
      recruiterNotes: z.string().trim().max(2000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status update' });
      return;
    }

    const db = getDb();
    const rec = db.recruiterProfiles.find((r) => r.userId === req.currentUser!.id)!;
    const app = db.applications.find((a) => a.id === req.params.id);
    if (!app) {
      res.status(404).json({ error: 'Application not found' });
      return;
    }
    const job = db.jobs.find((j) => j.id === app.jobId && j.recruiterId === rec.id);
    if (!job) {
      res.status(403).json({ error: 'Access denied to this application' });
      return;
    }

    app.status = parsed.data.status;
    if (parsed.data.recruiterNotes !== undefined) {
      app.recruiterNotes = parsed.data.recruiterNotes;
    }
    app.updatedAt = new Date().toISOString();

    const candProf = db.candidateProfiles.find((c) => c.id === app.candidateId);
    if (candProf) {
      addNotification(
        candProf.userId,
        `Application Status: ${app.status}`,
        `Your application for ${job.title} was updated to ${app.status}.`,
        app.status === 'Rejected' ? 'warning' : 'success',
        '/candidate/applications',
      );
    }
    saveDb(db);
    res.json({ application: app });
  });

  router.post('/recruiter/interviews', requireAuth, requireRole('RECRUITER'), (req: AuthRequest, res) => {
    const schema = z.object({
      applicationId: z.string().min(1),
      scheduledAt: z.string().min(8),
      durationMinutes: z.coerce.number().int().min(15).max(240),
      interviewType: z.enum(['Video Call', 'Technical Assessment', 'Phone Screen', 'On-site']),
      meetingLink: z.string().trim().max(300).optional().default(''),
      notes: z.string().trim().max(1500).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid interview details' });
      return;
    }
    if (!isValidHttpUrl(parsed.data.meetingLink)) {
      res.status(400).json({ error: 'Meeting link must begin with http:// or https://' });
      return;
    }

    const db = getDb();
    const rec = db.recruiterProfiles.find((r) => r.userId === req.currentUser!.id)!;
    const app = db.applications.find((a) => a.id === parsed.data.applicationId);
    if (!app) {
      res.status(404).json({ error: 'Application not found' });
      return;
    }
    const job = db.jobs.find((j) => j.id === app.jobId && j.recruiterId === rec.id);
    if (!job) {
      res.status(403).json({ error: 'Unauthorized to schedule interview for this application' });
      return;
    }

    const interview = {
      id: `int-${crypto.randomUUID()}`,
      applicationId: app.id,
      scheduledAt: parsed.data.scheduledAt,
      durationMinutes: parsed.data.durationMinutes,
      interviewType: parsed.data.interviewType,
      meetingLink: parsed.data.meetingLink,
      notes: parsed.data.notes,
      status: 'Scheduled' as const,
      createdAt: new Date().toISOString(),
    };
    db.interviews.unshift(interview);
    app.status = 'Interview Scheduled';
    app.updatedAt = new Date().toISOString();

    const candProf = db.candidateProfiles.find((c) => c.id === app.candidateId);
    if (candProf) {
      addNotification(
        candProf.userId,
        'Interview Scheduled',
        `${parsed.data.interviewType} scheduled for ${job.title} on ${new Date(parsed.data.scheduledAt).toLocaleDateString()}.`,
        'success',
        '/candidate/applications',
      );
    }
    saveDb(db);
    res.status(201).json({ interview });
  });

  router.get('/recruiter/analytics', requireAuth, requireRole('RECRUITER'), (req: AuthRequest, res) => {
    const db = getDb();
    const rec = db.recruiterProfiles.find((r) => r.userId === req.currentUser!.id)!;
    const recJobs = db.jobs.filter((j) => j.recruiterId === rec.id);
    const recJobIds = new Set(recJobs.map((j) => j.id));
    const recApps = db.applications.filter((a) => recJobIds.has(a.jobId));

    const pipelineStatuses: ApplicationStatus[] = [
      'Applied',
      'Under Review',
      'Shortlisted',
      'Interview Scheduled',
      'Selected',
      'Rejected',
    ];
    const pipeline = pipelineStatuses.map((status) => ({
      stage: status,
      count: recApps.filter((a) => a.status === status).length,
    }));

    const jobPerformance = recJobs.slice(0, 6).map((j) => ({
      name: j.title.length > 22 ? `${j.title.slice(0, 22)}...` : j.title,
      views: j.viewsCount,
      applications: recApps.filter((a) => a.jobId === j.id).length,
    }));

    // Applications over recent 7 days
    const applicationsOverTime = Array.from({ length: 7 }, (_, idx) => {
      const date = new Date(Date.now() - (6 - idx) * 86400000);
      const dayKey = date.toISOString().slice(0, 10);
      const label = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      return {
        date: label,
        applications: recApps.filter((a) => a.createdAt.slice(0, 10) === dayKey).length,
      };
    });

    const uniqueCandidates = new Set(recApps.map((a) => a.candidateId)).size;

    res.json({
      summary: {
        activeJobs: recJobs.filter((j) => j.isActive).length,
        totalJobs: recJobs.length,
        totalApplications: recApps.length,
        totalCandidates: uniqueCandidates,
        shortlisted: recApps.filter((a) => a.status === 'Shortlisted').length,
        interviewsScheduled: recApps.filter((a) => a.status === 'Interview Scheduled').length,
      },
      pipeline,
      jobPerformance,
      applicationsOverTime,
    });
  });

  // ---------------- ADMIN ROUTES ----------------
  router.get('/admin/overview', requireAuth, requireRole('ADMIN'), (_req, res) => {
    const db = getDb();
    const categoryStats = db.categories.map((cat) => ({
      name: cat.name.length > 16 ? `${cat.name.slice(0, 16)}...` : cat.name,
      jobs: db.jobs.filter((j) => j.categoryId === cat.id).length,
      applications: db.applications.filter((a) => {
        const job = db.jobs.find((j) => j.id === a.jobId);
        return job?.categoryId === cat.id;
      }).length,
    }));

    const roleDistribution = [
      { name: 'Job Seekers', value: db.users.filter((u) => u.role === 'CANDIDATE').length },
      { name: 'Recruiters', value: db.users.filter((u) => u.role === 'RECRUITER').length },
      { name: 'Administrators', value: db.users.filter((u) => u.role === 'ADMIN').length },
    ];

    res.json({
      metrics: {
        totalUsers: db.users.length,
        totalCandidates: db.users.filter((u) => u.role === 'CANDIDATE').length,
        totalRecruiters: db.users.filter((u) => u.role === 'RECRUITER').length,
        totalCompanies: db.companies.length,
        verifiedCompanies: db.companies.filter((c) => c.isVerified).length,
        totalJobs: db.jobs.length,
        activeJobs: db.jobs.filter((j) => j.isActive).length,
        reportedJobs: db.jobs.filter((j) => j.isReported).length,
        totalApplications: db.applications.length,
        unreadMessages: db.contactMessages.filter((m) => m.status === 'New').length,
      },
      categoryStats,
      roleDistribution,
    });
  });

  router.get('/admin/users', requireAuth, requireRole('ADMIN'), (_req, res) => {
    const db = getDb();
    res.json({ users: db.users.map(sanitizeUser) });
  });

  router.patch('/admin/users/:id/toggle', requireAuth, requireRole('ADMIN'), (req: AuthRequest, res) => {
    const db = getDb();
    const target = db.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    if (target.id === req.currentUser!.id) {
      res.status(400).json({ error: 'You cannot deactivate your own active administrator account' });
      return;
    }
    target.isActive = !target.isActive;
    target.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ user: sanitizeUser(target) });
  });

  router.patch('/admin/companies/:id/verify', requireAuth, requireRole('ADMIN'), (req, res) => {
    const db = getDb();
    const company = db.companies.find((c) => c.id === req.params.id);
    if (!company) {
      res.status(404).json({ error: 'Company not found' });
      return;
    }
    company.isVerified = !company.isVerified;
    company.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ company });
  });

  router.post('/admin/categories', requireAuth, requireRole('ADMIN'), (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(80),
      description: z.string().trim().max(240).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Category name is required' });
      return;
    }
    const db = getDb();
    const slug = parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (db.categories.some((c) => c.slug === slug)) {
      res.status(409).json({ error: 'Category already exists' });
      return;
    }
    const category = {
      id: `cat-${crypto.randomUUID()}`,
      name: parsed.data.name,
      slug,
      description: parsed.data.description,
    };
    db.categories.push(category);
    saveDb(db);
    res.status(201).json({ category });
  });

  router.delete('/admin/categories/:id', requireAuth, requireRole('ADMIN'), (req, res) => {
    const db = getDb();
    if (db.jobs.some((j) => j.categoryId === req.params.id)) {
      res.status(409).json({ error: 'Cannot delete a category that currently contains job listings' });
      return;
    }
    db.categories = db.categories.filter((c) => c.id !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  router.get('/admin/jobs', requireAuth, requireRole('ADMIN'), (_req, res) => {
    const db = getDb();
    const jobs = db.jobs
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((j) => enrichJob(j));
    res.json({ jobs });
  });

  router.patch('/admin/jobs/:id', requireAuth, requireRole('ADMIN'), (req, res) => {
    const schema = z.object({
      isActive: z.boolean().optional(),
      isFeatured: z.boolean().optional(),
      isReported: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid job moderation payload' });
      return;
    }
    const db = getDb();
    const job = db.jobs.find((j) => j.id === req.params.id);
    if (!job) {
      res.status(404).json({ error: 'Job not found' });
      return;
    }
    Object.assign(job, parsed.data, { updatedAt: new Date().toISOString() });
    if (parsed.data.isReported === false) job.reportReason = null;
    saveDb(db);
    res.json({ job: enrichJob(job) });
  });

  router.delete('/admin/jobs/:id', requireAuth, requireRole('ADMIN'), (req, res) => {
    const db = getDb();
    db.jobs = db.jobs.filter((j) => j.id !== req.params.id);
    db.applications = db.applications.filter((a) => a.jobId !== req.params.id);
    db.savedJobs = db.savedJobs.filter((s) => s.jobId !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  router.get('/admin/applications', requireAuth, requireRole('ADMIN'), (_req, res) => {
    const db = getDb();
    const applications = db.applications.map((a) => {
      const job = db.jobs.find((j) => j.id === a.jobId);
      const cand = db.candidateProfiles.find((c) => c.id === a.candidateId);
      const candUser = cand ? db.users.find((u) => u.id === cand.userId) : null;
      return {
        ...a,
        jobTitle: job?.title || 'Unknown Role',
        companyName: job ? db.companies.find((c) => c.id === job.companyId)?.name : '',
        candidateName: candUser?.fullName || 'Unknown Candidate',
        candidateEmail: candUser?.email || '',
      };
    });
    res.json({ applications });
  });

  router.get('/admin/messages', requireAuth, requireRole('ADMIN'), (_req, res) => {
    const db = getDb();
    res.json({ messages: db.contactMessages });
  });

  router.patch('/admin/messages/:id', requireAuth, requireRole('ADMIN'), (req, res) => {
    const schema = z.object({ status: z.enum(['New', 'Reviewed', 'Resolved']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }
    const db = getDb();
    const msg = db.contactMessages.find((m) => m.id === req.params.id);
    if (!msg) {
      res.status(404).json({ error: 'Message not found' });
      return;
    }
    msg.status = parsed.data.status;
    saveDb(db);
    res.json({ message: msg });
  });

  // ---------------- NOTIFICATIONS ----------------
  router.get('/notifications', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    const items = db.notifications
      .filter((n) => n.userId === req.currentUser!.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    res.json({ notifications: items });
  });

  router.patch('/notifications/:id/read', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    const notif = db.notifications.find(
      (n) => n.id === req.params.id && n.userId === req.currentUser!.id,
    );
    if (notif) {
      notif.isRead = true;
      saveDb(db);
    }
    res.json({ ok: true });
  });

  router.patch('/notifications/read-all', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    db.notifications
      .filter((n) => n.userId === req.currentUser!.id)
      .forEach((n) => {
        n.isRead = true;
      });
    saveDb(db);
    res.json({ ok: true });
  });

  return router;
}
