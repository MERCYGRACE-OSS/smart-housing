import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export type MpesaTxStatus = 'pending' | 'paid' | 'cancelled' | 'failed';
export type MpesaMode = 'daraja' | 'preview';
export type MpesaEnvironment = 'sandbox' | 'production';
export type MpesaLogLevel = 'info' | 'warn' | 'error';

export interface MpesaTransactionRecord {
  checkoutRequestId: string;
  merchantRequestId: string;
  phone: string;
  amount: number;
  accountReference: string;
  transactionDesc: string;
  status: MpesaTxStatus;
  receiptNumber: string | null;
  resultCode: number | null;
  resultDesc: string | null;
  message: string;
  mode: MpesaMode;
  environment: MpesaEnvironment;
  callbackPayload: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface MpesaTransactionLogRecord {
  id: number;
  checkoutRequestId: string | null;
  eventType: string;
  level: MpesaLogLevel;
  message: string;
  metadataJson: string | null;
  createdAt: number;
}

interface RawTxRow {
  checkout_request_id: string;
  merchant_request_id: string;
  phone: string;
  amount: number;
  account_reference: string;
  transaction_desc: string;
  status: string;
  receipt_number: string | null;
  result_code: number | null;
  result_desc: string | null;
  message: string;
  mode: string;
  environment: string;
  callback_payload: string | null;
  created_at: number;
  updated_at: number;
}

interface RawLogRow {
  id: number;
  checkout_request_id: string | null;
  event_type: string;
  level: string;
  message: string;
  metadata_json: string | null;
  created_at: number;
}

const dataDir = path.resolve(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });
const dbPath = path.join(dataDir, 'taitastay.db');

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS mpesa_transactions (
    checkout_request_id TEXT PRIMARY KEY,
    merchant_request_id TEXT NOT NULL,
    phone TEXT NOT NULL,
    amount INTEGER NOT NULL,
    account_reference TEXT NOT NULL,
    transaction_desc TEXT NOT NULL,
    status TEXT NOT NULL,
    receipt_number TEXT,
    result_code INTEGER,
    result_desc TEXT,
    message TEXT NOT NULL,
    mode TEXT NOT NULL,
    environment TEXT NOT NULL,
    callback_payload TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_mpesa_tx_created_at
    ON mpesa_transactions (created_at DESC);

  CREATE INDEX IF NOT EXISTS idx_mpesa_tx_status
    ON mpesa_transactions (status);

  CREATE TABLE IF NOT EXISTS mpesa_transaction_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    checkout_request_id TEXT,
    event_type TEXT NOT NULL,
    level TEXT NOT NULL,
    message TEXT NOT NULL,
    metadata_json TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_mpesa_logs_created_at
    ON mpesa_transaction_logs (created_at DESC);

  CREATE INDEX IF NOT EXISTS idx_mpesa_logs_checkout
    ON mpesa_transaction_logs (checkout_request_id);
`);

function mapTxRow(row: RawTxRow): MpesaTransactionRecord {
  return {
    checkoutRequestId: row.checkout_request_id,
    merchantRequestId: row.merchant_request_id,
    phone: row.phone,
    amount: row.amount,
    accountReference: row.account_reference,
    transactionDesc: row.transaction_desc,
    status: row.status as MpesaTxStatus,
    receiptNumber: row.receipt_number,
    resultCode: row.result_code,
    resultDesc: row.result_desc,
    message: row.message,
    mode: row.mode as MpesaMode,
    environment: row.environment as MpesaEnvironment,
    callbackPayload: row.callback_payload,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapLogRow(row: RawLogRow): MpesaTransactionLogRecord {
  return {
    id: row.id,
    checkoutRequestId: row.checkout_request_id,
    eventType: row.event_type,
    level: row.level as MpesaLogLevel,
    message: row.message,
    metadataJson: row.metadata_json,
    createdAt: row.created_at,
  };
}

const insertTransactionStmt = db.prepare(`
  INSERT INTO mpesa_transactions (
    checkout_request_id,
    merchant_request_id,
    phone,
    amount,
    account_reference,
    transaction_desc,
    status,
    receipt_number,
    result_code,
    result_desc,
    message,
    mode,
    environment,
    callback_payload,
    created_at,
    updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const getTransactionByIdStmt = db.prepare(`
  SELECT * FROM mpesa_transactions WHERE checkout_request_id = ? LIMIT 1
`);

const updateTransactionStatusStmt = db.prepare(`
  UPDATE mpesa_transactions
  SET
    status = ?,
    receipt_number = COALESCE(?, receipt_number),
    result_code = COALESCE(?, result_code),
    result_desc = COALESCE(?, result_desc),
    message = ?,
    callback_payload = COALESCE(?, callback_payload),
    updated_at = ?
  WHERE checkout_request_id = ?
`);

const insertLogStmt = db.prepare(`
  INSERT INTO mpesa_transaction_logs (
    checkout_request_id,
    event_type,
    level,
    message,
    metadata_json,
    created_at
  ) VALUES (?, ?, ?, ?, ?, ?)
`);

const listRecentTransactionsStmt = db.prepare(`
  SELECT * FROM mpesa_transactions
  ORDER BY created_at DESC
  LIMIT ?
`);

const listRecentLogsStmt = db.prepare(`
  SELECT * FROM mpesa_transaction_logs
  ORDER BY created_at DESC, id DESC
  LIMIT ?
`);

export function maskPhoneNumber(phone: string): string {
  if (phone.length < 6) return '***';
  return `${phone.slice(0, 5)}****${phone.slice(-3)}`;
}

export function createMpesaTransaction(input: {
  checkoutRequestId: string;
  merchantRequestId: string;
  phone: string;
  amount: number;
  accountReference: string;
  transactionDesc: string;
  status: MpesaTxStatus;
  message: string;
  mode: MpesaMode;
  environment: MpesaEnvironment;
}): MpesaTransactionRecord {
  const now = Date.now();
  insertTransactionStmt.run(
    input.checkoutRequestId,
    input.merchantRequestId,
    input.phone,
    input.amount,
    input.accountReference,
    input.transactionDesc,
    input.status,
    null,
    null,
    null,
    input.message,
    input.mode,
    input.environment,
    null,
    now,
    now
  );

  return getMpesaTransaction(input.checkoutRequestId)!;
}

export function getMpesaTransaction(checkoutRequestId: string): MpesaTransactionRecord | null {
  const row = getTransactionByIdStmt.get(checkoutRequestId) as RawTxRow | undefined;
  return row ? mapTxRow(row) : null;
}

export function updateMpesaTransactionResult(input: {
  checkoutRequestId: string;
  status: MpesaTxStatus;
  receiptNumber?: string | null;
  resultCode?: number | null;
  resultDesc?: string | null;
  message: string;
  callbackPayload?: string | null;
}): MpesaTransactionRecord | null {
  const now = Date.now();
  const result = updateTransactionStatusStmt.run(
    input.status,
    input.receiptNumber ?? null,
    input.resultCode ?? null,
    input.resultDesc ?? null,
    input.message,
    input.callbackPayload ?? null,
    now,
    input.checkoutRequestId
  );

  if (result.changes === 0) {
    return null;
  }
  return getMpesaTransaction(input.checkoutRequestId);
}

export function appendMpesaLog(input: {
  checkoutRequestId?: string | null;
  eventType: string;
  level?: MpesaLogLevel;
  message: string;
  metadata?: Record<string, unknown>;
}): void {
  const now = Date.now();
  const level: MpesaLogLevel = input.level ?? 'info';
  const metadataJson = input.metadata ? JSON.stringify(input.metadata) : null;

  insertLogStmt.run(
    input.checkoutRequestId ?? null,
    input.eventType,
    level,
    input.message,
    metadataJson,
    now
  );

  const prefix = `[M-Pesa][${input.eventType}]`;
  const checkoutSuffix = input.checkoutRequestId ? ` checkout=${input.checkoutRequestId}` : '';
  const logLine = `${prefix}${checkoutSuffix} ${input.message}`;

  if (level === 'error') {
    console.error(logLine);
  } else if (level === 'warn') {
    console.warn(logLine);
  } else {
    console.info(logLine);
  }
}

export function listRecentMpesaTransactions(limit = 25): MpesaTransactionRecord[] {
  const safeLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
  const rows = listRecentTransactionsStmt.all(safeLimit) as RawTxRow[];
  return rows.map(mapTxRow);
}

export function listRecentMpesaLogs(limit = 40): MpesaTransactionLogRecord[] {
  const safeLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
  const rows = listRecentLogsStmt.all(safeLimit) as RawLogRow[];
  return rows.map(mapLogRow);
}
