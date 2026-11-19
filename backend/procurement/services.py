
import uuid
import json
import logging

from pathlib import Path
from decimal import Decimal, InvalidOperation
from datetime import date, datetime

import pandas as pd

from django.conf import settings
from django.db import transaction

from .models import DataImport, ProcurementItem


logger = logging.getLogger(__name__)

TEMP_UPLOAD_DIR = Path(settings.MEDIA_ROOT) / "temp_uploads"

MODEL_FIELDS = {
    "nomenclature",
    "quantity",
    "total_amount",
    "destination",
    "purpose",
    "unit",
    "unit_price",
}

DECIMAL_FIELDS = {
    "quantity",
    "total_amount",
    "unit_price",
}

REQUIRED_FIELDS = {
    "nomenclature",
}


def get_temp_filepath(upload_id: str) -> Path:
    """Возвращает путь к временному Excel-файлу."""
    return TEMP_UPLOAD_DIR / f"{upload_id}.xlsx"


def get_temp_metadata_path(upload_id: str) -> Path:
    """Возвращает путь к JSON-файлу с метаданными загрузки."""
    return TEMP_UPLOAD_DIR / f"{upload_id}.json"


def normalize_value(value):
    """
    Преобразует значения Pandas и NumPy
    в обычные Python-значения, пригодные для JSON.
    """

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

    if hasattr(value, "item"):
        value = value.item()

    if isinstance(value, Decimal):
        return str(value)

    return value


def read_excel_sheet(
    filepath: Path,
    sheet_name: str | None = None,
):
    """
    Открывает Excel-файл, проверяет наличие листов
    и возвращает DataFrame выбранного листа.
    """

    excel_file = pd.ExcelFile(
        filepath,
        engine="openpyxl",
    )

    try:
        sheet_names = excel_file.sheet_names

        if not sheet_names:
            raise ValueError("В Excel-файле нет листов.")

        if sheet_name:
            if sheet_name not in sheet_names:
                raise ValueError(
                    f"Лист '{sheet_name}' не найден. "
                    f"Доступные листы: {', '.join(sheet_names)}"
                )

            target_sheet = sheet_name
        else:
            target_sheet = sheet_names[0]

        df = pd.read_excel(
            excel_file,
            sheet_name=target_sheet,
        )

        # Приводим названия столбцов к строкам.
        df.columns = df.columns.map(str)

        return sheet_names, target_sheet, df

    finally:
        excel_file.close()


def save_temp_file(uploaded_file) -> dict:
    """
    Сохраняет Excel во временную папку,
    считывает его структуру и формирует превью.
    """

    TEMP_UPLOAD_DIR.mkdir(
        parents=True,
        exist_ok=True,
    )

    upload_id = str(uuid.uuid4())

    filepath = get_temp_filepath(upload_id)
    metadata_path = get_temp_metadata_path(upload_id)

    try:
        # Сохраняем загруженный файл.
        with open(filepath, "wb") as f:
            for chunk in uploaded_file.chunks():
                f.write(chunk)

        # Проверяем, что файл действительно читается как Excel.
        sheet_names, target_sheet, df = read_excel_sheet(filepath)

        # Сохраняем исходное имя файла отдельно.
        with open(metadata_path, "w", encoding="utf-8") as f:
            json.dump(
                {
                    "filename": uploaded_file.name,
                },
                f,
                ensure_ascii=False,
            )

        columns = df.columns.tolist()

        preview = [
            {
                str(key): normalize_value(value)
                for key, value in row.items()
            }
            for row in df.head(20).to_dict(orient="records")
        ]

        return {
            "upload_id": upload_id,
            "filename": uploaded_file.name,
            "sheets": sheet_names,
            "columns": columns,
            "preview": preview,
        }

    except Exception:
        # Если загрузка или чтение не удались,
        # не оставляем мусор во временной папке.
        filepath.unlink(missing_ok=True)
        metadata_path.unlink(missing_ok=True)

        logger.exception(
            "Ошибка при сохранении временного Excel-файла"
        )

        raise


def get_preview(
    upload_id: str,
    sheet_name: str | None = None,
) -> dict:
    """
    Возвращает предварительный просмотр выбранного листа.
    """

    filepath = get_temp_filepath(upload_id)

    if not filepath.exists():
        raise FileNotFoundError(
            "Временный файл не найден."
        )

    sheet_names, target_sheet, df = read_excel_sheet(
        filepath,
        sheet_name,
    )

    preview = [
        {
            str(key): normalize_value(value)
            for key, value in row.items()
        }
        for row in df.head(20).to_dict(orient="records")
    ]

    return {
        "upload_id": upload_id,
        "sheets": sheet_names,
        "current_sheet": target_sheet,
        "columns": df.columns.tolist(),
        "total_rows": len(df),
        "preview": preview,
    }


def commit_import(
    upload_id: str,
    name: str,
    data_type: str,
    year: int | None,
    sheet_name: str | None,
    mapping: dict,
) -> dict:
    """
    Читает Excel, применяет сопоставление столбцов,
    проверяет данные и сохраняет их в PostgreSQL.
    """

    filepath = get_temp_filepath(upload_id)
    metadata_path = get_temp_metadata_path(upload_id)

    if not filepath.exists():
        raise FileNotFoundError(
            "Временный файл не найден."
        )

    # Читаем выбранный лист.
    sheet_names, target_sheet, df = read_excel_sheet(
        filepath,
        sheet_name,
    )

    if df.empty:
        raise ValueError(
            "Выбранный лист не содержит данных."
        )

    # Проверяем наличие исходных столбцов.
    missing_cols = set(mapping.keys()) - set(df.columns.tolist())

    if missing_cols:
        raise ValueError(
            "Столбцы не найдены в файле: "
            + ", ".join(sorted(missing_cols))
        )

    # Проверяем допустимые поля модели.
    invalid_fields = set(mapping.values()) - MODEL_FIELDS

    if invalid_fields:
        raise ValueError(
            "Недопустимые поля: "
            + ", ".join(sorted(invalid_fields))
        )

    # Запрещаем назначать несколько Excel-столбцов
    # одному и тому же полю модели.
    if len(mapping.values()) != len(set(mapping.values())):
        raise ValueError(
            "Несколько столбцов Excel сопоставлены одному полю системы."
        )

    # Проверяем обязательные поля.
    missing_fields = REQUIRED_FIELDS - set(mapping.values())

    if missing_fields:
        raise ValueError(
            "Не сопоставлены обязательные поля: "
            + ", ".join(sorted(missing_fields))
        )

    # Инвертируем mapping:
    # поле модели -> название столбца Excel.
    inverted_mapping = {
        model_field: excel_column
        for excel_column, model_field in mapping.items()
    }

    # Определяем несопоставленные столбцы.
    mapped_excel_cols = set(mapping.keys())

    extra_cols = [
        col
        for col in df.columns
        if col not in mapped_excel_cols
    ]

    # Читаем исходное имя файла.
    original_filename = filepath.name

    if metadata_path.exists():
        try:
            with open(metadata_path, "r", encoding="utf-8") as f:
                metadata = json.load(f)

            original_filename = metadata.get(
                "filename",
                filepath.name,
            )

        except (json.JSONDecodeError, OSError):
            logger.warning(
                "Не удалось прочитать метаданные файла %s",
                upload_id,
            )

    errors = []
    items_to_create = []

    # Создание импорта и всех его записей атомарно.
    with transaction.atomic():

        data_import = DataImport.objects.create(
            name=name,
            filename=original_filename,
            data_type=data_type,
            year=year,
            row_count=0,
        )

        for row_idx, row in df.iterrows():

            row_num = row_idx + 2

            item_data = {}
            row_has_error = False

            # Обрабатываем основные поля модели.
            for model_field in MODEL_FIELDS:

                if model_field not in inverted_mapping:
                    item_data[model_field] = (
                        None
                        if model_field in DECIMAL_FIELDS
                        else ""
                    )
                    continue

                excel_col = inverted_mapping[model_field]

                value = normalize_value(
                    row.get(excel_col)
                )

                # Проверка наименования.
                if model_field == "nomenclature":

                    if value is None or str(value).strip() == "":
                        errors.append({
                            "row": row_num,
                            "error": (
                                "Наименование не может быть пустым."
                            ),
                        })

                        row_has_error = True
                        break

                    value = str(value).strip()

                # Проверка числовых значений.
                if model_field in DECIMAL_FIELDS and value is not None:

                    try:
                        decimal_value = Decimal(str(value))

                        if not decimal_value.is_finite():
                            raise InvalidOperation

                        value = decimal_value

                    except (InvalidOperation, ValueError, TypeError):
                        errors.append({
                            "row": row_num,
                            "error": (
                                f"Некорректное числовое значение "
                                f"в поле '{model_field}': {value}"
                            ),
                        })

                        row_has_error = True
                        break

                item_data[model_field] = value

            # Если в строке есть ошибка,
            # не добавляем её в список на сохранение.
            if row_has_error:
                continue

            # Собираем дополнительные столбцы.
            extra = {}

            for col in extra_cols:

                value = normalize_value(
                    row.get(col)
                )

                if value is not None:
                    extra[str(col)] = value

            item_data["extra_fields"] = extra

            items_to_create.append(
                ProcurementItem(
                    data_import=data_import,
                    **item_data,
                )
            )

        # Если хотя бы одна строка некорректна,
        # отменяем весь импорт.
        if errors:
            raise ValueError({
                "message": "Ошибки валидации",
                "errors": errors,
            })

        # Массовая запись в базу.
        ProcurementItem.objects.bulk_create(
            items_to_create,
            batch_size=500,
        )

        # Обновляем количество записей.
        data_import.row_count = len(items_to_create)

        data_import.save(
            update_fields=["row_count"]
        )

    # Удаляем временные файлы только после успешного импорта.
    filepath.unlink(missing_ok=True)
    metadata_path.unlink(missing_ok=True)

    return {
        "import_id": str(data_import.id),
        "status": "completed",
        "total_rows": len(df),
        "imported_rows": len(items_to_create),
    }
