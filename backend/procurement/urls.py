
from django.urls import path
from . import views

app_name = "procurement"

urlpatterns = [
    path("accounts/", views.accounts_api, name="accounts"),
    path("auth/login/", views.login_view, name="login"),
    path("auth/csrf/", views.csrf_token_view, name="csrf-token"),
    path("auth/me/", views.current_user_view, name="current-user"),
    # Загрузка Excel
    path(
        "imports/export-all/",
        views.export_all_imports,
        name="export-all-imports",
    ),
    path(
        "imports/upload/",
        views.upload_excel,
        name="upload-excel",
    ),

    # Список импортов
    path(
        "imports/",
        views.list_imports,
        name="list-imports",
    ),

    # Предварительный просмотр
    path(
        "imports/<uuid:upload_id>/preview/",
        views.preview_upload,
        name="preview-upload",
    ),

    # Подтверждение импорта
    path(
        "imports/<uuid:upload_id>/commit/",
        views.commit_upload,
        name="commit-upload",
    ),

    # Просмотр позиций импорта
    path(
        "imports/<uuid:import_id>/export/",
        views.export_import,
        name="export-import",
    ),
    path(
        "imports/<uuid:import_id>/items/",
        views.list_import_items,
        name="list-import-items",
    ),

    # Редактирование и удаление импорта
    path(
        "imports/<uuid:import_id>/",
        views.import_detail,
        name="import-detail",
    ),

    # Редактирование и удаление отдельной позиции
    path(
        "items/<uuid:item_id>/",
        views.update_item,
        name="update-item",
    ),

    # Агрегаты для дашборда
    path(
        "analytics/",
        views.procurement_analytics,
        name="analytics",
    ),
]
