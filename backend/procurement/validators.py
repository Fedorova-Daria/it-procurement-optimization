
import os

ALLOWED_EXTENSIONS = (".xlsx",)
MAX_FILE_SIZE = 20 * 1024 * 1024


def validate_excel_file(uploaded_file):
    errors = []

    _, ext = os.path.splitext(uploaded_file.name)

    if ext.lower() not in ALLOWED_EXTENSIONS:
        errors.append(
            "Поддерживаются только файлы формата .xlsx."
        )

    if uploaded_file.size > MAX_FILE_SIZE:
        errors.append(
            "Размер файла не должен превышать 20 МБ."
        )

    if uploaded_file.size == 0:
        errors.append(
            "Загруженный файл пуст."
        )

    return errors
