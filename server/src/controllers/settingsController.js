import { z } from 'zod';
import { prisma } from '../config/database.js';
import { AppError } from '../utils/AppError.js';
import { recordAuditLog } from '../utils/audit.js';
import {
  clearIntegrationCredentials,
  getAllIntegrationStatuses,
  saveIntegrationCredentials,
} from '../services/integrationService.js';
import { storeUploadedImage } from '../services/uploadService.js';

export const updateRestaurantSettingsSchema = z.object({
  name: z.string().trim().min(2, 'Restaurant name is required.').max(150),
  addressLine1: z.string().trim().min(3, 'Street address is required.').max(200),
  addressLine2: z.string().trim().max(200).optional().or(z.literal('')).nullable(),
  city: z.string().trim().min(2, 'City is required.').max(100),
  state: z.string().trim().min(2, 'State is required.').max(100),
  postalCode: z.string().trim().min(3, 'Postal code is required.').max(20),
  country: z.string().trim().min(2).max(80).default('India'),
  phone: z.string().trim().min(7, 'Contact phone number is required.').max(25),
  email: z.string().trim().email('Valid restaurant email is required.').max(150),
  currency: z.string().trim().min(3).max(10).default('INR'),
  currencySymbol: z.string().trim().min(1).max(5).default('₹'),
  gstin: z
    .string()
    .trim()
    .max(20)
    .optional()
    .or(z.literal(''))
    .nullable(),
  taxEnabled: z.boolean().default(true),
  taxLabel: z.string().trim().min(1).max(30).default('GST'),
  taxRatePercent: z.coerce.number().min(0).max(50),
  taxInclusive: z.boolean().default(false),
  openingTime: z.string().trim().min(3, 'Opening time is required.').max(20),
  closingTime: z.string().trim().min(3, 'Closing time is required.').max(20),
  openingHoursJson: z.record(z.any()).optional().nullable(),
  wifiSsid: z.string().trim().max(100).optional().or(z.literal('')).nullable(),
  wifiPassword: z.string().trim().max(100).optional().or(z.literal('')).nullable(),
  googleReviewUrl: z
    .string()
    .trim()
    .url('Google review URL must be a valid URL (https://...).')
    .optional()
    .or(z.literal(''))
    .nullable(),
  defaultPrepTimeMinutes: z.coerce.number().int().min(1).max(180).default(15),
  perItemPrepMinutes: z.coerce.number().int().min(0).max(60).default(3),
});

const integrationSchemas = {
  RAZORPAY: z.object({
    keyId: z.string().trim().min(5, 'Razorpay Key ID is required.'),
    keySecret: z.string().trim().min(5, 'Razorpay Key Secret is required.'),
    webhookSecret: z.string().trim().optional().or(z.literal('')),
  }),
  WHATSAPP: z.object({
    phoneNumberId: z.string().trim().min(3, 'WhatsApp Phone Number ID is required.'),
    accessToken: z.string().trim().min(10, 'WhatsApp Access Token is required.'),
    apiVersion: z.string().trim().default('v21.0'),
    ownerPhone: z.string().trim().optional().or(z.literal('')),
  }),
  CLOUDINARY: z.object({
    cloudName: z.string().trim().min(2, 'Cloudinary Cloud Name is required.'),
    apiKey: z.string().trim().min(3, 'Cloudinary API Key is required.'),
    apiSecret: z.string().trim().min(5, 'Cloudinary API Secret is required.'),
  }),
};

function formatSettings(settings) {
  if (!settings) {
    return {
      isConfigured: false,
      name: '',
      logoUrl: '',
      addressLine1: '',
      addressLine2: '',
      city: '',
      state: '',
      postalCode: '',
      country: 'India',
      phone: '',
      email: '',
      currency: 'INR',
      currencySymbol: '₹',
      gstin: '',
      taxEnabled: true,
      taxLabel: 'GST',
      taxRatePercent: 5,
      taxInclusive: false,
      openingTime: '',
      closingTime: '',
      openingHoursJson: null,
      wifiSsid: '',
      wifiPassword: '',
      googleReviewUrl: '',
      defaultPrepTimeMinutes: 15,
      perItemPrepMinutes: 3,
    };
  }

  return {
    ...settings,
    taxRatePercent: Number(settings.taxRatePercent),
  };
}

export async function handleGetPublicSettings(_req, res, next) {
  try {
    const [settings, integrations] = await Promise.all([
      prisma.restaurantSettings.findFirst(),
      getAllIntegrationStatuses(),
    ]);

    res.json({
      ok: true,
      data: {
        restaurant: formatSettings(settings),
        integrations: {
          razorpayConfigured: integrations.RAZORPAY.configured,
          whatsappConfigured: integrations.WHATSAPP.configured,
          cloudinaryConfigured: integrations.CLOUDINARY.configured,
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function handleGetAdminSettings(_req, res, next) {
  try {
    const [settings, integrations] = await Promise.all([
      prisma.restaurantSettings.findFirst(),
      getAllIntegrationStatuses(),
    ]);

    res.json({
      ok: true,
      data: {
        restaurant: formatSettings(settings),
        integrations,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function handleUpdateRestaurantSettings(req, res, next) {
  try {
    const existing = await prisma.restaurantSettings.findFirst();
    const payload = {
      isConfigured: true,
      name: req.body.name,
      addressLine1: req.body.addressLine1,
      addressLine2: req.body.addressLine2 || null,
      city: req.body.city,
      state: req.body.state,
      postalCode: req.body.postalCode,
      country: req.body.country || 'India',
      phone: req.body.phone,
      email: req.body.email,
      currency: req.body.currency || 'INR',
      currencySymbol: req.body.currencySymbol || '₹',
      gstin: req.body.gstin || null,
      taxEnabled: req.body.taxEnabled,
      taxLabel: req.body.taxLabel || 'GST',
      taxRatePercent: req.body.taxRatePercent,
      taxInclusive: req.body.taxInclusive,
      openingTime: req.body.openingTime,
      closingTime: req.body.closingTime,
      openingHoursJson: req.body.openingHoursJson || undefined,
      wifiSsid: req.body.wifiSsid || null,
      wifiPassword: req.body.wifiPassword || null,
      googleReviewUrl: req.body.googleReviewUrl || null,
      defaultPrepTimeMinutes: req.body.defaultPrepTimeMinutes,
      perItemPrepMinutes: req.body.perItemPrepMinutes,
    };

    const saved = existing
      ? await prisma.restaurantSettings.update({
          where: { id: existing.id },
          data: payload,
        })
      : await prisma.restaurantSettings.create({ data: payload });

    await recordAuditLog(prisma, {
      actor: req.user,
      action: existing ? 'RESTAURANT_SETTINGS_UPDATED' : 'RESTAURANT_SETTINGS_INITIALIZED',
      entityType: 'RestaurantSettings',
      entityId: saved.id,
      req,
      details: { name: saved.name, currency: saved.currency },
    });

    res.json({
      ok: true,
      message: 'Restaurant configuration saved.',
      data: formatSettings(saved),
    });
  } catch (err) {
    next(err);
  }
}

export async function handleUploadLogo(req, res, next) {
  try {
    const uploaded = await storeUploadedImage(req.file, 'logos');
    const existing = await prisma.restaurantSettings.findFirst();

    const saved = existing
      ? await prisma.restaurantSettings.update({
          where: { id: existing.id },
          data: {
            logoUrl: uploaded.url,
            logoPublicId: uploaded.publicId,
          },
        })
      : await prisma.restaurantSettings.create({
          data: {
            isConfigured: false,
            logoUrl: uploaded.url,
            logoPublicId: uploaded.publicId,
          },
        });

    await recordAuditLog(prisma, {
      actor: req.user,
      action: 'RESTAURANT_LOGO_UPDATED',
      entityType: 'RestaurantSettings',
      entityId: saved.id,
      req,
      details: { storage: uploaded.storage },
    });

    res.json({
      ok: true,
      data: {
        logoUrl: saved.logoUrl,
        storage: uploaded.storage,
        cloudinaryConfigured: uploaded.cloudinaryConfigured,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function handleSaveIntegration(req, res, next) {
  try {
    const provider = req.params.provider?.toUpperCase();
    const schema = integrationSchemas[provider];
    if (!schema) {
      return next(new AppError('Unsupported integration provider.', 400, 'INVALID_PROVIDER'));
    }

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return next(
        new AppError(
          'Invalid integration credentials.',
          400,
          'VALIDATION_ERROR',
          parsed.error.errors.map((e) => ({ path: e.path.join('.'), message: e.message }))
        )
      );
    }

    const statuses = await saveIntegrationCredentials(provider, parsed.data, req.user, req);
    res.json({
      ok: true,
      message: `${provider} integration saved securely.`,
      data: statuses,
    });
  } catch (err) {
    next(err);
  }
}

export async function handleClearIntegration(req, res, next) {
  try {
    const provider = req.params.provider?.toUpperCase();
    if (!integrationSchemas[provider]) {
      return next(new AppError('Unsupported integration provider.', 400, 'INVALID_PROVIDER'));
    }

    const statuses = await clearIntegrationCredentials(provider, req.user, req);
    res.json({
      ok: true,
      message: `${provider} integration cleared and marked Not Configured.`,
      data: statuses,
    });
  } catch (err) {
    next(err);
  }
}
