import logging
import csv
import io
import re
import zipfile
from django.contrib.auth import authenticate, login, get_user_model
from django.contrib.auth.models import Group
from django.views.decorators.csrf import ensure_csrf_cookie
from openpyxl import Workbook
from django.http import HttpResponse

from django.db import connection
from rest_framework import status
from rest_framework.decorators import api_view, parser_classes
from rest_framework.parsers import MultiPartParser
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from django.db.models import Q
from django.shortcuts import get_object_or_404

from drf_spectacular.utils import extend_schema
from drf_spectacular.openapi import OpenApiTypes

from .analytics import build_dashboard
from .analytics_serializers import AnalyticsQuerySerializer, AnalyticsResponseSerializer
from .models import DataImport, ProcurementItem
from .models import AccountProfile
from .serializers import (
    DataImportListSerializer,
    ProcurementItemSerializer,
    ProcurementItemUpdateSerializer,
    CommitRequestSerializer,
    UploadResponseSerializer,
    DataImportUpdateSerializer,
)
from .services import save_temp_file, get_preview, commit_import
from .validators import validate_excel_file

logger = logging.getLogger(__name__)

ROLE_NAMES = ("Сотрудник", "Координатор", "Администратор")


def _account_role(user):
    roles = set(user.groups.values_list("name", flat=True))
    return next((role for role in reversed(ROLE_NAMES) if role in roles), "Сотрудник")


def _require_manager(request):
    if not request.user.is_authenticated or _account_role(request.user) not in {"Координатор", "Администратор"}:
        return Response({"detail": "Недостаточно прав."}, status=403)
    return None


@api_view(["GET", "POST", "PATCH"])
def accounts_api(request):
    denied = _require_manager(request)
    if denied:
        return denied
    User = get_user_model()
    if request.method == "GET":
        data = []
        for user in User.objects.prefetch_related("groups").all().order_by("username"):
            try: phone = user.account_profile.phone
            except AccountProfile.DoesNotExist: phone = ""
            role = _account_role(user)
            if _account_role(request.user) == "Координатор" and role != "Сотрудник":
                continue
            data.append({"id": user.id, "login": user.username, "phone": phone, "role": role, "active": user.is_active})
        return Response(data)
    if request.method == "POST":
        actor_role = _account_role(request.user)
        role = "Сотрудник" if actor_role == "Координатор" else request.data.get("role")
        login_name = request.data.get("login") or {"Сотрудник":"str", "Координатор":"cord", "Администратор":"admin"}.get(role)
        if role not in ROLE_NAMES or (role != "Сотрудник" and actor_role != "Администратор"):
            return Response({"detail":"Недопустимая роль."}, status=400)
        password = request.data.get("password", "")
        phone = request.data.get("phone", "")
        if phone and not re.fullmatch(r"\+?\d+", phone):
            return Response({"detail": "Телефон может содержать только цифры и необязательный + в начале."}, status=400)
        if len(password) < 8:
            return Response({"detail":"Задайте пароль длиной не менее 8 символов."}, status=400)
        if User.objects.filter(username=login_name).exists():
            return Response({"detail":"Такой логин уже существует."}, status=400)
        user = User.objects.create_user(username=login_name, password=password, is_active=True)
        user.groups.add(Group.objects.get(name=role))
        AccountProfile.objects.create(user=user, phone=phone)
        return Response({"id":user.id,"login":user.username,"role":role,"active":user.is_active}, status=201)
    target = get_object_or_404(User, pk=request.data.get("id"))
    role = _account_role(target)
    actor_role = _account_role(request.user)
    if (actor_role == "Координатор" and role != "Сотрудник") or (actor_role != "Администратор" and role == "Администратор"):
        return Response({"detail":"Недостаточно прав для этого аккаунта."}, status=403)
    if "active" in request.data:
        if target.pk == request.user.pk and not bool(request.data["active"]):
            return Response({"detail": "Нельзя отключить собственный аккаунт администратора."}, status=400)
        target.is_active = bool(request.data["active"])
    requested_role = request.data.get("role")
    if requested_role is not None:
        if actor_role != "Администратор" or requested_role not in ROLE_NAMES:
            return Response({"detail": "Только администратор может назначать роли."}, status=403)
        role = requested_role
    if request.data.get("password"):
        if len(request.data["password"]) < 8: return Response({"detail":"Пароль должен содержать минимум 8 символов."}, status=400)
        target.set_password(request.data["password"])
    target.save()
    if requested_role is not None:
        target.groups.set([Group.objects.get(name=requested_role)])
    profile, _ = AccountProfile.objects.get_or_create(user=target)
    if "phone" in request.data:
        if request.data["phone"] and not re.fullmatch(r"\+?\d+", request.data["phone"]):
            return Response({"detail": "Телефон может содержать только цифры и необязательный + в начале."}, status=400)
        profile.phone = request.data["phone"]
        profile.save()
    return Response({"id":target.id,"login":target.username,"phone":profile.phone,"role":role,"active":target.is_active})


@api_view(["POST"])
def login_view(request):
    username = request.data.get("username", "")
    password = request.data.get("password", "")
    user = authenticate(request, username=username, password=password)
    if user is None:
        return Response({"detail": "Неверный логин или пароль."}, status=status.HTTP_400_BAD_REQUEST)
    login(request, user)
    request.session.set_expiry(300)
    return Response({"username": user.get_username(), "roles": list(user.groups.values_list("name", flat=True))})


@api_view(["GET"])
def current_user_view(request):
    if not request.user.is_authenticated:
        return Response({"detail": "Не выполнен вход."}, status=401)
    request.session.set_expiry(300)
    return Response({"username": request.user.get_username(), "roles": list(request.user.groups.values_list("name", flat=True))})


@ensure_csrf_cookie
@api_view(["GET"])
def csrf_token_view(request):
    return Response({"detail": "CSRF cookie set"})


# ─── Health ─────────────────────────────────────────────────────────────────

@api_view(["GET"])
def health_check(request):
    """GET /health/ — проверка живости backend и доступности БД."""
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
    except Exception:
        logger.exception("Health check: БД недоступна")
        return Response(
            {"status": "error", "database": "unavailable"},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    return Response({"status": "ok", "database": "ok"})


# ─── 4.1. Загрузка ──────────────────────────────────────────────────────────

@extend_schema(
    request={
        "multipart/form-data": {
            "type": "object",
            "properties": {"file": {"type": "string", "format": "binary"}},
            "required": ["file"],
        }
    },
    responses={
        201: UploadResponseSerializer,
        400: OpenApiTypes.OBJECT,
        422: OpenApiTypes.OBJECT,
    },
)
@api_view(["POST"])
@parser_classes([MultiPartParser])
def upload_excel(request):
    """POST /api/imports/upload/ — загрузить Excel/CSV-файл."""
    file = request.FILES.get("file")

    if not file:
        return Response(
            {"error": "Файл не передан. Используйте поле 'file'."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    errors = validate_excel_file(file)
    if errors:
        return Response(
            {"errors": errors},
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        result = save_temp_file(file)
    except Exception:
        logger.exception("Ошибка загрузки Excel")
        return Response(
            {"error": "Не удалось обработать Excel-файл."},
            status=status.HTTP_422_UNPROCESSABLE_ENTITY,
        )

    return Response(result, status=status.HTTP_201_CREATED)


# ─── 4.2. Превью ────────────────────────────────────────────────────────────

@api_view(["GET"])
def preview_upload(request, upload_id):
    """GET /api/imports/{upload_id}/preview/ — предварительный просмотр."""
    sheet_name = request.query_params.get("sheet")

    try:
        result = get_preview(str(upload_id), sheet_name)
    except FileNotFoundError:
        return Response(
            {"error": "Временный файл не найден."},
            status=status.HTTP_404_NOT_FOUND,
        )
    except ValueError as e:
        return Response(
            {"error": str(e)},
            status=status.HTTP_422_UNPROCESSABLE_ENTITY,
        )
    except Exception:
        logger.exception("Ошибка предварительного просмотра Excel")
        return Response(
            {"error": "Не удалось прочитать выбранный лист."},
            status=status.HTTP_422_UNPROCESSABLE_ENTITY,
        )

    return Response(result)


# ─── 4.3. Подтверждение импорта ─────────────────────────────────────────────

@api_view(["POST"])
def commit_upload(request, upload_id):
    """POST /api/imports/{upload_id}/commit/ — подтвердить и сохранить."""
    serializer = CommitRequestSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    data = serializer.validated_data

    try:
        result = commit_import(
            upload_id=str(upload_id),
            name=data["name"],
            data_type=data["data_type"],
            year=data.get("year"),
            sheet_name=data.get("sheet_name"),
            mapping=data["mapping"],
        )
    except FileNotFoundError:
        return Response(
            {"error": "Временный файл не найден."},
            status=status.HTTP_404_NOT_FOUND,
        )
    except ValueError as e:
        # services.commit_import бросает ValueError({"message":..., "errors":[...]})
        error_data = e.args[0] if e.args else str(e)
        if isinstance(error_data, dict):
            return Response(error_data, status=status.HTTP_422_UNPROCESSABLE_ENTITY)
        return Response(
            {"error": str(error_data)},
            status=status.HTTP_422_UNPROCESSABLE_ENTITY,
        )
    except Exception:
        logger.exception("Ошибка импорта закупочных данных")
        return Response(
            {"error": "Не удалось выполнить импорт данных."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    return Response(result, status=status.HTTP_201_CREATED)


# ─── 4.4. Список импортов ───────────────────────────────────────────────────

@api_view(["GET"])
def list_imports(request):
    """GET /api/imports/ — список загруженных таблиц."""
    data_type = request.query_params.get("data_type")
    year = request.query_params.get("year")

    queryset = DataImport.objects.all()
    if data_type:
        queryset = queryset.filter(data_type=data_type)
    if year:
        queryset = queryset.filter(year=year)

    serializer = DataImportListSerializer(queryset, many=True)
    return Response({"results": serializer.data})


def _make_import_export(data_import, file_format="xlsx"):
    """Собирает актуальные (включая отредактированные) строки импорта."""
    rows = list(data_import.items.all().values(
        "nomenclature", "quantity", "unit", "unit_price", "total_amount",
        "destination", "purpose", "extra_fields",
    ))
    headers = ["Номенклатура", "Количество", "Ед. изм.", "Цена за ед.", "Сумма", "Подразделение", "Назначение"]
    extras = sorted({key for row in rows for key in (row["extra_fields"] or {})})
    headers += extras
    matrix = [[row["nomenclature"], row["quantity"], row["unit"], row["unit_price"], row["total_amount"], row["destination"], row["purpose"]] + [(row["extra_fields"] or {}).get(k, "") for k in extras] for row in rows]
    buffer = io.BytesIO()
    if file_format == "csv":
        text = io.StringIO(newline="")
        writer = csv.writer(text, delimiter=";", lineterminator="\r\n")
        writer.writerow(headers)
        writer.writerows(matrix)
        return text.getvalue().encode("utf-8-sig"), "text/csv; charset=utf-8", "csv"
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Данные"
    sheet.append(headers)
    for row in matrix:
        sheet.append(row)
    workbook.save(buffer)
    return buffer.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx"


def _safe_export_name(value):
    return re.sub(r"[^\w.-]+", "_", value, flags=re.UNICODE).strip("._") or "table"


@api_view(["GET"])
def export_import(request, import_id):
    data_import = get_object_or_404(DataImport, pk=import_id)
    # `format` зарезервирован DRF для content negotiation и приводит к 404
    # при format=xlsx/csv, поэтому используем отдельный параметр.
    file_format = request.query_params.get("file_format", "xlsx").lower()
    if file_format not in {"xlsx", "csv", "zip"}:
        return Response({"error": "file_format должен быть xlsx, csv или zip"}, status=400)
    name = _safe_export_name(data_import.name)
    if file_format != "zip":
        content, content_type, extension = _make_import_export(data_import, file_format)
        response = HttpResponse(content, content_type=content_type)
        response["Content-Disposition"] = f'attachment; filename="{name}.{extension}"'
        return response
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        content, _, ext = _make_import_export(data_import)
        archive.writestr(f"{name}/data.{ext}", content)
        if data_import.source_file:
            with data_import.source_file.open("rb") as source:
                archive.writestr(f"{name}/source_{_safe_export_name(data_import.filename)}", source.read())
    response = HttpResponse(buffer.getvalue(), content_type="application/zip")
    response["Content-Disposition"] = f'attachment; filename="{name}.zip"'
    return response


@api_view(["GET"])
def export_all_imports(request):
    imports = DataImport.objects.prefetch_related("items").all()
    if not imports.exists():
        return Response({"error": "Нет таблиц для выгрузки."}, status=404)
    buffer = io.BytesIO()
    used = set()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for data_import in imports:
            base = _safe_export_name(data_import.name)
            folder = f"{base}_{str(data_import.id)[:8]}"
            content, _, ext = _make_import_export(data_import)
            archive.writestr(f"{folder}/data.{ext}", content)
            if data_import.source_file:
                with data_import.source_file.open("rb") as source:
                    archive.writestr(f"{folder}/source_{_safe_export_name(data_import.filename)}", source.read())
    response = HttpResponse(buffer.getvalue(), content_type="application/zip")
    response["Content-Disposition"] = 'attachment; filename="all_tables.zip"'
    return response


# ─── 4.5. Содержимое таблицы ────────────────────────────────────────────────

class ItemsPagination(PageNumberPagination):
    page_size = 50
    page_size_query_param = "page_size"
    max_page_size = 500


@api_view(["GET"])
def list_import_items(request, import_id):
    """GET /api/imports/{id}/items/ — содержимое таблицы."""
    try:
        data_import = DataImport.objects.get(id=import_id)
    except DataImport.DoesNotExist:
        return Response(
            {"error": "Таблица не найдена."},
            status=status.HTTP_404_NOT_FOUND,
        )

    paginator = ItemsPagination()
    search = request.query_params.get("search", "").strip()

    items = data_import.items.all()

    if search:
        items = items.filter(
            Q(nomenclature__icontains=search)
            | Q(destination__icontains=search)
            | Q(purpose__icontains=search)
            | Q(unit__icontains=search)
        )
    page = paginator.paginate_queryset(items, request)

    serializer = ProcurementItemSerializer(page, many=True)
    response_data = paginator.get_paginated_response(serializer.data).data
    response_data["import_id"] = str(data_import.id)
    return Response(response_data)

# ─── 4.6. PATCH + DELETE записи ─────────────────────────────────────────────

@api_view(["PATCH", "DELETE"])
def update_item(request, item_id):
    """PATCH/DELETE /api/items/{id}/ — изменить или удалить запись."""
    try:
        item = ProcurementItem.objects.select_related("data_import").get(id=item_id)
    except ProcurementItem.DoesNotExist:
        return Response(
            {"error": "Запись не найдена."},
            status=status.HTTP_404_NOT_FOUND,
        )

    if request.method == "DELETE":
        data_import = item.data_import
        item.delete()
        data_import.row_count = data_import.items.count()
        data_import.save(update_fields=["row_count"])
        return Response(status=status.HTTP_204_NO_CONTENT)

    serializer = ProcurementItemUpdateSerializer(
        item, data=request.data, partial=True,
    )
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    serializer.save()
    return Response(ProcurementItemSerializer(item).data)


# ─── 4.7. Удаление всей таблицы ─────────────────────────────────────────────


@api_view(["PATCH", "DELETE"])
def import_detail(request, import_id):
    """
    PATCH /api/imports/{id}/ — редактирование импорта.
    DELETE /api/imports/{id}/ — удаление импорта.
    """

    data_import = get_object_or_404(
        DataImport,
        pk=import_id,
    )

    # Удаление импорта
    if request.method == "DELETE":
        data_import.delete()

        return Response(
            status=status.HTTP_204_NO_CONTENT
        )

    # Редактирование импорта
    serializer = DataImportUpdateSerializer(
        data_import,
        data=request.data,
        partial=True,
    )

    serializer.is_valid(raise_exception=True)
    serializer.save()

    return Response(
        DataImportListSerializer(data_import).data,
        status=status.HTTP_200_OK,
    )


# ─── Аналитика закупок ──────────────────────────────────────────────────────

@extend_schema(
    parameters=[AnalyticsQuerySerializer],
    responses={200: AnalyticsResponseSerializer, 400: OpenApiTypes.OBJECT},
)
@api_view(["GET"])
def procurement_analytics(request):
    """GET /api/analytics/ — показатели и ряды для дашборда по закупкам."""
    filters = AnalyticsQuerySerializer(data=request.query_params)
    filters.is_valid(raise_exception=True)

    dashboard = build_dashboard(**filters.validated_data)
    return Response(AnalyticsResponseSerializer(dashboard).data)
