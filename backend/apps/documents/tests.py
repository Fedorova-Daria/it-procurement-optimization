import csv
import io
import zipfile
from datetime import timedelta
from unittest.mock import patch

import openpyxl
from django.test import SimpleTestCase
from rest_framework.test import APITestCase

from . import exports
from .models import Document

TABLES = [
    {
        "index": 0,
        "page": 2,
        "columns": ["Наименование", "Кол-во", "Цена"],
        "rows": [
            ["Ноутбук Lenovo", "50", "-1 250,50"],
            ["=SUM(A1:A2)", "+7 (912) 000", "@cmd"],
        ],
    },
    {
        "index": 1,
        "page": None,
        "columns": ["Колонка 1", "Колонка 2"],
        "rows": [["a", "b"]],
    },
]


class ExportsUnitTests(SimpleTestCase):
    def test_clean_text_removes_control_chars_and_truncates(self):
        self.assertEqual(exports.clean_text("a\x00b"), "ab")
        self.assertEqual(exports.clean_text(None), "")
        long_text = exports.clean_text("x" * 40_000)
        self.assertEqual(len(long_text), exports.EXCEL_CELL_LIMIT)

    def test_csv_safe_escapes_formulas_but_keeps_numbers(self):
        self.assertEqual(exports.csv_safe("=1+1"), "'=1+1")
        self.assertEqual(exports.csv_safe("@cmd"), "'@cmd")
        self.assertEqual(exports.csv_safe("+7 (912) 000"), "'+7 (912) 000")
        self.assertEqual(exports.csv_safe("-5"), "-5")
        self.assertEqual(exports.csv_safe("-1 250,50"), "-1 250,50")
        self.assertEqual(exports.csv_safe("обычный текст"), "обычный текст")

    def test_csv_safe_escapes_formula_after_newline(self):
        self.assertEqual(exports.csv_safe("\n=1+1"), "'\n=1+1")

    def test_malformed_table_does_not_crash_export(self):
        table = {"columns": "не список", "rows": [None, "ячейка", ["нормальная"]]}
        data, _, _ = exports.export_tables([table], "csv")
        self.assertIn("нормальная".encode(), data)

    def test_csv_zip_avoids_duplicate_filenames(self):
        data, _, _ = exports.export_tables(
            [
                {"index": 0, "columns": ["a"], "rows": [["1"]]},
                {"index": 0, "columns": ["b"], "rows": [["2"]]},
            ],
            "csv",
        )
        self.assertEqual(sorted(zipfile.ZipFile(io.BytesIO(data)).namelist()), ["table_1.csv", "table_1_2.csv"])

    def test_xlsx_formula_text_is_stored_as_string(self):
        data, _, _ = exports.export_tables(TABLES, "xlsx")
        sheet = openpyxl.load_workbook(io.BytesIO(data)).worksheets[0]
        self.assertEqual(sheet["A3"].value, "=SUM(A1:A2)")
        self.assertEqual(sheet["A3"].data_type, "s")

    def test_unknown_format_raises(self):
        with self.assertRaises(ValueError):
            exports.export_tables(TABLES, "pdf")

    def test_empty_xlsx_still_opens(self):
        data, _, _ = exports.export_tables([], "xlsx")
        self.assertEqual(openpyxl.load_workbook(io.BytesIO(data)).sheetnames, ["Пусто"])


class DocumentTablesApiTests(APITestCase):
    def setUp(self):
        # Файл физически не нужен: выгрузка читает только Document.tables из БД.
        self.document = Document.objects.create(file="documents/test.pdf", status="done", tables=TABLES)
        self.base = f"/api/documents/{self.document.pk}/tables/"

    def test_tables_list(self):
        response = self.client.get(self.base)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 2)
        self.assertEqual(response.data[0]["n_rows"], 2)
        self.assertEqual(response.data[0]["n_cols"], 3)
        self.assertEqual(response.data[0]["page"], 2)

    def test_export_defaults_to_xlsx_with_sheet_per_table(self):
        response = self.client.get(self.base + "export/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], exports.XLSX_CONTENT_TYPE)
        self.assertIn(f"document_{self.document.pk}_tables.xlsx", response["Content-Disposition"])

        workbook = openpyxl.load_workbook(io.BytesIO(response.content))
        self.assertEqual(workbook.sheetnames, ["Таблица 1 (стр. 2)", "Таблица 2"])
        first = workbook.worksheets[0]
        self.assertEqual([c.value for c in first[1]], ["Наименование", "Кол-во", "Цена"])
        self.assertEqual([c.value for c in first[2]], ["Ноутбук Lenovo", "50", "-1 250,50"])

    def test_export_single_table_xlsx(self):
        response = self.client.get(self.base + "export/", {"file_format": "xlsx", "table": 1})
        self.assertEqual(response.status_code, 200)
        workbook = openpyxl.load_workbook(io.BytesIO(response.content))
        self.assertEqual(workbook.sheetnames, ["Таблица 2"])
        self.assertIn("_table_1.xlsx", response["Content-Disposition"])

    def test_export_single_table_csv(self):
        response = self.client.get(self.base + "export/", {"file_format": "csv", "table": 0})
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.content.startswith(b"\xef\xbb\xbf"))  # BOM для Excel
        self.assertIn(".csv", response["Content-Disposition"])

        rows = list(csv.reader(io.StringIO(response.content.decode("utf-8-sig")), delimiter=";"))
        self.assertEqual(rows[0], ["Наименование", "Кол-во", "Цена"])
        self.assertEqual(rows[1], ["Ноутбук Lenovo", "50", "-1 250,50"])
        # защита от формульной инъекции
        self.assertEqual(rows[2], ["'=SUM(A1:A2)", "'+7 (912) 000", "'@cmd"])

    def test_export_all_tables_csv_is_zip(self):
        response = self.client.get(self.base + "export/", {"file_format": "csv"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], exports.ZIP_CONTENT_TYPE)
        archive = zipfile.ZipFile(io.BytesIO(response.content))
        self.assertEqual(sorted(archive.namelist()), ["table_1.csv", "table_2.csv"])

    def test_invalid_file_format_returns_400(self):
        response = self.client.get(self.base + "export/", {"file_format": "pdf"})
        self.assertEqual(response.status_code, 400)

    def test_invalid_table_param_returns_400(self):
        response = self.client.get(self.base + "export/", {"table": "abc"})
        self.assertEqual(response.status_code, 400)

    def test_unknown_table_returns_404(self):
        response = self.client.get(self.base + "export/", {"table": 99})
        self.assertEqual(response.status_code, 404)

    def test_not_processed_document_returns_409(self):
        document = Document.objects.create(file="documents/new.pdf", status="uploaded")
        for suffix in ("", "export/"):
            response = self.client.get(f"/api/documents/{document.pk}/tables/{suffix}")
            self.assertEqual(response.status_code, 409)

    def test_document_without_tables_returns_404(self):
        document = Document.objects.create(file="documents/empty.pdf", status="done", tables=[])
        for suffix in ("", "export/"):
            response = self.client.get(f"/api/documents/{document.pk}/tables/{suffix}")
            self.assertEqual(response.status_code, 404)

    def test_process_saves_tables(self):
        document = Document.objects.create(file="documents/fresh.pdf")
        fake_content = {"text": "# Текст", "tables": TABLES}
        with patch("apps.documents.views.processing.extract_content", return_value=fake_content):
            response = self.client.post(f"/api/documents/{document.pk}/process/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["tables_count"], 2)
        document.refresh_from_db()
        self.assertEqual(document.status, "done")
        self.assertEqual(document.tables, TABLES)

    def test_process_updates_updated_at(self):
        document = Document.objects.create(file="documents/fresh2.pdf")
        before = document.updated_at
        # На Windows часы могут иметь грубый разрешающий интервал, поэтому
        # фиксируем время явно — иначе тест нестабилен.
        with patch("django.utils.timezone.now", return_value=before + timedelta(seconds=10)):
            with patch(
                "apps.documents.views.processing.extract_content",
                return_value={"text": "# Текст", "tables": TABLES},
            ):
                self.client.post(f"/api/documents/{document.pk}/process/")
        document.refresh_from_db()
        self.assertEqual(document.updated_at, before + timedelta(seconds=10))

    def test_export_has_nosniff_header(self):
        response = self.client.get(self.base + "export/")
        self.assertEqual(response["X-Content-Type-Options"], "nosniff")

    def test_malformed_tables_return_error_instead_of_500_traceback(self):
        document = Document.objects.create(file="documents/broken.pdf", status="done", tables=["bad"])
        for suffix in ("", "export/"):
            with self.subTest(suffix=suffix):
                response = self.client.get(f"/api/documents/{document.pk}/tables/{suffix}")
                self.assertEqual(response.status_code, 500)
                self.assertIn("detail", response.data)
