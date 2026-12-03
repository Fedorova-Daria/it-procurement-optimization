import logging
import io
import os
import re
import zipfile

from django.http import HttpResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status, viewsets
from rest_framework.decorators import action, api_view
from rest_framework.response import Response

from . import exports, processing
from .models import Document
from .serializers import DocumentSerializer, TableInfoSerializer

logger = logging.getLogger(__name__)

EXPORT_FORMATS = ("xlsx", "csv")


@extend_schema(responses={200: OpenApiTypes.OBJECT})
@api_view(["GET"])
def health_check(request):
    """Простой эндпоинт, чтобы проверить, что backend вообще жив и достучался до БД."""
    return Response({"status": "ok"})


class DocumentViewSet(viewsets.ModelViewSet):
    """
    CRUD для документов + действия для обработки и выгрузки таблиц:
    - POST /api/documents/{id}/process/       — извлечь текст и таблицы (Docling/PaddleOCR)
    - POST /api/documents/{id}/ask/           — задать вопрос по документу (LayoutLM)
    - GET  /api/documents/{id}/tables/        — список таблиц, найденных в документе
    - GET  /api/documents/{id}/tables/export/ — скачать таблицы в Excel или CSV

    Обработка синхронная (запрос ждёт результата) — это осознанное упрощение
    на старте проекта. Как только обработка документов станет частым/долгим
    действием, этот же код почти без изменений переезжает в Celery-таску:
    вместо extract_content(...) внутри view будет process_document.delay(document.id),
    а сам view сразу вернёт 202 Accepted.

    Выгрузка таблиц Celery не требует: таблицы уже извлечены и лежат в БД
    (Document.tables), поэтому скачивание — быстрая операция без тяжёлых моделей.
    """

    queryset = Document.objects.all().order_by("-created_at")
    serializer_class = DocumentSerializer

    @staticmethod
    def _write_document_files(archive, document, prefix=""):
        """Добавляет оригинал и доступные результаты обработки в ZIP."""
        if not document.file or not document.file.storage.exists(document.file.name):
            return False
        original_name = os.path.basename(document.file.name)
        safe_stem = re.sub(r"[^\w.-]+", "_", os.path.splitext(original_name)[0]).strip("._") or f"document_{document.pk}"
        folder = f"{prefix}{safe_stem}_{document.pk}"
        with document.file.open("rb") as source:
            archive.writestr(f"{folder}/{original_name}", source.read())
        if document.extracted_text:
            archive.writestr(f"{folder}/extracted_text.txt", document.extracted_text)
        if document.status == "done" and document.tables:
            content, _, extension = exports.export_tables(document.tables, "xlsx")
            archive.writestr(f"{folder}/tables.{extension}", content)
        return True

    @staticmethod
    def _zip_response(archive_buffer, filename):
        response = HttpResponse(archive_buffer.getvalue(), content_type=exports.ZIP_CONTENT_TYPE)
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        response["X-Content-Type-Options"] = "nosniff"
        return response

    @action(detail=True, methods=["get"], url_path="download")
    def download(self, request, pk=None):
        """Скачать исходный файл и все сохранённые результаты обработки ZIP-архивом."""
        document = self.get_object()
        if not document.file or not document.file.storage.exists(document.file.name):
            return Response({"detail": "Исходный файл не найден на хранилище."}, status=status.HTTP_404_NOT_FOUND)
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
            self._write_document_files(archive, document)
        return self._zip_response(buffer, f"document_{document.pk}.zip")

    @action(detail=False, methods=["get"], url_path="download-all")
    def download_all(self, request):
        """Массовая выгрузка исходников и доступных результатов в ZIP."""
        buffer = io.BytesIO()
        added = 0
        with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
            for document in self.get_queryset():
                added += self._write_document_files(archive, document)
        if not added:
            return Response({"detail": "Нет файлов для выгрузки."}, status=status.HTTP_404_NOT_FOUND)
        return self._zip_response(buffer, "documents.zip")

    @action(detail=True, methods=["post"])
    def process(self, request, pk=None):
        document = self.get_object()
        document.status = "processing"
        document.save(update_fields=["status", "updated_at"])

        try:
            content = processing.extract_content(document.file.path)
        except Exception:
            logger.exception("Не удалось обработать документ #%s", document.pk)
            document.status = "error"
            document.save(update_fields=["status", "updated_at"])
            return Response(
                {"detail": "Не удалось обработать документ, подробности в логах backend"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        document.extracted_text = content["text"]
        document.tables = content["tables"]
        document.status = "done"
        document.save(update_fields=["extracted_text", "tables", "status", "updated_at"])
        return Response(self.get_serializer(document).data)

    @action(detail=True, methods=["post"])
    def ask(self, request, pk=None):
        document = self.get_object()
        question = request.data.get("question")
        if not question:
            return Response(
                {"detail": "Передайте поле 'question' в теле запроса"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            answer = processing.ask_document(document.file.path, question)
        except Exception:
            logger.exception("Не удалось ответить на вопрос по документу #%s", document.pk)
            return Response(
                {"detail": "Не удалось обработать вопрос, подробности в логах backend"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        return Response({"question": question, "answer": answer})

    # ------------------------------------------------------------------
    # Таблицы документа
    # ------------------------------------------------------------------

    @staticmethod
    def _tables_or_error(document):
        """Возвращает (tables, None) или (None, готовый Response с ошибкой)."""
        if document.status != "done":
            return None, Response(
                {"detail": "Документ ещё не обработан. Сначала вызовите POST /api/documents/{id}/process/."},
                status=status.HTTP_409_CONFLICT,
            )
        if not document.tables:
            return None, Response(
                {
                    "detail": (
                        "В документе не найдено таблиц. Если документ обработан до появления "
                        "выгрузки таблиц, запустите POST /api/documents/{id}/process/ ещё раз."
                    )
                },
                status=status.HTTP_404_NOT_FOUND,
            )
        if not isinstance(document.tables, list) or not all(isinstance(t, dict) for t in document.tables):
            logger.error("Некорректная структура Document.tables у документа #%s", document.pk)
            return None, Response(
                {"detail": "Некорректная структура данных таблиц. Повторите обработку документа."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return document.tables, None

    @extend_schema(responses=TableInfoSerializer(many=True))
    @action(detail=True, methods=["get"], url_path="tables", url_name="tables")
    def tables(self, request, pk=None):
        """Список таблиц документа: номер, страница, колонки и размер."""
        document = self.get_object()
        tables, error = self._tables_or_error(document)
        if error:
            return error

        info = []
        for position, table in enumerate(tables, start=1):
            columns = table.get("columns") or []
            rows = table.get("rows") or []
            info.append(
                {
                    "index": table.get("index", position - 1),
                    "page": table.get("page"),
                    "columns": columns if isinstance(columns, list) else [],
                    "n_rows": len(rows) if isinstance(rows, list) else 0,
                    "n_cols": len(columns) if isinstance(columns, list) else 0,
                }
            )
        return Response(info)

    @extend_schema(
        parameters=[
            OpenApiParameter(
                "file_format",
                OpenApiTypes.STR,
                enum=list(EXPORT_FORMATS),
                description=(
                    "xlsx (по умолчанию) — одна книга Excel, по листу на таблицу. "
                    "csv — одна таблица как .csv; несколько таблиц — zip с файлами .csv."
                ),
            ),
            OpenApiParameter(
                "table",
                OpenApiTypes.INT,
                description="Номер таблицы (с 0) из /tables/. Без параметра выгружаются все таблицы.",
            ),
        ],
        responses={200: OpenApiTypes.BINARY},
    )
    @action(detail=True, methods=["get"], url_path="tables/export", url_name="tables-export")
    def tables_export(self, request, pk=None):
        """
        Скачать таблицы документа в Excel (.xlsx) или CSV.

        Параметр называется file_format, а не format: format в DRF зарезервирован
        под выбор рендерера ответа и дал бы 404.
        """
        document = self.get_object()

        file_format = request.query_params.get("file_format", "xlsx").lower()
        if file_format not in EXPORT_FORMATS:
            return Response(
                {"detail": f"file_format должен быть одним из: {', '.join(EXPORT_FORMATS)}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        tables, error = self._tables_or_error(document)
        if error:
            return error

        table_param = request.query_params.get("table")
        selected_number = None
        if table_param is not None:
            try:
                selected_number = int(table_param)
            except ValueError:
                return Response(
                    {"detail": "table должен быть целым числом (номер таблицы с 0)"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            tables = [t for t in tables if t.get("index") == selected_number]
            if not tables:
                return Response(
                    {"detail": f"Таблица с номером {selected_number} не найдена"},
                    status=status.HTTP_404_NOT_FOUND,
                )

        content, content_type, extension = exports.export_tables(tables, file_format)

        name = f"document_{document.pk}_tables"
        if selected_number is not None:
            name = f"document_{document.pk}_table_{selected_number}"

        logger.info(
            "Выгрузка таблиц документа #%s: формат=%s, таблиц=%s, пользователь=%s",
            document.pk,
            file_format,
            len(tables),
            getattr(request.user, "pk", None) or "anonymous",
        )

        response = HttpResponse(content, content_type=content_type)
        response["Content-Disposition"] = f'attachment; filename="{name}.{extension}"'
        response["X-Content-Type-Options"] = "nosniff"
        return response
