import crypto from 'node:crypto';
import os from 'node:os';
import QRCode from 'qrcode';
import { prisma } from '../config/database.js';
import { getEnvConfig } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { safeEqualHex, signHmacHex } from '../utils/crypto.js';

function getLanIpv4Address() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const [iface, addrs] of Object.entries(nets)) {
    for (const addr of addrs || []) {
      if (addr.family === 'IPv4' && !addr.internal) {
        candidates.push({ iface, address: addr.address });
      }
    }
  }
  const wifi = candidates.find((c) => /wi-?fi|wlan|ethernet/i.test(c.iface));
  return (wifi || candidates[0])?.address || null;
}

function getQrSigningSecret() {
  const { qrSigningSecret, jwtSecret } = getEnvConfig();
  const secret = qrSigningSecret || jwtSecret;
  if (!secret || secret.length < 16) {
    throw new AppError('QR_SIGNING_SECRET is not configured on the server.', 500, 'CONFIG_ERROR');
  }
  return secret;
}

export function buildTableQrUrl(token, signature) {
  const { publicAppUrl, nodeEnv } = getEnvConfig();
  let base = publicAppUrl.replace(/\/+$/, '');

  if (nodeEnv !== 'production') {
    try {
      const parsed = new URL(base);
      if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
        const lanIp = getLanIpv4Address();
        if (lanIp) {
          parsed.hostname = lanIp;
          base = parsed.toString().replace(/\/+$/, '');
        }
      }
    } catch {
      // Keep base as configured
    }
  }

  return `${base}/order?t=${encodeURIComponent(token)}&s=${encodeURIComponent(signature)}`;
}

export async function issueQrTokenForTable(db, tableId, createdById = null) {
  const secret = getQrSigningSecret();
  const token = crypto.randomBytes(24).toString('base64url');
  const signature = signHmacHex(`${tableId}:${token}`, secret);

  await db.qrToken.updateMany({
    where: { tableId, isActive: true },
    data: { isActive: false, revokedAt: new Date() },
  });

  return db.qrToken.create({
    data: {
      tableId,
      token,
      signature,
      isActive: true,
      createdById,
    },
  });
}

export async function generateQrRenderArtifacts(qrToken) {
  const url = buildTableQrUrl(qrToken.token, qrToken.signature);
  const [pngDataUrl, svgMarkup] = await Promise.all([
    QRCode.toDataURL(url, {
      errorCorrectionLevel: 'H',
      width: 512,
      margin: 2,
      color: { dark: '#1B1815', light: '#FFFFFF' },
    }),
    QRCode.toString(url, {
      type: 'svg',
      errorCorrectionLevel: 'H',
      margin: 2,
      color: { dark: '#1B1815', light: '#FFFFFF' },
    }),
  ]);

  return {
    qrUrl: url,
    pngDataUrl,
    svgMarkup,
    tokenId: qrToken.id,
    createdAt: qrToken.createdAt,
  };
}

export async function verifyTableQrCredentials(token, signature) {
  if (!token || !signature) {
    throw new AppError('Missing table QR token or signature.', 400, 'QR_MISSING');
  }

  const qrRecord = await prisma.qrToken.findUnique({
    where: { token: String(token) },
    include: {
      table: true,
    },
  });

  if (!qrRecord || !qrRecord.isActive) {
    throw new AppError(
      'This table QR code is invalid or has been revoked. Please ask staff for the current QR code.',
      403,
      'QR_REVOKED'
    );
  }

  const secret = getQrSigningSecret();
  const expectedSig = signHmacHex(`${qrRecord.tableId}:${qrRecord.token}`, secret);
  if (!safeEqualHex(expectedSig, String(signature)) || !safeEqualHex(qrRecord.signature, String(signature))) {
    throw new AppError('Table QR code signature verification failed.', 403, 'QR_TAMPERED');
  }

  if (!qrRecord.table || !qrRecord.table.isActive || qrRecord.table.status === 'INACTIVE') {
    throw new AppError('This table is currently inactive.', 403, 'TABLE_INACTIVE');
  }

  return {
    table: qrRecord.table,
    qrToken: qrRecord,
  };
}
