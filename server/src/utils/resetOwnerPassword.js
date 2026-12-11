import readline from 'node:readline';
import bcrypt from 'bcryptjs';
import { prisma, disconnectDatabase } from '../config/database.js';
import { recordAuditLog } from './audit.js';

function promptVisible(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function promptMasked(question) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    const stdout = process.stdout;
    stdout.write(question);

    if (!stdin.isTTY) {
      let buf = '';
      stdin.setEncoding('utf8');
      stdin.once('data', (chunk) => {
        resolve(String(chunk).replace(/\r?\n$/, ''));
      });
      return;
    }

    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    let value = '';
    const onData = (ch) => {
      if (ch === '\n' || ch === '\r' || ch === '\u0004') {
        stdin.setRawMode(Boolean(wasRaw));
        stdin.pause();
        stdin.removeListener('data', onData);
        stdout.write('\n');
        resolve(value);
      } else if (ch === '\u0003') {
        stdin.setRawMode(Boolean(wasRaw));
        stdout.write('\nCancelled.\n');
        process.exit(1);
      } else if (ch === '\u0008' || ch === '\u007f') {
        if (value.length > 0) {
          value = value.slice(0, -1);
          stdout.write('\b \b');
        }
      } else {
        value += ch;
        stdout.write('*');
      }
    };
    stdin.on('data', onData);
  });
}

function validatePasswordStrength(password) {
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (!/[A-Z]/.test(password)) return 'Password must contain at least one uppercase letter.';
  if (!/[a-z]/.test(password)) return 'Password must contain at least one lowercase letter.';
  if (!/[0-9]/.test(password)) return 'Password must contain at least one number.';
  return null;
}

async function main() {
  try {
    const owners = await prisma.user.findMany({
      where: { role: { name: 'OWNER' } },
      select: { id: true, email: true, name: true, isActive: true },
    });

    if (owners.length === 0) {
      console.error('No OWNER account exists in PostgreSQL. Complete /setup first.');
      process.exitCode = 1;
      return;
    }

    console.log('Existing OWNER account(s):');
    owners.forEach((o) => console.log(` - ${o.email} (${o.name})`));

    const defaultEmail = owners[0].email;
    const enteredEmail = await promptVisible(`Owner email [${defaultEmail}]: `);
    const targetEmail = (enteredEmail || defaultEmail).toLowerCase();

    const owner = await prisma.user.findUnique({
      where: { email: targetEmail },
      include: { role: true },
    });

    if (!owner || owner.role?.name !== 'OWNER') {
      console.error(`No OWNER account found for "${targetEmail}".`);
      process.exitCode = 1;
      return;
    }

    const newPassword = await promptMasked('New password (min 8 chars, upper, lower, number): ');
    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) {
      console.error(strengthErr);
      process.exitCode = 1;
      return;
    }

    const confirmPassword = await promptMasked('Confirm new password: ');
    if (newPassword !== confirmPassword) {
      console.error('Passwords do not match.');
      process.exitCode = 1;
      return;
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);

    await prisma.user.update({
      where: { id: owner.id },
      data: {
        passwordHash,
        isActive: true,
        tokenVersion: { increment: 1 },
      },
    });

    await recordAuditLog(prisma, {
      actor: { id: owner.id, email: owner.email, roleName: 'OWNER' },
      action: 'OWNER_CLI_PASSWORD_RESET',
      entityType: 'User',
      entityId: owner.id,
      details: { method: 'local_cli' },
    });

    console.log(`Password updated securely for ${owner.email}. You can now sign in at /staff/login.`);
  } finally {
    await disconnectDatabase();
  }
}

main();
