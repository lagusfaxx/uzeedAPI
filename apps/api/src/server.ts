import 'dotenv/config';

import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { PrismaClient, PaymentStatus, Role } from '@prisma/client';
import argon2 from 'argon2';
import multer from 'multer';
import { z } from 'zod';
import cron from 'node-cron';
import nodemailer from 'nodemailer';

const prisma = new PrismaClient();

const PORT = Number(process.env.PORT || 3001);
const APP_URL = process.env.APP_URL || 'http://localhost:3000';
const CORS_ORIGIN = process.env.CORS_ORIGIN || APP_URL;

const SESSION_SECRET = process.env.SESSION_SECRET || 'dev_secret_change_me';
const COOKIE_SECURE = process.env.COOKIE_SECURE === 'true';
const MEMBERSHIP_DAYS = Number(process.env.MEMBERSHIP_DAYS || 30);

const KHIPU_BASE_URL = process.env.KHIPU_BASE_URL || 'https://payment-api.khipu.com';
const KHIPU_API_KEY = process.env.KHIPU_API_KEY || '';
// Merchant secret (used only to verify webhook signature header x-khipu-signature)
const KHIPU_MERCHANT_SECRET = process.env.KHIPU_MERCHANT_SECRET || '';

const KHIPU_NOTIFY_URL = process.env.KHIPU_NOTIFY_URL || `${process.env.API_URL || 'http://localhost:3001'}/billing/khipu/notify`;
const KHIPU_RETURN_URL = process.env.KHIPU_RETURN_URL || `${APP_URL}/billing/return`;
const KHIPU_CANCEL_URL = process.env.KHIPU_CANCEL_URL || `${APP_URL}/billing/cancel`;

// --- raw body capture for signature verification ---
function rawBodySaver(req: any, _res: any, buf: Buffer) {
  if (buf && buf.length) {
    req.rawBody = buf.toString('utf8');
  }
}

const app = express();
app.set('trust proxy', 1);

app.use(helmet({
  contentSecurityPolicy: false,
}));

app.use(cors({
  origin: CORS_ORIGIN,
  credentials: true,
}));

app.use(rateLimit({
  windowMs: 60_000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
}));

app.use(express.json({ verify: rawBodySaver }));

// Static files for uploads
const uploadsDir = process.env.UPLOADS_DIR || path.join(process.cwd(), 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });
app.use('/uploads', express.static(uploadsDir));

// Sessions stored in Postgres
const PgSession = connectPgSimple(session);
app.use(
  session({
    name: 'uzeed.sid',
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: COOKIE_SECURE,
      maxAge: 1000 * 60 * 60 * 24 * 30,
    },
    store: new PgSession({
      conString: process.env.DATABASE_URL,
      createTableIfMissing: true,
    }),
  })
);

type AuthedRequest = express.Request & { session: session.Session & { userId?: string } };

async function requireAuth(req: AuthedRequest, res: express.Response, next: express.NextFunction) {
  if (!req.session.userId) return res.status(401).json({ error: 'UNAUTHENTICATED' });
  next();
}

async function requireAdmin(req: AuthedRequest, res: express.Response, next: express.NextFunction) {
  if (!req.session.userId) return res.status(401).json({ error: 'UNAUTHENTICATED' });
  const user = await prisma.user.findUnique({ where: { id: req.session.userId }, select: { role: true } });
  if (!user || user.role !== Role.ADMIN) return res.status(403).json({ error: 'FORBIDDEN' });
  next();
}

function publicUser(u: any) {
  return {
    id: u.id,
    email: u.email,
    role: u.role,
    membershipExpiresAt: u.membershipExpiresAt ? u.membershipExpiresAt.toISOString() : null,
  };
}

// --- Auth ---
const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(200),
});

app.post('/auth/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT', details: parsed.error.flatten() });

  const { email, password } = parsed.data;
  const passwordHash = await argon2.hash(password);

  try {
    const user = await prisma.user.create({ data: { email: email.toLowerCase(), passwordHash } });
    (req as AuthedRequest).session.userId = user.id;
    return res.json({ user: publicUser(user) });
  } catch (e: any) {
    if (e?.code === 'P2002') return res.status(409).json({ error: 'EMAIL_TAKEN' });
    return res.status(500).json({ error: 'SERVER_ERROR' });
  }
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

app.post('/auth/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT' });

  const { email, password } = parsed.data;
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user) return res.status(401).json({ error: 'INVALID_CREDENTIALS' });

  const ok = await argon2.verify(user.passwordHash, password);
  if (!ok) return res.status(401).json({ error: 'INVALID_CREDENTIALS' });

  (req as AuthedRequest).session.userId = user.id;
  return res.json({ user: publicUser(user) });
});

app.post('/auth/logout', (req, res) => {
  (req as AuthedRequest).session.destroy(() => {
    res.clearCookie('uzeed.sid');
    res.json({ ok: true });
  });
});

app.get('/me', requireAuth, async (req: AuthedRequest, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.session.userId! } });
  if (!user) return res.status(401).json({ error: 'UNAUTHENTICATED' });
  res.json({ user: publicUser(user) });
});

// --- Posts ---
app.get('/posts', async (req: express.Request, res) => {
  const userId = (req as AuthedRequest).session?.userId;
  let hasAccess = false;
  if (userId) {
    const u = await prisma.user.findUnique({ where: { id: userId }, select: { membershipExpiresAt: true } });
    hasAccess = !!u?.membershipExpiresAt && u.membershipExpiresAt.getTime() > Date.now();
  }

  const posts = await prisma.post.findMany({
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: { id: true, title: true, body: true, imageUrl: true, videoUrl: true, createdAt: true },
  });

  // Paywall masking
  const out = posts.map((p) => {
    if (hasAccess) return { ...p, createdAt: p.createdAt.toISOString(), locked: false };
    return {
      id: p.id,
      title: p.title,
      body: '',
      imageUrl: p.imageUrl ? p.imageUrl : null,
      videoUrl: null,
      createdAt: p.createdAt.toISOString(),
      locked: true,
    };
  });

  res.json({ posts: out, hasAccess });
});

const postSchema = z.object({
  title: z.string().min(1).max(200),
  body: z.string().min(1).max(5000),
});

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).slice(0, 10);
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
});

app.post('/posts', requireAdmin, upload.fields([{ name: 'image' }, { name: 'video' }]), async (req: AuthedRequest, res) => {
  const parsed = postSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT', details: parsed.error.flatten() });

  const files = req.files as Record<string, Express.Multer.File[]> | undefined;
  const image = files?.image?.[0];
  const video = files?.video?.[0];

  const imageUrl = image ? `/uploads/${image.filename}` : null;
  const videoUrl = video ? `/uploads/${video.filename}` : null;

  const post = await prisma.post.create({
    data: {
      title: parsed.data.title,
      body: parsed.data.body,
      imageUrl,
      videoUrl,
      authorId: req.session.userId!,
    },
  });

  res.json({ post });
});

// --- Billing (Khipu Instant Payments v3.0) ---
const createPaymentSchema = z.object({
  amount: z.number().positive(),
  currency: z.string().default('CLP'),
});

function makeIdempotencyKey(userId: string) {
  return `mship_${userId}_${crypto.randomUUID()}`;
}

async function khipuCreatePayment(params: {
  subject: string;
  amount: number;
  currency: string;
  return_url: string;
  cancel_url: string;
  notify_url: string;
  notify_api_version: '3.0';
  payer_email?: string;
}) {
  if (!KHIPU_API_KEY) throw new Error('KHIPU_API_KEY not configured');

  const resp = await fetch(`${KHIPU_BASE_URL}/v3/payments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': KHIPU_API_KEY,
    },
    body: JSON.stringify(params),
  });

  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(`KHIPU_CREATE_PAYMENT_FAILED ${resp.status}: ${text}`);
  }
  return JSON.parse(text) as {
    payment_id: string;
    payment_url: string;
    app_url?: string;
    ready_for_terminal?: boolean;
  };
}

// create a manual monthly payment (renews access by MEMBERSHIP_DAYS)
app.post('/billing/khipu/create-payment', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = createPaymentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT' });

  const user = await prisma.user.findUnique({ where: { id: req.session.userId! }, select: { email: true } });
  if (!user) return res.status(401).json({ error: 'UNAUTHENTICATED' });

  const idempotencyKey = makeIdempotencyKey(req.session.userId!);

  const payment = await prisma.payment.create({
    data: {
      userId: req.session.userId!,
      amount: parsed.data.amount,
      currency: parsed.data.currency,
      subject: `Suscripción mensual uzeed.cl (${MEMBERSHIP_DAYS} días)`,
      idempotencyKey,
      status: PaymentStatus.PENDING,
    },
  });

  try {
    const created = await khipuCreatePayment({
      subject: payment.subject,
      amount: Number(parsed.data.amount),
      currency: parsed.data.currency,
      return_url: `${KHIPU_RETURN_URL}?paymentId=${payment.id}`,
      cancel_url: `${KHIPU_CANCEL_URL}?paymentId=${payment.id}`,
      notify_url: KHIPU_NOTIFY_URL,
      notify_api_version: '3.0',
      payer_email: user.email,
    });

    await prisma.payment.update({
      where: { id: payment.id },
      data: { providerRef: created.payment_id },
    });

    res.json({
      paymentId: payment.id,
      providerPaymentId: created.payment_id,
      redirectUrl: created.payment_url,
    });
  } catch (e: any) {
    await prisma.payment.update({ where: { id: payment.id }, data: { status: PaymentStatus.FAILED } });
    res.status(502).json({ error: 'PAYMENT_PROVIDER_ERROR', message: String(e?.message || e) });
  }
});

// status endpoint
app.get('/billing/status', requireAuth, async (req: AuthedRequest, res) => {
  const paymentId = String(req.query.paymentId || '');
  const payment = await prisma.payment.findFirst({
    where: { id: paymentId, userId: req.session.userId! },
  });
  if (!payment) return res.status(404).json({ error: 'NOT_FOUND' });
  res.json({ payment });
});

// Webhook notify: verify signature x-khipu-signature (HMAC SHA256 base64) using merchant secret
function verifyKhipuSignature(rawBody: string, header: string | undefined) {
  if (!KHIPU_MERCHANT_SECRET) return { ok: true, reason: 'no_secret_configured' as const };
  if (!header) return { ok: false, reason: 'missing_header' as const };

  const parts = header.split(',').map((p) => p.trim());
  let t: string | undefined;
  let s: string | undefined;
  for (const p of parts) {
    const [k, v] = p.split('=', 2);
    if (k === 't') t = v;
    if (k === 's') s = v;
  }
  if (!t || !s) return { ok: false, reason: 'invalid_header' as const };

  const toHash = `${t}.${rawBody}`;
  const expected = crypto.createHmac('sha256', KHIPU_MERCHANT_SECRET).update(toHash).digest('base64');
  const ok = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(s));
  return { ok, reason: ok ? 'ok' as const : 'mismatch' as const };
}

app.post('/billing/khipu/notify', async (req: any, res) => {
  // IMPORTANT: do not manipulate JSON before verification, use rawBody
  const rawBody = req.rawBody as string | undefined;
  const sigHeader = req.headers['x-khipu-signature'] as string | undefined;

  if (!rawBody) return res.status(400).send('Missing raw body');

  const sig = verifyKhipuSignature(rawBody, sigHeader);
  if (!sig.ok) return res.status(401).send('Invalid signature');

  const event = req.body as any;
  const providerPaymentId = event?.payment_id as string | undefined;
  const conciliationDate = event?.conciliation_date as string | undefined;

  if (!providerPaymentId) return res.status(400).send('Missing payment_id');

  // idempotent processing
  const payment = await prisma.payment.findUnique({ where: { providerRef: providerPaymentId } });
  if (!payment) {
    // Unknown payment id: still 200 so Khipu does not retry forever.
    return res.status(200).send('OK');
  }

  if (payment.status === PaymentStatus.PAID) {
    return res.status(200).send('OK');
  }

  // mark paid + extend membership
  const paidAt = conciliationDate ? new Date(conciliationDate) : new Date();

  await prisma.$transaction(async (tx) => {
    const updated = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: PaymentStatus.PAID,
        paidAt,
      },
    });

    const user = await tx.user.findUnique({ where: { id: updated.userId } });
    if (!user) return;

    const now = new Date();
    const base = user.membershipExpiresAt && user.membershipExpiresAt.getTime() > now.getTime()
      ? user.membershipExpiresAt
      : now;

    const expires = new Date(base.getTime() + MEMBERSHIP_DAYS * 24 * 60 * 60 * 1000);
    await tx.user.update({ where: { id: user.id }, data: { membershipExpiresAt: expires } });
  });

  res.status(200).send('OK');
});

// Healthcheck
app.get('/health', (_req, res) => res.json({ ok: true }));

// --- Email reminders (optional) ---
const SMTP_HOST = process.env.SMTP_HOST;
const SMTP_PORT = process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : undefined;
const SMTP_USER = process.env.SMTP_USER;
const SMTP_PASS = process.env.SMTP_PASS;
const SMTP_FROM = process.env.SMTP_FROM;

const transporter = SMTP_HOST && SMTP_PORT && SMTP_USER && SMTP_PASS && SMTP_FROM
  ? nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_PORT === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    })
  : null;

async function sendRenewalEmail(to: string) {
  if (!transporter || !SMTP_FROM) return;
  const renewLink = `${APP_URL}/dashboard?renew=1`;
  await transporter.sendMail({
    from: SMTP_FROM,
    to,
    subject: 'Tu suscripción vence pronto - Renueva',
    html: `<p>Tu suscripción vence en 3 días.</p><p><a href="${renewLink}">Renovar ahora</a></p>`,
  });
}

// Every day at 09:00 server time
cron.schedule('0 9 * * *', async () => {
  try {
    if (!transporter) return;
    const now = new Date();
    const in3d = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

    const users = await prisma.user.findMany({
      where: {
        membershipExpiresAt: { not: null },
      },
      select: { email: true, membershipExpiresAt: true },
    });

    for (const u of users) {
      if (!u.membershipExpiresAt) continue;
      // within next 3 days
      const diff = u.membershipExpiresAt.getTime() - in3d.getTime();
      if (diff <= 0 && u.membershipExpiresAt.getTime() > now.getTime()) {
        await sendRenewalEmail(u.email);
      }
    }
  } catch {
    // swallow cron errors
  }
});

async function ensureDb() {
  if (process.env.PRISMA_DB_PUSH !== "true") return;
  const { execSync } = await import("node:child_process");
  execSync("pnpm exec prisma db push --schema=prisma/schema.prisma", { stdio: "inherit" });
}

async function main() {
  await ensureDb();
  app.listen(PORT, () => {
    console.log("API listening on :" + PORT);
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
