import type {
  Annotations,
  ImportRecord,
  ItemsResponse,
  MappingChoice,
  ParsedPreview,
  PurchaseItem,
  UploadMetadata,
  UploadResponse,
  PreviewResponse,
  CommitResponse,
  CellValue,
} from '@/types/procurement';
import { notifyUnauthorized } from '@/context/AuthContext';
const API_URL = '/api';

type RequestOptions = RequestInit & {
  // Дополнительные параметры не нужны сейчас, но сохраняем обычный RequestInit.
};

async function request<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const method = (options.method ?? 'GET').toUpperCase();

  const headers: Record<string, string> = {
    ...(isFormData
      ? {}
      : options.body
        ? { 'Content-Type': 'application/json' }
        : {}),
    ...(options.headers as Record<string, string> | undefined),
  };

  if (MUTATING_METHODS.has(method) && !headers['X-CSRFToken']) {
    const csrfToken = await ensureCsrfToken();
    if (csrfToken) {
      headers['X-CSRFToken'] = csrfToken;
    }
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    method,
    credentials: 'same-origin',
    headers,
  });

  if (response.status === 204) {
    return null as T;
  }

  let responseData: unknown = null;

  try {
    responseData = await response.json();
  } catch {
    responseData = null;
  }

  if (!response.ok) {
    if (response.status === 401 && path !== '/auth/login/') {
      notifyUnauthorized();
    }
    throw new ApiError(
      getErrorMessage(responseData, response.status),
      response.status,
    );
  }

  return responseData as T;
}

export async function getCurrentUser(): Promise<AuthUser> {
  return request<AuthUser>('/auth/me/');
}

export async function login(
  username: string,
  password: string,
): Promise<AuthUser> {
  return request<AuthUser>('/auth/login/', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export async function logout(): Promise<void> {
  // На бэкенде отдельного /auth/logout/ пока нет — локально очищаем состояние,
  // а при необходимости можно добавить эндпоинт на Django.
  return Promise.resolve();
}

function getErrorMessage(data: unknown, status: number): string {
  if (typeof data === 'string' && data.trim()) {
    return data;
  }

  if (data && typeof data === 'object') {
    const errorData = data as Record<string, unknown>;

    for (const key of ['detail', 'error', 'message']) {
      const value = errorData[key];

      if (typeof value === 'string' && value.trim()) {
        return value;
      }
    }

    if (errorData.errors && typeof errorData.errors === 'object') {
      return Object.entries(errorData.errors as Record<string, unknown>)
        .map(([field, value]) => {
          const message = Array.isArray(value)
            ? value.join(', ')
            : String(value);
          return `${field}: ${message}`;
        })
        .join('; ');
    }

    const firstEntry = Object.entries(errorData)[0];

    if (firstEntry) {
      const [field, value] = firstEntry;
      const message = Array.isArray(value) ? value.join(', ') : String(value);
      return `${field}: ${message}`;
    }
  }

  return `Ошибка запроса (${status})`;
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const parsed =
    typeof value === 'number'
      ? value
      : Number(String(value).replace(/\s/g, '').replace(',', '.'));

  return Number.isFinite(parsed) ? parsed : null;
}

function normalizePurchaseItem(
  raw: Partial<PurchaseItem> & Record<string, unknown>,
  importId: string,
): PurchaseItem {
  return {
    id: String(raw.id ?? ''),
    import: String(raw.import ?? raw.data_import ?? importId),
    nomenclature: String(raw.nomenclature ?? ''),
    quantity: toNullableNumber(raw.quantity),
    unit: String(raw.unit ?? ''),
    unit_price: toNullableNumber(raw.unit_price),
    total_amount: toNullableNumber(raw.total_amount),
    destination: String(raw.destination ?? ''),
    purpose: String(raw.purpose ?? ''),
    extra_fields:
      raw.extra_fields && typeof raw.extra_fields === 'object'
        ? (raw.extra_fields as Record<string, string | number>)
        : {},
  };
}

function previewToMatrix(
  columns: string[],
  previewRows: Record<string, CellValue>[],
): CellValue[][] {
  return previewRows.map((row) =>
    columns.map((column) => {
      const value = row[column];
      return value === undefined ? null : value;
    }),
  );
}

function getAnnotationsStorageKey(importId: string): string {
  return `oki.ann.v1.${importId}`;
}

function emptyAnnotations(): Annotations {
  return {
    cells: {},
    columns: {},
    comments: {},
  };
}

function readAnnotations(importId: string): Annotations {
  if (typeof window === 'undefined') {
    return emptyAnnotations();
  }

  try {
    const raw = window.localStorage.getItem(getAnnotationsStorageKey(importId));

    if (!raw) {
      return emptyAnnotations();
    }

    const parsed = JSON.parse(raw) as Partial<Annotations>;

    return {
      cells: parsed.cells ?? {},
      columns: parsed.columns ?? {},
      comments: parsed.comments ?? {},
    };
  } catch {
    return emptyAnnotations();
  }
}

// ---------------------------------------------------------------------------
// Импорты и записи
// ---------------------------------------------------------------------------

export async function getImports(): Promise<{ results: ImportRecord[] }> {
  return request<{ results: ImportRecord[] }>('/imports/');
}

export function getImportExportUrl(
  id: string,
  format: 'xlsx' | 'csv' | 'zip' = 'zip',
) {
  return `${API_URL}/imports/${encodeURIComponent(id)}/export/?file_format=${format}`;
}

export function getAllImportsExportUrl() {
  return `${API_URL}/imports/export-all/`;
}

export async function getItems(
  importId: string,
  page = 1,
  pageSize = 15,
  search = '',
): Promise<ItemsResponse> {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });

  if (search.trim()) {
    params.set('search', search.trim());
  }

  const response = await request<{
    count: number;
    results: (Partial<PurchaseItem> & Record<string, unknown>)[];
  }>(`/imports/${encodeURIComponent(importId)}/items/?${params.toString()}`);

  return {
    count: response.count,
    results: response.results.map((item) =>
      normalizePurchaseItem(item, importId),
    ),
  };
}

// ---------------------------------------------------------------------------
// Загрузка и предварительный просмотр Excel
// ---------------------------------------------------------------------------

export async function uploadFile(file: File): Promise<ParsedPreview> {
  const formData = new FormData();
  formData.append('file', file);

  const response = await request<UploadResponse>('/imports/upload/', {
    method: 'POST',
    body: formData,
  });

  if (!response.upload_id) {
    throw new Error('Сервер не вернул идентификатор загруженного файла');
  }

  if (!response.columns?.length) {
    throw new Error('В загруженном файле не найдены столбцы');
  }

  return {
    upload_id: response.upload_id,
    filename: response.filename || file.name,
    sheets: response.sheets ?? [],
    current_sheet: response.sheets?.[0] ?? '',
    columns: response.columns,
    rows: previewToMatrix(response.columns, response.preview ?? []),
  };
}

/**
 * Получает предварительный просмотр выбранного листа.
 * Можно использовать на странице импорта, если пользователь переключает листы Excel.
 */
export async function getPreview(
  uploadId: string,
  sheetName = '',
): Promise<ParsedPreview> {
  const params = new URLSearchParams();

  if (sheetName) {
    params.set('sheet', sheetName);
  }

  const query = params.toString();
  const response = await request<PreviewResponse>(
    `/imports/${encodeURIComponent(uploadId)}/preview/${query ? `?${query}` : ''}`,
  );

  return {
    upload_id: response.upload_id,
    sheets: response.sheets ?? [],
    current_sheet: response.current_sheet,
    columns: response.columns ?? [],
    total_rows: response.total_rows,
    rows: previewToMatrix(response.columns ?? [], response.preview ?? []),
  };
}

export async function commitImport(
  metadata: UploadMetadata,
  preview: ParsedPreview,
  mapping: Record<string, MappingChoice>,
): Promise<{ import_id: string }> {
  if (!preview.upload_id) {
    throw new Error(
      'Не найден идентификатор загруженного файла. Загрузите файл заново.',
    );
  }

  const backendMapping: Record<string, string> = {};

  for (const [indexString, choice] of Object.entries(mapping)) {
    const index = Number(indexString);
    const columnName = preview.columns[index];

    if (!columnName) {
      continue;
    }

    backendMapping[columnName] = choice;
  }

  if (!Object.values(backendMapping).includes('nomenclature')) {
    throw new Error(
      'Необходимо сопоставить хотя бы один столбец с наименованием',
    );
  }

  const response = await request<CommitResponse>(
    `/imports/${encodeURIComponent(preview.upload_id)}/commit/`,
    {
      method: 'POST',
      body: JSON.stringify({
        name: metadata.name,
        data_type: metadata.data_type,
        year: metadata.year,
        sheet_name: preview.current_sheet || preview.sheets?.[0] || '',
        mapping: backendMapping,
      }),
    },
  );

  return {
    import_id: response.import_id,
  };
}

// ---------------------------------------------------------------------------
// Изменение и удаление
// ---------------------------------------------------------------------------

export async function updateImport(
  id: string,
  data: {
    name: string;
    data_type: ImportRecord['data_type'];
    year: number | null;
  },
): Promise<ImportRecord> {
  return request<ImportRecord>(`/imports/${encodeURIComponent(id)}/`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function updateItem(
  id: string,
  data: Partial<PurchaseItem>,
): Promise<void> {
  const payload: Partial<PurchaseItem> = {};

  if (data.nomenclature !== undefined) payload.nomenclature = data.nomenclature;
  if (data.quantity !== undefined) payload.quantity = data.quantity;
  if (data.unit !== undefined) payload.unit = data.unit;
  if (data.unit_price !== undefined) payload.unit_price = data.unit_price;
  if (data.total_amount !== undefined) payload.total_amount = data.total_amount;
  if (data.destination !== undefined) payload.destination = data.destination;
  if (data.purpose !== undefined) payload.purpose = data.purpose;
  if (data.extra_fields !== undefined) payload.extra_fields = data.extra_fields;

  await request<unknown>(`/items/${encodeURIComponent(id)}/`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteItem(id: string): Promise<void> {
  await request<null>(`/items/${encodeURIComponent(id)}/`, {
    method: 'DELETE',
  });
}

export async function deleteImport(id: string): Promise<void> {
  await request<null>(`/imports/${encodeURIComponent(id)}/`, {
    method: 'DELETE',
  });

  // Аннотации пока хранятся локально, поэтому удаляем их отдельно.
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(getAnnotationsStorageKey(id));
  }
}

// ---------------------------------------------------------------------------
// Пометки: подсветка и комментарии
// Временно остаются в localStorage, поскольку API для них пока нет.
// ---------------------------------------------------------------------------

export async function getAnnotations(importId: string): Promise<Annotations> {
  return readAnnotations(importId);
}

export async function saveAnnotations(
  importId: string,
  annotations: Annotations,
): Promise<void> {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.setItem(
    getAnnotationsStorageKey(importId),
    JSON.stringify(annotations),
  );
}

export type AuthRole = 'Сотрудник' | 'Координатор' | 'Администратор';

export type AuthUser = {
  username: string;
  roles: string[];
};

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function readCsrfCookie(): string {
  if (typeof document === 'undefined') {
    return '';
  }

  const raw = document.cookie
    .split('; ')
    .find((part) => part.startsWith('csrftoken='))
    ?.split('=')
    .slice(1)
    .join('=');

  return raw ? decodeURIComponent(raw) : '';
}

export async function ensureCsrfToken(): Promise<string> {
  const existing = readCsrfCookie();
  if (existing) {
    return existing;
  }

  await fetch(`${API_URL}/auth/csrf/`, {
    method: 'GET',
    credentials: 'same-origin',
  });

  return readCsrfCookie();
}

export function resolvePrimaryRole(roles: string[]): AuthRole {
  if (roles.includes('Администратор')) return 'Администратор';
  if (roles.includes('Координатор')) return 'Координатор';
  return 'Сотрудник';
}

export type ProcurementDataType = 'planned' | 'stock' | 'purchased';

export interface AnalyticsFilters {
  year?: number[];
  data_type?: ProcurementDataType;
  destination?: string;
  purpose?: string;
}

export interface AnalyticsAmounts {
  planned: number | null;
  purchased: number | null;
  stock: number | null;
}

export interface AnalyticsSummary extends AnalyticsAmounts {
  savings: number | null;
  positions: number;
  rows: number;
  unpriced_rows: number;
}

export interface YearAmountsItem extends AnalyticsAmounts {
  year: number | null;
}

export interface DonutSliceItem {
  purpose: string | null;
  amount: number;
  share_percent: number | null;
  items: {
    purpose: string | null;
    amount: number;
    share_percent: number | null;
  }[];
}

export interface ParetoItem {
  nomenclature: string;
  amount: number;
  cumulative_percent: number | null;
}

export interface GaugeMetric {
  percent: number | null;
  in_range: boolean | null;
}

export interface AnalyticsAlert {
  nomenclature: string;
  unit: string | null;
  kind: 'overpayment' | 'not_purchased' | 'stock_excess' | 'price_savings';
  severity: 'critical' | 'warning' | 'positive';
  percent: number | null;
}

export interface AnalyticsResponse {
  options: {
    years: number[];
    destinations: string[];
    purposes: string[];
  };
  summary: AnalyticsSummary;
  grouped_bar: YearAmountsItem[];
  donut: DonutSliceItem[];
  pareto: {
    threshold_percent: number;
    items: ParetoItem[];
  };
  gauges: {
    budget_execution: GaugeMetric;
    item_execution: GaugeMetric;
    stock_share: GaugeMetric;
    savings: GaugeMetric;
  };
  alerts: AnalyticsAlert[];
}

export async function getAnalytics(
  filters: AnalyticsFilters = {},
): Promise<AnalyticsResponse> {
  const params = new URLSearchParams();

  if (filters.year?.length) {
    for (const yr of filters.year) {
      params.append('year', String(yr));
    }
  }
  if (filters.data_type) {
    params.set('data_type', filters.data_type);
  }
  if (filters.destination) {
    params.set('destination', filters.destination);
  }
  if (filters.purpose) {
    params.set('purpose', filters.purpose);
  }

  const query = params.toString();
  return request<AnalyticsResponse>(`/analytics/${query ? `?${query}` : ''}`);
}
