import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

interface BackupManifest {
  version: 1 | 2;
  encrypted?: boolean;
  createdAt: string;
  sourceFile: string;
  sizeBytes: number;
  sha256: string;
  accountCount: number;
  sessionCount: number;
}

function resolveBackupEncryptionKey(): Buffer | null {
  const raw = (process.env.BACKUP_ENCRYPTION_KEY || '').trim();
  if (!raw) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'BACKUP_ENCRYPTION_KEY é obrigatória em produção para criptografar backups com AES-256-GCM.',
      );
    }
    return null;
  }
  return Buffer.from(
    crypto.hkdfSync(
      'sha256',
      Buffer.from(raw, 'utf8'),
      Buffer.from('leveluplive-backup-salt-v1', 'utf8'),
      Buffer.from('leveluplive-backup-aes256gcm', 'utf8'),
      32,
    ),
  );
}

function encryptBackupBuffer(plain: Buffer, key: Buffer): Buffer {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from('LULBKP2:', 'ascii'), iv, tag, encrypted]);
}

function decryptBackupBuffer(stored: Buffer, key: Buffer): Buffer {
  const magic = stored.subarray(0, 8).toString('ascii');
  if (magic !== 'LULBKP2:') {
    throw new Error('Formato de backup criptografado inválido.');
  }
  const iv = stored.subarray(8, 20);
  const tag = stored.subarray(20, 36);
  const ciphertext = stored.subarray(36);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function sha256Buffer(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function resolvePaths() {
  const root = process.cwd();
  const dataDir = path.resolve(process.env.DATA_DIR || path.join(root, '.data'));
  const accountsFile = path.join(dataDir, 'accounts.json');
  const backupDir = path.resolve(process.env.BACKUP_DIR || path.join(root, 'backups'));
  return { dataDir, accountsFile, backupDir };
}

export function createVerifiedBackup(sourceFile: string, backupDir: string): {
  backupFile: string;
  manifestFile: string;
  manifest: BackupManifest;
} {
  if (!fs.existsSync(sourceFile)) {
    throw new Error(`Arquivo de origem não encontrado: ${sourceFile}`);
  }

  const rawBuffer = fs.readFileSync(sourceFile);
  const parsed = JSON.parse(rawBuffer.toString('utf8')) as {
    users?: unknown[];
    accounts?: unknown[];
    sessions?: unknown[] | Record<string, unknown>;
  };
  const usersList = Array.isArray(parsed.users)
    ? parsed.users
    : Array.isArray(parsed.accounts)
      ? parsed.accounts
      : null;
  if (!usersList) {
    throw new Error('Estrutura de accounts.json inválida: campo users ausente.');
  }

  const sessionCount = Array.isArray(parsed.sessions)
    ? parsed.sessions.length
    : parsed.sessions && typeof parsed.sessions === 'object'
      ? Object.keys(parsed.sessions).length
      : 0;

  fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const encKey = resolveBackupEncryptionKey();
  const isEncrypted = encKey !== null;
  const payloadToWrite = encKey ? encryptBackupBuffer(rawBuffer, encKey) : rawBuffer;
  const backupFile = path.join(
    backupDir,
    isEncrypted ? `accounts-backup-${stamp}.json.enc` : `accounts-backup-${stamp}.json`,
  );
  const manifestFile = `${backupFile}.manifest.json`;

  fs.writeFileSync(backupFile, payloadToWrite, { mode: 0o600 });
  const manifest: BackupManifest = {
    version: isEncrypted ? 2 : 1,
    encrypted: isEncrypted,
    createdAt: new Date().toISOString(),
    sourceFile,
    sizeBytes: payloadToWrite.byteLength,
    sha256: sha256Buffer(payloadToWrite),
    accountCount: usersList.length,
    sessionCount,
  };
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2), { mode: 0o600 });

  return { backupFile, manifestFile, manifest };
}

export function restoreVerifiedBackup(backupFile: string, targetFile: string): BackupManifest {
  const manifestFile = `${backupFile}.manifest.json`;
  if (!fs.existsSync(backupFile) || !fs.existsSync(manifestFile)) {
    throw new Error('Backup ou manifesto SHA-256 ausente.');
  }

  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as BackupManifest;
  const storedBuffer = fs.readFileSync(backupFile);
  const actualHash = sha256Buffer(storedBuffer);

  if (actualHash !== manifest.sha256) {
    throw new Error(
      `Falha de integridade SHA-256! Esperado=${manifest.sha256}, Obtido=${actualHash}`,
    );
  }

  let backupBuffer: Buffer = storedBuffer;
  if (manifest.encrypted || storedBuffer.subarray(0, 8).toString('ascii') === 'LULBKP2:') {
    const encKey = resolveBackupEncryptionKey();
    if (!encKey) {
      throw new Error('BACKUP_ENCRYPTION_KEY é obrigatória para restaurar um backup criptografado.');
    }
    backupBuffer = decryptBackupBuffer(storedBuffer, encKey);
  }

  // Validate JSON before writing atomically
  const parsed = JSON.parse(backupBuffer.toString('utf8')) as {
    users?: unknown[];
    accounts?: unknown[];
  };
  if (!Array.isArray(parsed.users) && !Array.isArray(parsed.accounts)) {
    throw new Error('Arquivo de backup corrompido: campo users ausente.');
  }

  fs.mkdirSync(path.dirname(targetFile), { recursive: true, mode: 0o700 });
  const tmpTarget = `${targetFile}.${crypto.randomBytes(6).toString('hex')}.restore.tmp`;
  fs.writeFileSync(tmpTarget, backupBuffer, { mode: 0o600 });
  fs.renameSync(tmpTarget, targetFile);
  return manifest;
}

function runCli() {
  const args = process.argv.slice(2);
  const { accountsFile, backupDir } = resolvePaths();

  if (args.includes('--test-restore')) {
    const isolatedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'leveluplive-backup-test-'));
    try {
      const sourceToTest = fs.existsSync(accountsFile)
        ? accountsFile
        : path.join(isolatedDir, 'synthetic-accounts.json');

      if (!fs.existsSync(sourceToTest)) {
        fs.writeFileSync(
          sourceToTest,
          JSON.stringify({ version: 1, users: [{ id: 'test-1', email: 'test@example.com' }], sessions: {} }),
        );
      }

      const isolatedBackupDir = path.join(isolatedDir, 'backups');
      const { backupFile, manifest } = createVerifiedBackup(sourceToTest, isolatedBackupDir);
      const restoredFile = path.join(isolatedDir, 'restored', 'accounts.json');
      const verifiedManifest = restoreVerifiedBackup(backupFile, restoredFile);

      const originalHash = sha256Buffer(fs.readFileSync(sourceToTest));
      const restoredHash = sha256Buffer(fs.readFileSync(restoredFile));
      if (originalHash !== restoredHash) {
        throw new Error('Hash do arquivo restaurado diverge do original.');
      }

      console.log(
        JSON.stringify(
          {
            ok: true,
            mode: 'isolated-restore-verification',
            accountCount: verifiedManifest.accountCount,
            sessionCount: verifiedManifest.sessionCount,
            sizeBytes: manifest.sizeBytes,
            sha256Match: true,
            sha256Prefix: originalHash.slice(0, 16),
          },
          null,
          2,
        ),
      );
    } finally {
      fs.rmSync(isolatedDir, { recursive: true, force: true });
    }
    return;
  }

  const restoreIdx = args.indexOf('--restore');
  if (restoreIdx !== -1) {
    const backupFile = args[restoreIdx + 1];
    if (!backupFile) {
      throw new Error('Uso: npx tsx scripts/backup-accounts.ts --restore <caminho-do-backup.json>');
    }
    const manifest = restoreVerifiedBackup(path.resolve(backupFile), accountsFile);
    console.log(
      JSON.stringify(
        {
          ok: true,
          mode: 'restore',
          targetFile: accountsFile,
          accountCount: manifest.accountCount,
          sha256: manifest.sha256,
        },
        null,
        2,
      ),
    );
    return;
  }

  const { backupFile, manifest } = createVerifiedBackup(accountsFile, backupDir);
  console.log(
    JSON.stringify(
      {
        ok: true,
        mode: 'backup',
        backupFile,
        accountCount: manifest.accountCount,
        sessionCount: manifest.sessionCount,
        sizeBytes: manifest.sizeBytes,
        sha256: manifest.sha256,
      },
      null,
      2,
    ),
  );
}

const isMainModule =
  Boolean(process.argv[1]) &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMainModule) {
  runCli();
}
