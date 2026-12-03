"""
Извлечение текста и данных из документов через Docling / PaddleOCR / LayoutLM.

Важная деталь: модели тяжёлые (сотни МБ — единицы ГБ) и медленно грузятся в память.
Поэтому каждая модель — синглтон на процесс (кэшируется в глобальной переменной):
загружается один раз при первом реальном запросе, а не при каждом вызове.
Это значит, что первый запрос после старта контейнера будет заметно медленнее
последующих — это ожидаемо, не баг.
"""
import logging
from pathlib import Path

logger = logging.getLogger(__name__)

TEXT_BASED_EXTENSIONS = {".pdf", ".docx", ".pptx", ".html", ".htm", ".md"}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".tiff", ".bmp", ".webp"}

_docling_converter = None
_paddle_ocr = None
_layoutlm_pipeline = None


def extract_content(file_path: str) -> dict:
    """
    Главная точка входа: выбирает стратегию по расширению файла и возвращает
    {"text": str, "tables": list[dict]}. Вызывается из DocumentViewSet.process.

    Таблицы извлекаются только для форматов, которые разбирает Docling.
    PaddleOCR (изображения) отдаёт лишь строки текста без структуры таблиц,
    поэтому для картинок tables всегда пустой.
    """
    path = Path(file_path)
    suffix = path.suffix.lower()

    if suffix in TEXT_BASED_EXTENSIONS:
        return _extract_with_docling(path)
    if suffix in IMAGE_EXTENSIONS:
        return {"text": _extract_with_paddleocr(path), "tables": []}
    raise ValueError(f"Неподдерживаемый формат файла: {suffix}")


def extract_text(file_path: str) -> str:
    """Только текст — оставлено для обратной совместимости."""
    return extract_content(file_path)["text"]


def _extract_with_docling(path: Path) -> dict:
    """
    Docling читает PDF/DOCX/PPTX/HTML и понимает СТРУКТУРУ документа —
    заголовки, таблицы, списки, а не просто "суп из текста", как обычный OCR.
    Для сканированных PDF Docling сам подключает OCR под капотом.
    Документ конвертируется один раз: из результата берём и markdown, и таблицы.
    """
    global _docling_converter
    if _docling_converter is None:
        logger.info("Загружаю Docling DocumentConverter (первый раз в этом процессе)...")
        from docling.document_converter import DocumentConverter

        _docling_converter = DocumentConverter()

    result = _docling_converter.convert(str(path))
    document = result.document
    return {
        "text": document.export_to_markdown(),
        "tables": _tables_from_docling(document),
    }


def _column_labels(df) -> list:
    """Подписи колонок: если у таблицы нет шапки, pandas отдаёт 0,1,2… — заменяем на «Колонка N»."""
    import pandas as pd

    if isinstance(df.columns, pd.RangeIndex):
        return [f"Колонка {i + 1}" for i in range(len(df.columns))]

    labels = []
    for i, column in enumerate(df.columns):
        if isinstance(column, tuple):  # MultiIndex: склеиваем уровни шапки
            label = " / ".join(str(part) for part in column if part not in ("", None))
        else:
            label = str(column)
        labels.append(label.strip() or f"Колонка {i + 1}")
    return labels


def _tables_from_docling(document) -> list:
    """
    Превращает таблицы Docling в простые JSON-совместимые словари:
    {"index", "page", "columns", "rows"}. Ячейки хранятся строками —
    так число "1 250,50" не теряет форматирование.
    """
    tables = []
    for table in getattr(document, "tables", []) or []:
        try:
            try:
                df = table.export_to_dataframe(doc=document)
            except TypeError:  # старые версии Docling не принимают аргумент doc
                df = table.export_to_dataframe()
            df = df.fillna("").astype(str)
        except Exception:
            logger.exception("Не удалось разобрать таблицу #%s, пропускаю её", len(tables))
            continue

        provenance = getattr(table, "prov", None)
        page = provenance[0].page_no if provenance else None

        tables.append(
            {
                "index": len(tables),
                "page": page,
                "columns": _column_labels(df),
                "rows": [list(row) for row in df.itertuples(index=False, name=None)],
            }
        )
    return tables


def _extract_with_paddleocr(path: Path) -> str:
    """
    Для отдельных изображений (сканы, фото документов, скриншоты) используем
    PaddleOCR напрямую — быстрее, чем прогонять их через полный конвейер Docling.
    """
    global _paddle_ocr
    if _paddle_ocr is None:
        logger.info("Загружаю PaddleOCR (первый раз в этом процессе)...")
        from paddleocr import PaddleOCR

        # lang='ru' — под русский текст. Для англоязычных документов поменяйте на 'en',
        # либо сделайте выбор языка параметром запроса, если нужны оба.
        _paddle_ocr = PaddleOCR(use_angle_cls=True, lang="ru")

    result = _paddle_ocr.ocr(str(path), cls=True)

    lines = []
    for page in result:
        if not page:
            continue
        for _box, (text, _confidence) in page:
            lines.append(text)
    return "\n".join(lines)


def ask_document(file_path: str, question: str) -> str:
    """
    Вопрос-ответ по документу с учётом расположения текста на странице
    (LayoutLM понимает не только слова, но и их позицию — важно для таблиц,
    форм, счетов). Пример вопроса: "Какая сумма к оплате?", "Дата документа?".

    Работает с изображениями и одностраничными PDF. Модель — готовая,
    предобученная (impira/layoutlm-document-qa), без дообучения на вашем домене;
    для специфичных форм точность стоит проверить и при необходимости дообучить.
    """
    global _layoutlm_pipeline
    if _layoutlm_pipeline is None:
        logger.info("Загружаю LayoutLM pipeline (первый раз в этом процессе)...")
        from transformers import pipeline

        _layoutlm_pipeline = pipeline(
            "document-question-answering",
            model="impira/layoutlm-document-qa",
        )

    result = _layoutlm_pipeline(str(file_path), question)
    return result[0]["answer"] if result else ""
