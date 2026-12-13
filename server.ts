import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response } from 'express';
import {
  appendMpesaLog,
  createMpesaTransaction,
  getMpesaTransaction,
  listRecentMpesaLogs,
  listRecentMpesaTransactions,
  maskPhoneNumber,
  updateMpesaTransactionResult,
} from './db/mpesaDb.ts';
import type { MpesaEnvironment } from './db/mpesaDb.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const LANDLORD_REGISTRATION_FEE_KES = 500;
const MIN_MPESA_AMOUNT_KES = 1;
const MAX_MPESA_AMOUNT_KES = 150000;

interface DarajaConfig {
  consumerKey: string;
  consumerSecret: string;
  shortcode: string;
  passkey: string;
  callbackUrl: string;
  environment: MpesaEnvironment;
  baseUrl: string;
  configured: boolean;
}

interface CachedAccessToken {
  cacheKey: string;
  token: string;
  expiresAtMs: number;
}

let cachedAccessToken: CachedAccessToken | null = null;

function normalizeKenyanMpesaPhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[\s()-]/g, '');
  if (/^\+254(7|1)\d{8}$/.test(cleaned)) {
    return cleaned.slice(1);
  }
  if (/^254(7|1)\d{8}$/.test(cleaned)) {
    return cleaned;
  }
  if (/^0(7|1)\d{8}$/.test(cleaned)) {
    return `254${cleaned.slice(1)}`;
  }
  return null;
}

function parsePaymentAmount(raw: unknown): { amount: number | null; error?: string } {
  if (raw === undefined || raw === null || raw === '') {
    return { amount: LANDLORD_REGISTRATION_FEE_KES };
  }
  const parsed = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
    return { amount: null, error: 'Payment amount must be a whole number in KES.' };
  }
  if (parsed < MIN_MPESA_AMOUNT_KES || parsed > MAX_MPESA_AMOUNT_KES) {
    return {
      amount: null,
      error: `Payment amount must be between KES ${MIN_MPESA_AMOUNT_KES} and KES ${MAX_MPESA_AMOUNT_KES.toLocaleString()}.`,
    };
  }
  return { amount: parsed };
}

function sanitizeAccountReference(raw: unknown): string {
  if (typeof raw !== 'string') return 'TTU-TAITASTAY';
  const cleaned = raw.replace(/[^a-zA-Z0-9 -]/g, '').trim().slice(0, 12);
  return cleaned || 'TTU-TAITASTAY';
}

function sanitizeTransactionDesc(raw: unknown): string {
  if (typeof raw !== 'string') return 'TTU Housing Fee';
  const cleaned = raw.replace(/[^a-zA-Z0-9 .-]/g, '').trim().slice(0, 20);
  return cleaned || 'TTU Housing Fee';
}

function resolveCallbackUrl(configuredUrl: string, req: Request): string {
  if (configuredUrl) {
    let parsed: URL;
    try {
      parsed = new URL(configuredUrl);
    } catch {
      throw new Error('MPESA_CALLBACK_URL is not a valid URL.');
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('MPESA_CALLBACK_URL must use http or https.');
    }
    return parsed.toString();
  }

  const appBaseUrl =
    process.env.APP_URL?.trim().replace(/\/$/, '') ||
    `${req.protocol}://${req.get('host')}`;
  return `${appBaseUrl}/api/mpesa/callback`;
}

function getDarajaConfig(): DarajaConfig {
  const consumerKey = process.env.MPESA_CONSUMER_KEY?.trim() || '';
  const consumerSecret = process.env.MPESA_CONSUMER_SECRET?.trim() || '';
  const shortcode = process.env.MPESA_SHORTCODE?.trim() || '';
  const passkey = process.env.MPESA_PASSKEY?.trim() || '';
  const callbackUrl = process.env.MPESA_CALLBACK_URL?.trim() || '';
  const rawEnvironment = (
    process.env.MPESA_ENVIRONMENT?.trim() ||
    process.env.MPESA_ENV?.trim() ||
    'sandbox'
  ).toLowerCase();
  const environment: MpesaEnvironment =
    rawEnvironment === 'production' ? 'production' : 'sandbox';
  const baseUrl =
    environment === 'production'
      ? 'https://api.safaricom.co.ke'
      : 'https://sandbox.safaricom.co.ke';

  const configured = Boolean(consumerKey && consumerSecret && shortcode && passkey);
  return {
    consumerKey,
    consumerSecret,
    shortcode,
    passkey,
    callbackUrl,
    environment,
    baseUrl,
    configured,
  };
}

function formatDarajaTimestamp(date: Date): string {
  // Safaricom Daraja expects East Africa Time (EAT / UTC+3) in YYYYMMDDHHmmss format
  const eatDate = new Date(date.getTime() + 3 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    String(eatDate.getUTCFullYear()) +
    pad(eatDate.getUTCMonth() + 1) +
    pad(eatDate.getUTCDate()) +
    pad(eatDate.getUTCHours()) +
    pad(eatDate.getUTCMinutes()) +
    pad(eatDate.getUTCSeconds())
  );
}

function generateStkPassword(shortcode: string, passkey: string, timestamp: string): string {
  return Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');
}

async function fetchDarajaAccessToken(config: DarajaConfig): Promise<string> {
  const cacheKey = `${config.environment}:${config.baseUrl}`;
  const now = Date.now();
  if (
    cachedAccessToken &&
    cachedAccessToken.cacheKey === cacheKey &&
    now < cachedAccessToken.expiresAtMs
  ) {
    return cachedAccessToken.token;
  }

  const basicAuth = Buffer.from(
    `${config.consumerKey}:${config.consumerSecret}`
  ).toString('base64');

  const response = await fetch(
    `${config.baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
    {
      method: 'GET',
      headers: {
        Authorization: `Basic ${basicAuth}`,
      },
    }
  );

  if (!response.ok) {
    throw new Error(`Daraja OAuth failed with HTTP ${response.status}`);
  }

  const data = (await response.json()) as {
    access_token?: string;
    expires_in?: string;
  };

  if (!data.access_token) {
    throw new Error('Daraja OAuth response missing access_token');
  }

  const expiresInSec = Number(data.expires_in) || 3599;
  const safetyBufferSec = Math.min(60, Math.floor(expiresInSec / 4));
  cachedAccessToken = {
    cacheKey,
    token: data.access_token,
    expiresAtMs: now + Math.max(30, expiresInSec - safetyBufferSec) * 1000,
  };

  return data.access_token;
}

function generatePreviewReceipt(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let suffix = '';
  for (let i = 0; i < 8; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `TK${suffix}`;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '100kb' }));

  app.post('/api/mpesa/stkpush', async (req: Request, res: Response) => {
    const normalizedPhone = normalizeKenyanMpesaPhone(req.body?.phone);
    if (!normalizedPhone) {
      res.status(400).json({
        error: 'Enter a valid Kenyan phone number (e.g. 0712345678 or +254712345678).',
      });
      return;
    }

    const { amount, error: amountError } = parsePaymentAmount(req.body?.amount);
    if (amount === null || amountError) {
      res.status(400).json({ error: amountError || 'Invalid payment amount.' });
      return;
    }

    const accountReference = sanitizeAccountReference(req.body?.accountReference);
    const transactionDesc = sanitizeTransactionDesc(req.body?.transactionDesc);
    const daraja = getDarajaConfig();

    if (!daraja.configured) {
      const checkoutRequestId = `ws_CO_PREVIEW_${crypto.randomBytes(6).toString('hex')}`;
      const merchantRequestId = `mr_PREVIEW_${crypto.randomBytes(5).toString('hex')}`;
      const message = `M-Pesa STK prompt sent to +${normalizedPhone} for KES ${amount}.`;

      const record = createMpesaTransaction({
        checkoutRequestId,
        merchantRequestId,
        phone: normalizedPhone,
        amount,
        accountReference,
        transactionDesc,
        status: 'pending',
        message,
        mode: 'preview',
        environment: daraja.environment,
      });

      appendMpesaLog({
        checkoutRequestId: record.checkoutRequestId,
        eventType: 'STK_PREVIEW_INITIATED',
        level: 'info',
        message: `Sandbox preview STK prompt created for ${maskPhoneNumber(normalizedPhone)} (KES ${amount}).`,
        metadata: {
          amount,
          phoneMasked: maskPhoneNumber(normalizedPhone),
          environment: daraja.environment,
          mode: 'preview',
        },
      });

      res.json({
        checkoutRequestId: record.checkoutRequestId,
        merchantRequestId: record.merchantRequestId,
        status: record.status,
        amount: record.amount,
        phone: record.phone,
        customerMessage: record.message,
        mode: record.mode,
        environment: record.environment,
      });
      return;
    }

    let callbackUrl: string;
    try {
      callbackUrl = resolveCallbackUrl(daraja.callbackUrl, req);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Invalid callback URL configuration.';
      appendMpesaLog({
        eventType: 'STK_CONFIG_ERROR',
        level: 'error',
        message: errMsg,
      });
      res.status(500).json({ error: 'M-Pesa callback configuration error.' });
      return;
    }

    try {
      const accessToken = await fetchDarajaAccessToken(daraja);
      const timestamp = formatDarajaTimestamp(new Date());
      const password = generateStkPassword(daraja.shortcode, daraja.passkey, timestamp);

      const stkResponse = await fetch(`${daraja.baseUrl}/mpesa/stkpush/v1/processrequest`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          BusinessShortCode: daraja.shortcode,
          Password: password,
          Timestamp: timestamp,
          TransactionType: 'CustomerPayBillOnline',
          Amount: amount,
          PartyA: normalizedPhone,
          PartyB: daraja.shortcode,
          PhoneNumber: normalizedPhone,
          CallBackURL: callbackUrl,
          AccountReference: accountReference,
          TransactionDesc: transactionDesc,
        }),
      });

      const payload = (await stkResponse.json()) as {
        ResponseCode?: string;
        ResponseDescription?: string;
        CheckoutRequestID?: string;
        MerchantRequestID?: string;
        CustomerMessage?: string;
        errorMessage?: string;
        errorCode?: string;
      };

      if (!stkResponse.ok || payload.ResponseCode !== '0' || !payload.CheckoutRequestID) {
        const failureReason =
          payload.errorMessage ||
          payload.ResponseDescription ||
          'Unable to dispatch M-Pesa STK push prompt. Please try again.';

        appendMpesaLog({
          checkoutRequestId: payload.CheckoutRequestID ?? null,
          eventType: 'STK_DISPATCH_FAILED',
          level: 'warn',
          message: `Daraja STK push rejected (HTTP ${stkResponse.status}): ${failureReason}`,
          metadata: {
            environment: daraja.environment,
            amount,
            phoneMasked: maskPhoneNumber(normalizedPhone),
            responseCode: payload.ResponseCode ?? payload.errorCode ?? null,
          },
        });

        res.status(502).json({ error: failureReason });
        return;
      }

      const customerMessage =
        payload.CustomerMessage ||
        `M-Pesa STK prompt sent to +${normalizedPhone}. Enter your M-Pesa PIN to complete KES ${amount}.`;

      const record = createMpesaTransaction({
        checkoutRequestId: payload.CheckoutRequestID,
        merchantRequestId: payload.MerchantRequestID || '',
        phone: normalizedPhone,
        amount,
        accountReference,
        transactionDesc,
        status: 'pending',
        message: customerMessage,
        mode: 'daraja',
        environment: daraja.environment,
      });

      appendMpesaLog({
        checkoutRequestId: record.checkoutRequestId,
        eventType: 'STK_DISPATCHED',
        level: 'info',
        message: `Daraja STK push sent to ${maskPhoneNumber(normalizedPhone)} for KES ${amount}.`,
        metadata: {
          merchantRequestId: record.merchantRequestId,
          environment: daraja.environment,
          amount,
          phoneMasked: maskPhoneNumber(normalizedPhone),
          callbackPath: new URL(callbackUrl).pathname,
        },
      });

      res.json({
        checkoutRequestId: record.checkoutRequestId,
        merchantRequestId: record.merchantRequestId,
        status: record.status,
        amount: record.amount,
        phone: record.phone,
        customerMessage: record.message,
        mode: record.mode,
        environment: record.environment,
      });
    } catch (err) {
      const errorDetail = err instanceof Error ? err.message : 'Unknown gateway error';
      appendMpesaLog({
        eventType: 'STK_GATEWAY_ERROR',
        level: 'error',
        message: `M-Pesa gateway error: ${errorDetail}`,
        metadata: {
          environment: daraja.environment,
          amount,
          phoneMasked: maskPhoneNumber(normalizedPhone),
        },
      });
      res.status(502).json({
        error: 'M-Pesa gateway is temporarily unreachable. Please retry shortly.',
      });
    }
  });

  app.get('/api/mpesa/status/:checkoutRequestId', async (req: Request, res: Response) => {
    const checkoutRequestId = String(req.params.checkoutRequestId || '').trim();
    if (!checkoutRequestId || checkoutRequestId.length > 120) {
      res.status(400).json({ error: 'Invalid CheckoutRequestID.' });
      return;
    }

    let record = getMpesaTransaction(checkoutRequestId);
    if (!record) {
      res.status(404).json({ error: 'M-Pesa prompt session not found.' });
      return;
    }

    const daraja = getDarajaConfig();
    if (record.mode === 'daraja' && record.status === 'pending' && daraja.configured) {
      try {
        const accessToken = await fetchDarajaAccessToken(daraja);
        const timestamp = formatDarajaTimestamp(new Date());
        const password = generateStkPassword(daraja.shortcode, daraja.passkey, timestamp);

        const queryRes = await fetch(`${daraja.baseUrl}/mpesa/stkpushquery/v1/query`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            BusinessShortCode: daraja.shortcode,
            Password: password,
            Timestamp: timestamp,
            CheckoutRequestID: checkoutRequestId,
          }),
        });

        if (queryRes.ok) {
          const queryData = (await queryRes.json()) as {
            ResultCode?: string | number;
            ResultDesc?: string;
          };
          const numericResultCode =
            queryData.ResultCode !== undefined ? Number(queryData.ResultCode) : null;

          if (queryData.ResultCode === '0' || queryData.ResultCode === 0) {
            const receipt =
              record.receiptNumber || `MPESA-${checkoutRequestId.slice(-6).toUpperCase()}`;
            record =
              updateMpesaTransactionResult({
                checkoutRequestId,
                status: 'paid',
                receiptNumber: receipt,
                resultCode: 0,
                resultDesc: queryData.ResultDesc || 'M-Pesa payment confirmed.',
                message: queryData.ResultDesc || 'M-Pesa payment confirmed.',
              }) ?? record;

            appendMpesaLog({
              checkoutRequestId,
              eventType: 'STATUS_QUERY_CONFIRMED',
              level: 'info',
              message: `STK Push query confirmed KES ${record.amount} (${receipt}).`,
              metadata: { resultCode: 0, receiptNumber: receipt },
            });
          } else if (String(queryData.ResultCode) === '1032') {
            record =
              updateMpesaTransactionResult({
                checkoutRequestId,
                status: 'cancelled',
                resultCode: 1032,
                resultDesc: queryData.ResultDesc || 'Request cancelled by user.',
                message: 'M-Pesa prompt was cancelled on your phone.',
              }) ?? record;

            appendMpesaLog({
              checkoutRequestId,
              eventType: 'STATUS_QUERY_CANCELLED',
              level: 'warn',
              message: 'STK Push prompt cancelled by user on handset.',
              metadata: { resultCode: 1032 },
            });
          } else if (
            queryData.ResultCode !== undefined &&
            String(queryData.ResultCode) !== '4999' &&
            String(queryData.ResultCode) !== '500.001.1001'
          ) {
            record =
              updateMpesaTransactionResult({
                checkoutRequestId,
                status: 'failed',
                resultCode: Number.isFinite(numericResultCode) ? numericResultCode : null,
                resultDesc: queryData.ResultDesc || 'M-Pesa payment did not complete.',
                message: queryData.ResultDesc || 'M-Pesa payment did not complete.',
              }) ?? record;

            appendMpesaLog({
              checkoutRequestId,
              eventType: 'STATUS_QUERY_FAILED',
              level: 'warn',
              message: queryData.ResultDesc || 'STK Push query returned non-zero result.',
              metadata: { resultCode: queryData.ResultCode },
            });
          }
        }
      } catch (err) {
        appendMpesaLog({
          checkoutRequestId,
          eventType: 'STATUS_QUERY_ERROR',
          level: 'warn',
          message:
            err instanceof Error
              ? `Transient STK query error: ${err.message}`
              : 'Transient STK query error.',
        });
      }
    }

    res.json({
      checkoutRequestId: record.checkoutRequestId,
      merchantRequestId: record.merchantRequestId,
      status: record.status,
      amount: record.amount,
      phone: record.phone,
      receiptNumber: record.receiptNumber ?? undefined,
      resultCode: record.resultCode ?? undefined,
      message: record.message,
      mode: record.mode,
      environment: record.environment,
    });
  });

  app.post('/api/mpesa/callback', (req: Request, res: Response) => {
    try {
      const stkCallback = req.body?.Body?.stkCallback as
        | {
            MerchantRequestID?: string;
            CheckoutRequestID?: string;
            ResultCode?: number | string;
            ResultDesc?: string;
            CallbackMetadata?: {
              Item?: Array<{ Name?: string; Value?: unknown }>;
            };
          }
        | undefined;

      const checkoutRequestId =
        typeof stkCallback?.CheckoutRequestID === 'string'
          ? stkCallback.CheckoutRequestID.trim()
          : '';

      if (!stkCallback || !checkoutRequestId) {
        appendMpesaLog({
          eventType: 'CALLBACK_INVALID_PAYLOAD',
          level: 'warn',
          message: 'Received malformed M-Pesa callback payload without CheckoutRequestID.',
        });
        res.status(400).json({ ResultCode: 1, ResultDesc: 'Invalid callback payload' });
        return;
      }

      const existing = getMpesaTransaction(checkoutRequestId);
      if (!existing) {
        appendMpesaLog({
          checkoutRequestId,
          eventType: 'CALLBACK_UNKNOWN_TX',
          level: 'warn',
          message: `Callback received for unknown CheckoutRequestID (${checkoutRequestId}).`,
        });
        res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
        return;
      }

      const resultCode = Number(stkCallback.ResultCode);
      const resultDesc =
        typeof stkCallback.ResultDesc === 'string' ? stkCallback.ResultDesc : '';
      const rawCallbackJson = JSON.stringify(stkCallback);

      if (resultCode === 0) {
        const items = Array.isArray(stkCallback.CallbackMetadata?.Item)
          ? stkCallback.CallbackMetadata.Item
          : [];
        const receiptItem = items.find((i) => i.Name === 'MpesaReceiptNumber');
        const amountItem = items.find((i) => i.Name === 'Amount');
        const paidAmount = Number(amountItem?.Value ?? existing.amount);

        if (amountItem && (!Number.isFinite(paidAmount) || paidAmount < existing.amount)) {
          updateMpesaTransactionResult({
            checkoutRequestId,
            status: 'failed',
            resultCode,
            resultDesc,
            message: `Paid amount (KES ${paidAmount || 0}) is less than required KES ${existing.amount}.`,
            callbackPayload: rawCallbackJson,
          });
          appendMpesaLog({
            checkoutRequestId,
            eventType: 'CALLBACK_AMOUNT_MISMATCH',
            level: 'warn',
            message: `Callback paid amount (${paidAmount}) below expected KES ${existing.amount}.`,
            metadata: { paidAmount, expectedAmount: existing.amount },
          });
        } else {
          const receiptNumber =
            typeof receiptItem?.Value === 'string' && receiptItem.Value.trim()
              ? receiptItem.Value.trim()
              : existing.receiptNumber ||
                `MPESA-${existing.checkoutRequestId.slice(-6).toUpperCase()}`;

          updateMpesaTransactionResult({
            checkoutRequestId,
            status: 'paid',
            receiptNumber,
            resultCode: 0,
            resultDesc: resultDesc || 'M-Pesa payment confirmed.',
            message: resultDesc || `M-Pesa payment of KES ${existing.amount} confirmed.`,
            callbackPayload: rawCallbackJson,
          });

          appendMpesaLog({
            checkoutRequestId,
            eventType: 'CALLBACK_CONFIRMED',
            level: 'info',
            message: `Payment confirmed via callback for KES ${existing.amount} (${receiptNumber}).`,
            metadata: {
              receiptNumber,
              amount: paidAmount,
              phoneMasked: maskPhoneNumber(existing.phone),
            },
          });
        }
      } else if (resultCode === 1032) {
        updateMpesaTransactionResult({
          checkoutRequestId,
          status: 'cancelled',
          resultCode: 1032,
          resultDesc: resultDesc || 'Request cancelled by user.',
          message: resultDesc || 'M-Pesa prompt was cancelled by user.',
          callbackPayload: rawCallbackJson,
        });

        appendMpesaLog({
          checkoutRequestId,
          eventType: 'CALLBACK_CANCELLED',
          level: 'warn',
          message: `Callback marked transaction cancelled (ResultCode 1032).`,
          metadata: { resultCode: 1032 },
        });
      } else {
        updateMpesaTransactionResult({
          checkoutRequestId,
          status: 'failed',
          resultCode: Number.isFinite(resultCode) ? resultCode : -1,
          resultDesc: resultDesc || 'M-Pesa transaction failed.',
          message: resultDesc || 'M-Pesa transaction failed.',
          callbackPayload: rawCallbackJson,
        });

        appendMpesaLog({
          checkoutRequestId,
          eventType: 'CALLBACK_FAILED',
          level: 'warn',
          message: `Callback marked transaction failed (ResultCode ${resultCode}).`,
          metadata: { resultCode, resultDesc },
        });
      }

      res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
    } catch (err) {
      appendMpesaLog({
        eventType: 'CALLBACK_HANDLER_ERROR',
        level: 'error',
        message: err instanceof Error ? err.message : 'Unexpected callback processing failure.',
      });
      res.status(500).json({ ResultCode: 1, ResultDesc: 'Internal callback processing error' });
    }
  });

  app.get('/api/mpesa/transactions', (_req: Request, res: Response) => {
    const daraja = getDarajaConfig();
    const transactions = listRecentMpesaTransactions(25).map((tx) => ({
      checkoutRequestId: tx.checkoutRequestId,
      merchantRequestId: tx.merchantRequestId,
      phoneMasked: maskPhoneNumber(tx.phone),
      amount: tx.amount,
      accountReference: tx.accountReference,
      transactionDesc: tx.transactionDesc,
      status: tx.status,
      receiptNumber: tx.receiptNumber,
      resultCode: tx.resultCode,
      message: tx.message,
      mode: tx.mode,
      environment: tx.environment,
      createdAt: tx.createdAt,
      updatedAt: tx.updatedAt,
    }));

    const logs = listRecentMpesaLogs(40);

    res.json({
      gateway: {
        mode: daraja.configured ? 'daraja' : 'preview',
        environment: daraja.environment,
        darajaConfigured: daraja.configured,
      },
      transactions,
      logs,
    });
  });

  app.post('/api/mpesa/preview-action', (req: Request, res: Response) => {
    const daraja = getDarajaConfig();
    if (daraja.configured) {
      res.status(403).json({ error: 'Preview action is disabled when M-Pesa Daraja is active.' });
      return;
    }

    const checkoutRequestId = String(req.body?.checkoutRequestId || '').trim();
    const action =
      req.body?.action === 'confirm'
        ? 'confirm'
        : req.body?.action === 'cancel'
          ? 'cancel'
          : null;

    if (!checkoutRequestId || !action) {
      res.status(400).json({ error: 'Invalid preview confirmation request.' });
      return;
    }

    const existing = getMpesaTransaction(checkoutRequestId);
    if (!existing || existing.mode !== 'preview') {
      res.status(404).json({ error: 'Preview M-Pesa prompt session not found.' });
      return;
    }

    if (existing.status !== 'pending') {
      res.json({
        checkoutRequestId: existing.checkoutRequestId,
        merchantRequestId: existing.merchantRequestId,
        status: existing.status,
        amount: existing.amount,
        phone: existing.phone,
        receiptNumber: existing.receiptNumber ?? undefined,
        message: existing.message,
        mode: existing.mode,
        environment: existing.environment,
      });
      return;
    }

    let updated = existing;
    if (action === 'confirm') {
      const receipt = generatePreviewReceipt();
      updated =
        updateMpesaTransactionResult({
          checkoutRequestId,
          status: 'paid',
          receiptNumber: receipt,
          resultCode: 0,
          resultDesc: 'Preview payment confirmed.',
          message: `M-Pesa payment of KES ${existing.amount} confirmed (${receipt}).`,
        }) ?? existing;

      appendMpesaLog({
        checkoutRequestId,
        eventType: 'PREVIEW_CONFIRMED',
        level: 'info',
        message: `Sandbox preview payment confirmed for KES ${existing.amount} (${receipt}).`,
        metadata: { receiptNumber: receipt, amount: existing.amount },
      });
    } else {
      updated =
        updateMpesaTransactionResult({
          checkoutRequestId,
          status: 'cancelled',
          resultCode: 1032,
          resultDesc: 'Preview prompt cancelled.',
          message: 'M-Pesa prompt was cancelled.',
        }) ?? existing;

      appendMpesaLog({
        checkoutRequestId,
        eventType: 'PREVIEW_CANCELLED',
        level: 'warn',
        message: 'Sandbox preview prompt cancelled.',
      });
    }

    res.json({
      checkoutRequestId: updated.checkoutRequestId,
      merchantRequestId: updated.merchantRequestId,
      status: updated.status,
      amount: updated.amount,
      phone: updated.phone,
      receiptNumber: updated.receiptNumber ?? undefined,
      message: updated.message,
      mode: updated.mode,
      environment: updated.environment,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TaitaStay server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
