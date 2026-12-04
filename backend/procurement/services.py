import os
import uuid
import json
import logging
from django.core.files.base import ContentFile
from pathlib import Path
from decimal import Decimal, InvalidOperation
from datetime import date, datetime

import pandas as pd
import numpy as np

from django.conf import settings
from django.db import transaction

from .models import DataImport, ProcurementItem

logger = logging.getLogger(__name__)

TEMP_UPLOAD_DIR = Path(settings.MEDIA_ROOT) / "temp_uploads"
ALLOWED_EXTENSIONS = {".xlsx", ".xls", ".csv"}

MODEL_FIELDS = {
    "nomenclature", "quantity", "total_amount",
    "destination", "purpose", "unit", "unit_price",
}
DECIMAL_FIELDS = {"quantity", "total_amount", "unit_price"}
REQUIRED_FIELDS = {"nomenclature"}


# ─── Пути и поиск файлов ─────────────────────────────────────────────────────

def get_temp_filepath(upload_id: str, ext: str = ".xlsx") -> Path:
    return TEMP_UPLOAD_DIR / f"{upload_id}{ext}"


def get_temp_metadata_path(upload_id: str) -> Path:
    return TEMP_UPLOAD_DIR / f"{upload_id}.json"


def _find_temp_file(upload_id: str) -> Path:
    for ext in ALLOWED_EXTENSIONS:
        path = get_temp_filepath(upload_id, ext)
        if path.exists():
            return path
    raise FileNotFoundError(f"Временный файл {upload_id} не найден.")


# ─── Нормализация значений ───────────────────────────────────────────────────

def normalize_value(value):
    """Pandas/NumPy → обычные Python-значения, безопасные для JSON."""
    if value is None:
        return None
    try:
        if pd.isna(value):
            return None
    except (TypeError, ValueError):
        pass
    if isinstance(value, pd.Timestamp):
        return value.isoformat()
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, np.integer):
        return int(value)
    if isinstance(value, np.floating):
        return float(value) if np.isfinite(value) else None
    if hasattr(value, "item"):
        value = value.item()
    if isinstance(value, Decimal):
        return str(value)
    return value


# ─── Чтение файла (Excel + CSV) ──────────────────────────────────────────────

def read_file(filepath: Path, sheet_name: str | None = None):
    """Возвращает (DataFrame, sheet_names, current_sheet)."""
    ext = filepath.suffix.lower()

    if ext == ".csv":
        df = pd.read_csv(filepath, encoding="utf-8-sig")
        sheet_names = ["Sheet1"]
        current_sheet = "Sheet1"
    else:
        excel_file = pd.ExcelFile(filepath, engine="openpyxl")
        try:
            sheet_names = excel_file.sheet_names
            if not sheet_names:
                raise ValueError("В Excel-файле нет листов.")
            if sheet_name and sheet_name not in sheet_names:
                raise ValueError(
                    f"Лист '{sheet_name}' не найден. "
                    f"Доступные: {', '.join(sheet_names)}"
                )
            current_sheet = sheet_name or sheet_names[0]
            df = pd.read_excel(excel_file, sheet_name=current_sheet)
        finally:
            excel_file.close()

    df.columns = df.columns.map(str)
    df = df.replace([np.inf, -np.inf], float("nan"))
    return df, sheet_names, current_sheet


def _make_preview(df: pd.DataFrame) -> list[dict]:
    preview = df.head(20).where(df.notna(), None)
    return [
        {str(k): normalize_value(v) for k, v in row.items()}
        for row in preview.to_dict(orient="records")
    ]


# ─── 4.1. Загрузка ──────────────────────────────────────────────────────────

def save_temp_file(uploaded_file) -> dict:
    TEMP_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

    _, ext = os.path.splitext(uploaded_file.name)
    ext = (ext or ".xlsx").lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ValueError(f"Неподдерживаемое расширение: {ext}")

    upload_id = str(uuid.uuid4())
    filepath = get_temp_filepath(upload_id, ext)
    metadata_path = get_temp_metadata_path(upload_id)

    try:
        with open(filepath, "wb") as f:
            for chunk in uploaded_file.chunks():
                f.write(chunk)

        df, sheet_names, _ = read_file(filepath)

        with open(metadata_path, "w", encoding="utf-8") as f:
            json.dump({"filename": uploaded_file.name}, f, ensure_ascii=False)

        return {
            "upload_id": upload_id,
            "filename": uploaded_file.name,
            "sheets": sheet_names,
            "columns": df.columns.tolist(),
            "preview": _make_preview(df),
        }
    except Exception:
        filepath.unlink(missing_ok=True)
        metadata_path.unlink(missing_ok=True)
        logger.exception("Ошибка сохранения временного файла")
        raise


# ─── 4.2. Превью ────────────────────────────────────────────────────────────

def get_preview(upload_id: str, sheet_name: str | None = None) -> dict:
    filepath = _find_temp_file(upload_id)
    df, sheet_names, current_sheet = read_file(filepath, sheet_name)

    return {
        "upload_id": upload_id,
        "sheets": sheet_names,
        "current_sheet": current_sheet,
        "columns": df.columns.tolist(),
        "total_rows": len(df),
        "preview": _make_preview(df),
    }


# ─── 4.3. Импорт ────────────────────────────────────────────────────────────


def _validate_mapping(mapping: dict, df_columns: list[str]) -> None:
    missing_cols = set(mapping) - set(df_columns)

    if missing_cols:
        raise ValueError(
            f"Столбцы не найдены: {', '.join(sorted(missing_cols))}"
        )

    allowed_values = MODEL_FIELDS | {"extra", "skip"}

    invalid = set(mapping.values()) - allowed_values

    if invalid:
        raise ValueError(
            f"Недопустимые поля: {', '.join(sorted(invalid))}"
        )

    # Проверяем уникальность только стандартных полей модели.
    # Несколько столбцов могут быть extra или skip.
    model_mapping = [
        value for value in mapping.values()
        if value in MODEL_FIELDS
    ]

    if len(model_mapping) != len(set(model_mapping)):
        raise ValueError(
            "Несколько столбцов сопоставлены одному полю."
        )

    missing_required = REQUIRED_FIELDS - set(model_mapping)

    if missing_required:
        raise ValueError(
            "Не сопоставлены обязательные поля: "
            + ", ".join(sorted(missing_required))
        )



def commit_import(
    upload_id: str,
    name: str,
    data_type: str,
    year: int | None,
    sheet_name: str | None,
    mapping: dict,
) -> dict:
    filepath = _find_temp_file(upload_id)
    metadata_path = get_temp_metadata_path(upload_id)
    df, _, _ = read_file(filepath, sheet_name)

    if df.empty:
        raise ValueError("Выбранный лист не содержит данных.")

    _validate_mapping(mapping, df.columns.tolist())

    inverted = {
        target: source
        for source, target in mapping.items()
        if target in MODEL_FIELDS
    }

    extra_cols = [
        column
        for column, target in mapping.items()
        if target == "extra"
    ]

    original_filename = filepath.name
    if metadata_path.exists():
        try:
            with open(metadata_path, encoding="utf-8") as f:
                original_filename = json.load(f).get("filename", filepath.name)
        except (json.JSONDecodeError, OSError):
            logger.warning("Не удалось прочитать метаданные %s", upload_id)

    errors: list[dict] = []
    items_to_create: list[ProcurementItem] = []

    with transaction.atomic():
        data_import = DataImport.objects.create(
            name=name, filename=original_filename,
            data_type=data_type, year=year, row_count=0,
        )
        data_import.source_file.save(filepath.name, ContentFile(filepath.read_bytes()), save=True)

        for row_idx, row in df.iterrows():
            row_num = row_idx + 2
            item_data: dict = {}
            row_has_error = False

            for field in MODEL_FIELDS:
                if field not in inverted:
                    item_data[field] = None if field in DECIMAL_FIELDS else ""
                    continue

                value = normalize_value(row.get(inverted[field]))

                if field == "nomenclature":
                    if value is None or str(value).strip() == "":
                        errors.append({"row": row_num,
                                       "error": "Наименование не может быть пустым."})
                        row_has_error = True
                        break
                    value = str(value).strip()

                if field in DECIMAL_FIELDS and value is not None:
                    try:
                        dv = Decimal(str(value))
                        if not dv.is_finite():
                            raise InvalidOperation
                        value = dv
                    except (InvalidOperation, ValueError, TypeError):
                        errors.append({
                            "row": row_num,
                            "error": f"Некорректное число в '{field}': {value}",
                        })
                        row_has_error = True
                        break

                item_data[field] = value

            if row_has_error:
                continue

            extra = {}
            for col in extra_cols:
                v = normalize_value(row.get(col))
                if v is not None:
                    extra[str(col)] = v
            item_data["extra_fields"] = extra
            items_to_create.append(ProcurementItem(data_import=data_import, **item_data))

        if errors:
            raise ValueError({"message": "Ошибки валидации", "errors": errors})

        ProcurementItem.objects.bulk_create(items_to_create, batch_size=500)
        data_import.row_count = len(items_to_create)
        data_import.save(update_fields=["row_count"])

    filepath.unlink(missing_ok=True)
    metadata_path.unlink(missing_ok=True)

    return {
        "import_id": str(data_import.id),
        "status": "completed",
        "total_rows": len(df),
        "imported_rows": len(items_to_create),
    }
