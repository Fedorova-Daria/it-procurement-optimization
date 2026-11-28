export type DataType = 'planned' | 'purchased' | 'stock';

export interface ImportRecord {
  id: string;
  name: string;
  filename: string;
  data_type: DataType;
  year: number | null;
  row_count: number;
  created_at: string;
}

export interface PurchaseItem {
  id: string;
  import: string;
  nomenclature: string;
  quantity: number | null;
  unit: string;
  unit_price: number | null;
  total_amount: number | null;
  destination: string;
  purpose: string;
  extra_fields: Record<string, string | number>;
}

export type FieldKey =
  | 'nomenclature'
  | 'quantity'
  | 'unit'
  | 'unit_price'
  | 'total_amount'
  | 'destination'
  | 'purpose'
  | 'extra';

export type MappingChoice = FieldKey | 'skip';

export type CellValue = string | number | boolean | null;

export type PreviewRow = Record<string, CellValue>;

export interface ParsedPreview {
  columns: string[];
  rows: CellValue[][];
  upload_id?: string;
  filename?: string;
  sheets?: string[];
  current_sheet?: string;
  total_rows?: number;
}

export interface UploadMetadata {
  name: string;
  data_type: DataType;
  year: number | null;
  filename: string;
}

export interface ItemsResponse {
  count: number;
  results: PurchaseItem[];
}

export interface Comment {
  id: number;
  author: string;
  text: string;
  created_at: string;
}

export interface Annotations {
  cells: Record<string, string>;
  columns: Record<string, string>;
  comments: Record<string, Comment[]>;
}

export interface UploadResponse {
  upload_id: string;
  filename: string;
  sheets: string[];
  columns: string[];
  preview: PreviewRow[];
}

export interface PreviewResponse {
  upload_id: string;
  sheets: string[];
  current_sheet: string;
  columns: string[];
  total_rows: number;
  preview: PreviewRow[];
}

export interface CommitResponse {
  import_id: string;
  status: string;
  total_rows: number;
  imported_rows: number;
}
