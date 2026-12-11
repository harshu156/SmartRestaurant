import { prisma } from '../config/database.js';
import { decryptJson, encryptJson } from '../utils/crypto.js';
import { recordAuditLog } from '../utils/audit.js';

export async function getResolvedIntegrationCredentials(provider) {
  const record = await prisma.integrationSetting.findUnique({
    where: { provider },
  });

  let dbSecrets = {};
  if (record?.isEnabled && record.encryptedSecrets) {
    try {
      dbSecrets = decryptJson(record.encryptedSecrets) || {};
    } catch {
      dbSecrets = {};
    }
  }
  const dbConfig = record?.configJson && typeof record.configJson === 'object' ? record.configJson : {};

  if (provider === 'RAZORPAY') {
    const keyId = (record?.isEnabled ? dbConfig.keyId : null) || process.env.RAZORPAY_KEY_ID || '';
    const keySecret = (record?.isEnabled ? dbSecrets.keySecret : null) || process.env.RAZORPAY_KEY_SECRET || '';
    const webhookSecret =
      (record?.isEnabled ? dbSecrets.webhookSecret : null) || process.env.RAZORPAY_WEBHOOK_SECRET || '';

    const configured = Boolean(keyId && keySecret);
    return {
      provider,
      configured,
      source: record?.isEnabled && dbConfig.keyId ? 'database' : configured ? 'env' : 'not_configured',
      keyId,
      keySecret,
      webhookSecret,
    };
  }

  if (provider === 'WHATSAPP') {
    const phoneNumberId =
      (record?.isEnabled ? dbConfig.phoneNumberId : null) || process.env.WHATSAPP_PHONE_NUMBER_ID || '';
    const apiVersion =
      (record?.isEnabled ? dbConfig.apiVersion : null) || process.env.WHATSAPP_API_VERSION || 'v21.0';
    const ownerPhone =
      (record?.isEnabled ? dbConfig.ownerPhone : null) || process.env.WHATSAPP_OWNER_PHONE || '';
    const accessToken =
      (record?.isEnabled ? dbSecrets.accessToken : null) || process.env.WHATSAPP_ACCESS_TOKEN || '';

    const configured = Boolean(phoneNumberId && accessToken);
    return {
      provider,
      configured,
      source: record?.isEnabled && dbConfig.phoneNumberId ? 'database' : configured ? 'env' : 'not_configured',
      phoneNumberId,
      apiVersion,
      ownerPhone,
      accessToken,
    };
  }

  if (provider === 'CLOUDINARY') {
    const cloudName =
      (record?.isEnabled ? dbConfig.cloudName : null) || process.env.CLOUDINARY_CLOUD_NAME || '';
    const apiKey =
      (record?.isEnabled ? dbConfig.apiKey : null) || process.env.CLOUDINARY_API_KEY || '';
    const apiSecret =
      (record?.isEnabled ? dbSecrets.apiSecret : null) || process.env.CLOUDINARY_API_SECRET || '';

    const configured = Boolean(cloudName && apiKey && apiSecret);
    return {
      provider,
      configured,
      source: record?.isEnabled && dbConfig.cloudName ? 'database' : configured ? 'env' : 'not_configured',
      cloudName,
      apiKey,
      apiSecret,
    };
  }

  throw new Error(`Unsupported integration provider: ${provider}`);
}

export async function getAllIntegrationStatuses() {
  const [razorpay, whatsapp, cloudinary] = await Promise.all([
    getResolvedIntegrationCredentials('RAZORPAY'),
    getResolvedIntegrationCredentials('WHATSAPP'),
    getResolvedIntegrationCredentials('CLOUDINARY'),
  ]);

  return {
    RAZORPAY: {
      provider: 'RAZORPAY',
      configured: razorpay.configured,
      statusLabel: razorpay.configured ? 'Configured' : 'Not Configured',
      source: razorpay.source,
      config: {
        keyId: razorpay.keyId || '',
        hasKeySecret: Boolean(razorpay.keySecret),
        hasWebhookSecret: Boolean(razorpay.webhookSecret),
      },
    },
    WHATSAPP: {
      provider: 'WHATSAPP',
      configured: whatsapp.configured,
      statusLabel: whatsapp.configured ? 'Configured' : 'Not Configured',
      source: whatsapp.source,
      config: {
        phoneNumberId: whatsapp.phoneNumberId || '',
        apiVersion: whatsapp.apiVersion || 'v21.0',
        ownerPhone: whatsapp.ownerPhone || '',
        hasAccessToken: Boolean(whatsapp.accessToken),
      },
    },
    CLOUDINARY: {
      provider: 'CLOUDINARY',
      configured: cloudinary.configured,
      statusLabel: cloudinary.configured ? 'Configured' : 'Not Configured',
      source: cloudinary.source,
      config: {
        cloudName: cloudinary.cloudName || '',
        apiKey: cloudinary.apiKey || '',
        hasApiSecret: Boolean(cloudinary.apiSecret),
      },
    },
  };
}

export async function saveIntegrationCredentials(provider, payload, actor, req) {
  let configJson = {};
  let secrets = {};

  if (provider === 'RAZORPAY') {
    configJson = { keyId: payload.keyId.trim() };
    secrets = {
      keySecret: payload.keySecret.trim(),
      webhookSecret: (payload.webhookSecret || '').trim(),
    };
  } else if (provider === 'WHATSAPP') {
    configJson = {
      phoneNumberId: payload.phoneNumberId.trim(),
      apiVersion: (payload.apiVersion || 'v21.0').trim(),
      ownerPhone: (payload.ownerPhone || '').trim(),
    };
    secrets = {
      accessToken: payload.accessToken.trim(),
    };
  } else if (provider === 'CLOUDINARY') {
    configJson = {
      cloudName: payload.cloudName.trim(),
      apiKey: payload.apiKey.trim(),
    };
    secrets = {
      apiSecret: payload.apiSecret.trim(),
    };
  }

  const encryptedSecrets = encryptJson(secrets);

  await prisma.integrationSetting.upsert({
    where: { provider },
    update: {
      isEnabled: true,
      configJson,
      encryptedSecrets,
      updatedById: actor.id,
    },
    create: {
      provider,
      isEnabled: true,
      configJson,
      encryptedSecrets,
      updatedById: actor.id,
    },
  });

  await recordAuditLog(prisma, {
    actor,
    action: 'INTEGRATION_CONFIGURED',
    entityType: 'IntegrationSetting',
    entityId: provider,
    req,
    details: { provider },
  });

  return getAllIntegrationStatuses();
}

export async function clearIntegrationCredentials(provider, actor, req) {
  await prisma.integrationSetting.upsert({
    where: { provider },
    update: {
      isEnabled: false,
      configJson: {},
      encryptedSecrets: null,
      updatedById: actor.id,
    },
    create: {
      provider,
      isEnabled: false,
      configJson: {},
      encryptedSecrets: null,
      updatedById: actor.id,
    },
  });

  await recordAuditLog(prisma, {
    actor,
    action: 'INTEGRATION_CLEARED',
    entityType: 'IntegrationSetting',
    entityId: provider,
    req,
    details: { provider },
  });

  return getAllIntegrationStatuses();
}
