import os
import uuid
import logging
from pathlib import Path
from decimal import Decimal, InvalidOperation

import pandas as pd
import numpy as np
from django.conf import settings
from django.db import transaction

from .models import DataImport, ProcurementItem

logger = logging.getLogger(__name__)

TEMP_UPLOAD_DIR = Path(settings.MEDIA_ROOT) / "temp_uploads"
ALLOWED_EXTENSIONS = {".xlsx", ".xls", ".csv"}


# ─── Вспомогательные функции ──────────────────────────────────────────────────

def get_temp_filepath(upload_id: str, ext: str = ".xlsx") -> Path:
    """Возвращает путь к временному файлу по upload_id и расширению."""
    return TEMP_UPLOAD_DIR / f"{upload_id}{ext}"


def _find_temp_file(upload_id: str) -> Path:
    """Ищет временный файл по upload_id с любым допустимым расширением."""
    for ext in ALLOWED_EXTENSIONS:
        path = get_temp_filepath(upload_id, ext)
        if path.exists():
            return path
    raise FileNotFoundError(f"Временный файл {upload_id} не найден.")


def _read_file(filepath: Path, sheet_name: str | None = None) -> tuple[pd.DataFrame, list[str]]:
    """
    Читает Excel (.xlsx/.xls) или CSV и возвращает (DataFrame, список листов).
    Для CSV список листов всегда ["Sheet1"].
    """
    ext = filepath.suffix.lower()
    if ext == ".csv":
        # utf-8-sig снимает BOM-маркер, который Excel добавляет при экспорте CSV
        df = pd.read_csv(filepath, encoding="utf-8-sig")
        return df, ["Sheet1"]
    else:
        excel_file = pd.ExcelFile(filepath, engine="openpyxl")
        sheet_names = excel_file.sheet_names
        target = sheet_name if sheet_name in sheet_names else sheet_names[0]
        return pd.read_excel(excel_file, sheet_name=target, engine="openpyxl"), sheet_names


def _to_json_safe(value):
    """Приводит значение к типу, совместимому с JSON (убирает numpy-типы, inf, NaN)."""
    if value is None:
        return None
    if isinstance(value, float) and (np.isnan(value) or np.isinf(value)):
        return None
    if isinstance(value, np.integer):
        return int(value)
    if isinstance(value, np.floating):
        return float(value)
    if isinstance(value, (str, int, float, bool)):
        return value
    return str(value)


def _make_preview(df: pd.DataFrame, columns: list[str]) -> list[dict]:
    """Формирует список из первых 20 строк, безопасный для JSON."""
    preview_df = df.head(20).replace([np.inf, -np.inf], float("nan"))
    preview_df = preview_df.where(preview_df.notna(), None)
    preview_df.columns = columns
    return [
        {k: _to_json_safe(v) for k, v in row.items()}
        for row in preview_df.to_dict(orient="records")
    ]


# ─── 4.1. Загрузка файла ──────────────────────────────────────────────────────

def save_temp_file(uploaded_file) -> dict:
    """
    Сохраняет загруженный Excel или CSV во временную папку,
    считывает столбцы и формирует предварительный просмотр.
    """
    TEMP_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

    _, ext = os.path.splitext(uploaded_file.name)
    ext = ext.lower() or ".xlsx"

    upload_id = uuid.uuid4()
    filepath = get_temp_filepath(str(upload_id), ext)

    with open(filepath, "wb") as f:
        for chunk in uploaded_file.chunks():
            f.write(chunk)

    df, sheet_names = _read_file(filepath)
    columns = [str(c) for c in df.columns]
    preview = _make_preview(df, columns)

    return {
        "upload_id": str(upload_id),
        "filename": uploaded_file.name,
        "sheets": sheet_names,
        "columns": columns,
        "preview": preview,
    }


# ─── 4.2. Предварительный просмотр ───────────────────────────────────────────

def get_preview(upload_id: str, sheet_name: str | None = None) -> dict:
    """
    Возвращает предварительный просмотр временно загруженного файла.
    """
    filepath = _find_temp_file(upload_id)
    df, sheet_names = _read_file(filepath, sheet_name)

    # Для CSV sheet_name всегда "Sheet1"
    current_sheet = sheet_name if sheet_name in sheet_names else sheet_names[0]

    columns = [str(c) for c in df.columns]
    total_rows = len(df)
    preview = _make_preview(df, columns)

    return {
        "upload_id": upload_id,
        "sheets": sheet_names,
        "current_sheet": current_sheet,
        "columns": columns,
        "total_rows": total_rows,
        "preview": preview,
    }


# ─── 4.3. Подтверждение импорта ───────────────────────────────────────────────

def commit_import(
    upload_id: str,
    name: str,
    data_type: str,
    year: int | None,
    sheet_name: str | None,
    mapping: dict,
) -> dict:
    """
    Читает Excel или CSV, применяет маппинг столбцов,
    валидирует и сохраняет данные в БД.
    """
    filepath = _find_temp_file(upload_id)
    df, sheet_names = _read_file(filepath, sheet_name)

    df = df.replace([np.inf, -np.inf], float("nan"))
    df = df.where(df.notna(), None)
    # Нормализуем имена столбцов к строкам (как при upload)
    df.columns = [str(c) for c in df.columns]

    total_rows = len(df)
    if total_rows == 0:
        raise ValueError("Файл не содержит данных.")

    # Проверяем, что все столбцы из mapping существуют в файле
    missing_cols = set(mapping.keys()) - set(df.columns.tolist())
    if missing_cols:
        raise ValueError(f"Столбцы не найдены в файле: {', '.join(missing_cols)}")

    # Поля основной модели и те, что хранятся как Decimal
    model_fields = {
        "nomenclature", "quantity", "total_amount",
        "destination", "purpose", "unit", "unit_price",
    }
    decimal_fields = {"quantity", "total_amount", "unit_price"}

    # Инвертированный маппинг: model_field -> excel_column
    inverted_mapping = {v: k for k, v in mapping.items()}

    # Столбцы, которые не попали в маппинг — уйдут в extra_fields
    mapped_excel_cols = set(mapping.keys())
    extra_cols = [col for col in df.columns if col not in mapped_excel_cols]

    errors = []
    items_to_create = []

    with transaction.atomic():
        data_import = DataImport.objects.create(
            name=name,
            filename=filepath.name,
            data_type=data_type,
            year=year,
            row_count=0,
        )

        for row_idx, row in df.iterrows():
            row_num = row_idx + 2  # +2: заголовок + 0-based index
            item_data = {}

            for model_field in model_fields:
                if model_field in inverted_mapping:
                    excel_col = inverted_mapping[model_field]
                    value = row.get(excel_col)

                    if model_field == "nomenclature" and (value is None or str(value).strip() == ""):
                        errors.append({"row": row_num, "error": "Наименование не может быть пустым."})
                        break

                    if model_field in decimal_fields and value is not None:
                        try:
                            value = Decimal(str(value))
                        except (InvalidOperation, ValueError):
                            errors.append({
                                "row": row_num,
                                "error": f"Некорректное числовое значение в поле '{model_field}': {value}",
                            })
                            break

                    item_data[model_field] = value if value is not None else ("" if model_field not in decimal_fields else None)
                else:
                    item_data[model_field] = "" if model_field not in decimal_fields else None

            else:
                # Собираем extra_fields
                extra = {}
                for col in extra_cols:
                    val = row.get(col)
                    if val is not None:
                        extra[col] = float(val) if isinstance(val, Decimal) else _to_json_safe(val)
                item_data["extra_fields"] = extra

                items_to_create.append(
                    ProcurementItem(data_import=data_import, **item_data)
                )

        if errors:
            # Откатываем транзакцию — не сохраняем частичные данные
            raise ValueError({"message": "Ошибки валидации", "errors": errors})

        ProcurementItem.objects.bulk_create(items_to_create, batch_size=500)
        data_import.row_count = len(items_to_create)
        data_import.save(update_fields=["row_count"])

    # Удаляем временный файл после успешного импорта
    filepath.unlink(missing_ok=True)

    return {
        "import_id": str(data_import.id),
        "status": "completed",
        "total_rows": total_rows,
        "imported_rows": len(items_to_create),
    }
