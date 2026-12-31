import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import admin from 'firebase-admin';
import { getFirestore } from 'firebase-admin/firestore';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '../..');
const CONFIG_PATH = path.join(PROJECT_ROOT, 'firebase-applet-config.json');

export function loadFirebaseConfig() {
  const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
  return JSON.parse(raw);
}

let adminAppInstance = null;
let firestoreInstance = null;

export function getAdminApp() {
  if (adminAppInstance) return adminAppInstance;
  const cfg = loadFirebaseConfig();
  if (admin.apps.length > 0) {
    adminAppInstance = admin.apps[0];
  } else {
    adminAppInstance = admin.initializeApp({
      projectId: cfg.projectId,
    });
  }
  return adminAppInstance;
}

class MemoryCollection {
  constructor(map, name) {
    this.map = map;
    this.name = name;
  }

  doc(id) {
    const docId = id || crypto.randomUUID();
    const map = this.map;
    return {
      id: docId,
      async get() {
        const val = map.get(docId);
        return {
          id: docId,
          exists: val !== undefined,
          data: () => (val === undefined ? undefined : structuredClone(val)),
        };
      },
      async set(data, opts = {}) {
        if (opts.merge && map.has(docId)) {
          map.set(docId, { ...map.get(docId), ...structuredClone(data) });
        } else {
          map.set(docId, structuredClone(data));
        }
      },
      async update(data) {
        const existing = map.get(docId) || {};
        map.set(docId, { ...existing, ...structuredClone(data) });
      },
      async delete() {
        map.delete(docId);
      },
    };
  }

  where(field, op, value) {
    return new MemoryQuery(this.map, [{ field, op, value }], null, null);
  }

  orderBy(field, dir = 'asc') {
    return new MemoryQuery(this.map, [], { field, dir }, null);
  }

  limit(n) {
    return new MemoryQuery(this.map, [], null, n);
  }

  async get() {
    return new MemoryQuery(this.map, [], null, null).get();
  }
}

class MemoryQuery {
  constructor(map, filters, order, limitCount) {
    this.map = map;
    this.filters = filters;
    this.order = order;
    this.limitCount = limitCount;
  }

  where(field, op, value) {
    return new MemoryQuery(this.map, [...this.filters, { field, op, value }], this.order, this.limitCount);
  }

  orderBy(field, dir = 'asc') {
    return new MemoryQuery(this.map, this.filters, { field, dir }, this.limitCount);
  }

  limit(n) {
    return new MemoryQuery(this.map, this.filters, this.order, n);
  }

  async get() {
    let entries = Array.from(this.map.entries()).map(([id, data]) => ({
      id,
      exists: true,
      data: () => structuredClone(data),
    }));
    for (const f of this.filters) {
      entries = entries.filter((doc) => {
        const v = doc.data()[f.field];
        if (f.op === '==') return v === f.value;
        if (f.op === '!=') return v !== f.value;
        if (f.op === 'in') return Array.isArray(f.value) && f.value.includes(v);
        return true;
      });
    }
    if (this.order) {
      const { field, dir } = this.order;
      entries.sort((a, b) => {
        const va = a.data()[field] ?? '';
        const vb = b.data()[field] ?? '';
        if (va < vb) return dir === 'desc' ? 1 : -1;
        if (va > vb) return dir === 'desc' ? -1 : 1;
        return 0;
      });
    }
    if (typeof this.limitCount === 'number') {
      entries = entries.slice(0, this.limitCount);
    }
    return { docs: entries, empty: entries.length === 0, size: entries.length };
  }
}

class MemoryFirestore {
  constructor() {
    this.collections = new Map();
  }

  collection(name) {
    if (!this.collections.has(name)) {
      this.collections.set(name, new Map());
    }
    return new MemoryCollection(this.collections.get(name), name);
  }

  reset() {
    this.collections.clear();
  }
}

const memoryDb = new MemoryFirestore();

export function getDb() {
  if (process.env.UCCA_TEST_STORE === 'memory') {
    return memoryDb;
  }
  if (firestoreInstance) return firestoreInstance;
  const cfg = loadFirebaseConfig();
  const app = getAdminApp();
  firestoreInstance = getFirestore(app, cfg.firestoreDatabaseId);
  return firestoreInstance;
}

export function resetTestDb() {
  if (process.env.UCCA_TEST_STORE === 'memory') {
    memoryDb.reset();
  }
}

/**
 * Storage abstraction keeping raw immutable biological files outside Firestore/PostgreSQL.
 * Supports local content-addressed storage and an S3-compatible adapter slot.
 */
export class RawArtifactStore {
  constructor() {
    this.driver = process.env.UCCA_STORAGE_DRIVER || 'local';
    this.baseDir = path.resolve(
      PROJECT_ROOT,
      process.env.UCCA_RAW_STORAGE_DIR || (process.env.K_SERVICE ? '/tmp/ucca_storage_data' : './storage_data')
    );
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
  }

  getStatus() {
    if (this.driver === 's3') {
      const configured = Boolean(process.env.S3_BUCKET && process.env.S3_ACCESS_KEY && process.env.S3_SECRET_KEY);
      return {
        driver: 's3',
        status: configured ? 'CONFIGURED' : 'PENDING_EXTERNAL_CONFIGURATION',
        bucket: process.env.S3_BUCKET || null,
        endpoint: process.env.S3_ENDPOINT || null,
      };
    }
    return {
      driver: 'local_immutable_cas',
      status: 'ACTIVE',
      baseDir: this.baseDir,
    };
  }

  saveImmutable(ownerId, originalFilename, buffer) {
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const safeOwner = ownerId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const ext = path.extname(originalFilename || '.dat').replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12) || '.dat';
    const ownerDir = path.join(this.baseDir, safeOwner);
    fs.mkdirSync(ownerDir, { recursive: true });
    const storageKey = `${safeOwner}/${sha256}${ext}`;
    const fullPath = path.join(this.baseDir, storageKey);
    if (!fs.existsSync(fullPath)) {
      fs.writeFileSync(fullPath, buffer, { mode: 0o600 });
    }
    return {
      sha256,
      storageKey,
      sizeBytes: buffer.length,
      driver: this.driver === 's3' ? 's3_pending_fallback_local' : 'local_immutable_cas',
    };
  }

  readImmutable(ownerId, storageKey) {
    const safeOwner = ownerId.replace(/[^a-zA-Z0-9_-]/g, '_');
    if (!storageKey || !storageKey.startsWith(`${safeOwner}/`)) {
      throw new Error('Unauthorized artifact access: tenant boundary mismatch');
    }
    const fullPath = path.resolve(this.baseDir, storageKey);
    if (!fullPath.startsWith(this.baseDir + path.sep)) {
      throw new Error('Path traversal blocked');
    }
    if (!fs.existsSync(fullPath)) {
      return null;
    }
    return fs.readFileSync(fullPath);
  }
}

export const rawArtifactStore = new RawArtifactStore();
