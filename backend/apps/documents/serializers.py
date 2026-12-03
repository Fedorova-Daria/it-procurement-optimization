from rest_framework import serializers

from .models import Document


class DocumentSerializer(serializers.ModelSerializer):
    # Сами таблицы в ответ не включаем (они могут быть тяжёлыми) — только их количество.
    # Содержимое доступно через /api/documents/{id}/tables/ и /tables/export/.
    tables_count = serializers.SerializerMethodField()

    class Meta:
        model = Document
        fields = [
            "id",
            "file",
            "status",
            "extracted_text",
            "tables_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "status",
            "extracted_text",
            "tables_count",
            "created_at",
            "updated_at",
        ]

    def get_tables_count(self, obj) -> int:
        return len(obj.tables or [])


class TableInfoSerializer(serializers.Serializer):
    """Краткое описание таблицы для списка /api/documents/{id}/tables/."""

    index = serializers.IntegerField(help_text="Номер таблицы (с 0) — его передают в параметр table при выгрузке")
    page = serializers.IntegerField(allow_null=True, help_text="Страница документа, если известна")
    columns = serializers.ListField(child=serializers.CharField())
    n_rows = serializers.IntegerField()
    n_cols = serializers.IntegerField()
