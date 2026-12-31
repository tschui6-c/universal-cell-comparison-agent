import admin from 'firebase-admin';
import { getAdminApp } from '../storage/store.js';

const DEFAULT_DEVELOPER_EMAILS = ['chuijacquelinechui@gmail.com'];

export function getDeveloperAllowlist() {
  const fromEnv = (process.env.UCCA_DEVELOPER_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return new Set([...DEFAULT_DEVELOPER_EMAILS, ...fromEnv]);
}

export function isDeveloperUser(user) {
  if (!user) return false;
  if (user.role === 'developer' || user.role === 'admin') return true;
  if (user.email && getDeveloperAllowlist().has(user.email.toLowerCase())) return true;
  return false;
}

async function verifyBearerToken(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  // Deterministic unit/integration test mode ONLY (explicit env flag, never active in Cloud Run)
  if (process.env.UCCA_TEST_STORE === 'memory' && !process.env.K_SERVICE) {
    if (token === 'test-researcher-token') {
      return {
        uid: 'test-researcher-uid',
        email: 'researcher@lab.example.org',
        name: 'Dr. Test Researcher',
        role: 'researcher',
        emailVerified: true,
      };
    }
    if (token === 'test-researcher-b-token') {
      return {
        uid: 'test-researcher-b-uid',
        email: 'other-lab@lab.example.org',
        name: 'Dr. Other Lab',
        role: 'researcher',
        emailVerified: true,
      };
    }
    if (token === 'test-developer-token') {
      return {
        uid: 'test-developer-uid',
        email: 'chuijacquelinechui@gmail.com',
        name: 'UCCA Lead Developer',
        role: 'developer',
        emailVerified: true,
      };
    }
    throw new Error('Invalid test token');
  }

  const app = getAdminApp();
  const decoded = await admin.auth(app).verifyIdToken(token, true);
  const email = decoded.email || '';
  const role =
    decoded.role === 'developer' || getDeveloperAllowlist().has(email.toLowerCase())
      ? 'developer'
      : 'researcher';
  return {
    uid: decoded.uid,
    email,
    name: decoded.name || email.split('@')[0] || 'Researcher',
    picture: decoded.picture || null,
    emailVerified: Boolean(decoded.email_verified),
    role,
  };
}

export async function requireAuth(req, res, next) {
  try {
    const user = await verifyBearerToken(req.headers.authorization);
    if (!user) {
      return res.status(401).json({
        error: 'AUTHENTICATION_REQUIRED',
        message: 'Sign in with Google to access or persist comparison analyses.',
      });
    }
    req.user = user;
    return next();
  } catch (err) {
    return res.status(401).json({
      error: 'INVALID_TOKEN',
      message: 'Authentication token verification failed. Please sign in again.',
    });
  }
}

export async function optionalAuth(req, _res, next) {
  try {
    const user = await verifyBearerToken(req.headers.authorization);
    req.user = user || null;
  } catch {
    req.user = null;
  }
  return next();
}

export async function requireDeveloper(req, res, next) {
  try {
    const user = await verifyBearerToken(req.headers.authorization);
    if (!user) {
      return res.status(401).json({
        error: 'DEVELOPER_AUTH_REQUIRED',
        message: 'Developer console requires authenticated developer credentials.',
      });
    }
    if (!isDeveloperUser(user)) {
      return res.status(403).json({
        error: 'DEVELOPER_ROLE_REQUIRED',
        message: 'Access denied. Ordinary researcher accounts cannot access the Developer Monitoring Console.',
      });
    }
    req.user = user;
    return next();
  } catch {
    return res.status(401).json({
      error: 'INVALID_TOKEN',
      message: 'Developer token verification failed.',
    });
  }
}
