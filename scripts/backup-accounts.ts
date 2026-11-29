import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

interface BackupManifest {
  version: 1;
  createdAt: string;
  sourceFile: string;
  sizeBytes: number;
  sha256: string;
  accountCount: number;
  sessionCount: number;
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

  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(backupDir, `accounts-backup-${stamp}.json`);
  const manifestFile = `${backupFile}.manifest.json`;

  fs.writeFileSync(backupFile, rawBuffer);
  const manifest: BackupManifest = {
    version: 1,
    createdAt: new Date().toISOString(),
    sourceFile,
    sizeBytes: rawBuffer.byteLength,
    sha256: sha256Buffer(rawBuffer),
    accountCount: usersList.length,
    sessionCount,
  };
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));

  return { backupFile, manifestFile, manifest };
}

export function restoreVerifiedBackup(backupFile: string, targetFile: string): BackupManifest {
  const manifestFile = `${backupFile}.manifest.json`;
  if (!fs.existsSync(backupFile) || !fs.existsSync(manifestFile)) {
    throw new Error('Backup ou manifesto SHA-256 ausente.');
  }

  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as BackupManifest;
  const backupBuffer = fs.readFileSync(backupFile);
  const actualHash = sha256Buffer(backupBuffer);

  if (actualHash !== manifest.sha256) {
    throw new Error(
      `Falha de integridade SHA-256! Esperado=${manifest.sha256}, Obtido=${actualHash}`,
    );
  }

  // Validate JSON before writing atomically
  const parsed = JSON.parse(backupBuffer.toString('utf8')) as {
    users?: unknown[];
    accounts?: unknown[];
  };
  if (!Array.isArray(parsed.users) && !Array.isArray(parsed.accounts)) {
    throw new Error('Arquivo de backup corrompido: campo users ausente.');
  }

  fs.mkdirSync(path.dirname(targetFile), { recursive: true });
  const tmpTarget = `${targetFile}.restore.tmp`;
  fs.writeFileSync(tmpTarget, backupBuffer);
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

runCli();
