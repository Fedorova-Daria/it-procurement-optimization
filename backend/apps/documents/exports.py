"""
Выгрузка таблиц, извлечённых из документов, в Excel (.xlsx) и CSV.

Формат таблицы (то, что лежит в Document.tables и что принимают функции ниже):

    {"index": 0, "page": 3, "columns": ["Наименование", "Кол-во"], "rows": [["Ноутбук", "50"], ...]}

Модуль не зависит от Django — только openpyxl и стандартная библиотека,
поэтому его легко тестировать отдельно.
"""
import csv
import io
import re
import zipfile

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
CSV_CONTENT_TYPE = "text/csv; charset=utf-8"
ZIP_CONTENT_TYPE = "application/zip"

# Excel не принимает в одной ячейке больше 32 767 символов.
EXCEL_CELL_LIMIT = 32_767
MAX_COLUMN_WIDTH = 60
MIN_COLUMN_WIDTH = 8

# ';' — разделитель, который русская локаль Excel понимает при двойном клике по файлу.
CSV_DELIMITER = ";"

# Управляющие символы (часто появляются после OCR) openpyxl не может записать в xlsx.
_ILLEGAL_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")
# Число вроде "-1 250,50" или "+5%" — это не формула, экранировать его не нужно.
_NUMBER_LIKE = re.compile(r"^[+-]?\s?[\d\s.,]+%?$")
_INVALID_SHEET_CHARS = re.compile(r"[\[\]:*?/\\]")


def clean_text(value) -> str:
    """Приводит значение к строке, пригодной для ячейки: без мусорных символов и в пределах лимита Excel."""
    if value is None:
        return ""
    text = _ILLEGAL_CHARS.sub("", str(value))
    if len(text) > EXCEL_CELL_LIMIT:
        text = text[: EXCEL_CELL_LIMIT - 1] + "…"
    return text


def csv_safe(text: str) -> str:
    """
    Защита от формульной инъекции для CSV: Excel выполнит ячейку, начинающуюся
    с = + - @ (в том числе после перевода строки или табуляции) как формулу.
    Ставим перед такой ячейкой апостроф. Обычные числа со знаком (-5, +10%)
    не трогаем.
    """
    if text.startswith(("=", "@", "\t", "\r", "\n")):
        return "'" + text
    if text.startswith(("+", "-")) and not _NUMBER_LIKE.match(text):
        return "'" + text
    return text


def _normalized(table: dict):
    """Возвращает (columns, rows) с одинаковой длиной всех строк."""
    columns = table.get("columns") or []
    rows = table.get("rows") or []
    # JSON в БД мог быть написан вручную через админку — не падаем на нём.
    if not isinstance(columns, (list, tuple)):
        columns = []
    if not isinstance(rows, (list, tuple)):
        rows = []

    columns = [clean_text(c) for c in columns]
    rows = [
        [clean_text(c) for c in row] if isinstance(row, (list, tuple)) else [clean_text(row)]
        for row in rows
    ]
    width = max([len(columns)] + [len(r) for r in rows] + [0])
    columns += [""] * (width - len(columns))
    rows = [r + [""] * (width - len(r)) for r in rows]
    return columns, rows


def _sheet_title(table: dict, used: set, position: int = 1) -> str:
    raw_index = table.get("index")
    number = (raw_index if isinstance(raw_index, int) else position - 1) + 1
    title = f"Таблица {number}"
    if table.get("page"):
        title += f" (стр. {table['page']})"
    title = _INVALID_SHEET_CHARS.sub("", title)[:31]
    base, n = title, 2
    while title.lower() in used:
        suffix = f" {n}"
        title = base[: 31 - len(suffix)] + suffix
        n += 1
    used.add(title.lower())
    return title


def _write_cell(ws, row: int, col: int, text: str):
    cell = ws.cell(row=row, column=col)
    cell.value = text
    # openpyxl считает строку, начинающуюся с "=", формулой. Явно фиксируем тип "строка":
    # в xlsx инъекции при этом нет, а апострофа в ячейке не будет.
    cell.data_type = "s"
    return cell


def build_xlsx(tables: list) -> bytes:
    """Одна книга Excel, каждая таблица на отдельном листе."""
    workbook = Workbook()
    workbook.remove(workbook.active)
    used_titles: set = set()

    header_font = Font(bold=True)
    header_fill = PatternFill("solid", start_color="E7E6E6")

    for position, table in enumerate(tables, start=1):
        sheet = workbook.create_sheet(_sheet_title(table, used_titles, position))
        columns, rows = _normalized(table)
        widths = [MIN_COLUMN_WIDTH] * len(columns)

        for col, text in enumerate(columns, start=1):
            cell = _write_cell(sheet, 1, col, text)
            cell.font = header_font
            cell.fill = header_fill
            cell.alignment = Alignment(vertical="top", wrap_text=True)
            widths[col - 1] = max(widths[col - 1], min(len(text) + 2, MAX_COLUMN_WIDTH))

        for row_number, row in enumerate(rows, start=2):
            for col, text in enumerate(row, start=1):
                _write_cell(sheet, row_number, col, text)
                longest_line = max((len(line) for line in text.split("\n")), default=0)
                widths[col - 1] = max(widths[col - 1], min(longest_line + 2, MAX_COLUMN_WIDTH))

        for col, width in enumerate(widths, start=1):
            sheet.column_dimensions[get_column_letter(col)].width = width
        sheet.freeze_panes = "A2"

    if not workbook.sheetnames:
        workbook.create_sheet("Пусто")

    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def build_csv(table: dict) -> bytes:
    """CSV одной таблицы: UTF-8 с BOM (чтобы Excel не ломал кириллицу), разделитель ';'."""
    columns, rows = _normalized(table)
    buffer = io.StringIO(newline="")
    writer = csv.writer(buffer, delimiter=CSV_DELIMITER, lineterminator="\r\n")
    writer.writerow([csv_safe(c) for c in columns])
    for row in rows:
        writer.writerow([csv_safe(c) for c in row])
    return buffer.getvalue().encode("utf-8-sig")


def build_csv_zip(tables: list) -> bytes:
    """Несколько таблиц в CSV: по файлу table_N.csv на таблицу, всё в одном zip."""
    buffer = io.BytesIO()
    used_names: set = set()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for position, table in enumerate(tables, start=1):
            raw_index = table.get("index")
            index = raw_index if isinstance(raw_index, int) else position - 1
            name = f"table_{index + 1}.csv"
            base, n = name.removesuffix(".csv"), 2
            while name in used_names:
                name = f"{base}_{n}.csv"
                n += 1
            used_names.add(name)
            archive.writestr(name, build_csv(table))
    return buffer.getvalue()


def export_tables(tables: list, file_format: str):
    """
    Главная точка входа. Возвращает (содержимое, content_type, расширение файла).

    xlsx — все переданные таблицы в одной книге, по листу на таблицу.
    csv  — одна таблица отдаётся как .csv, несколько — как .zip с набором .csv.
    """
    tables = [table for table in tables if isinstance(table, dict)]

    if file_format == "xlsx":
        return build_xlsx(tables), XLSX_CONTENT_TYPE, "xlsx"
    if file_format == "csv":
        if len(tables) == 1:
            return build_csv(tables[0]), CSV_CONTENT_TYPE, "csv"
        return build_csv_zip(tables), ZIP_CONTENT_TYPE, "zip"
    raise ValueError(f"Неподдерживаемый формат выгрузки: {file_format}")
