
from django.urls import path
from . import views

app_name = "procurement"

urlpatterns = [
    # Загрузка Excel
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

    # Просмотр записей конкретного импорта
    path(
        "imports/<uuid:import_id>/items/",
        views.list_import_items,
        name="list-import-items",
    ),

    # Удаление целого импорта
    path(
        "imports/<uuid:import_id>/",
        views.delete_import,
        name="delete-import",
    ),

    # Редактирование и удаление отдельной записи
    path(
        "items/<uuid:item_id>/",
        views.update_item,
        name="update-item",
    ),
]
