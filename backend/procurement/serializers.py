from rest_framework import serializers
from .models import DataImport, ProcurementItem

MODEL_FIELDS = {
    "nomenclature",
    "quantity",
    "total_amount",
    "destination",
    "purpose",
    "unit",
    "unit_price",
}

ALLOWED_MAPPING_VALUES = MODEL_FIELDS | {"extra", "skip"}

year = serializers.IntegerField(required=False, allow_null=True)

class DataImportListSerializer(serializers.ModelSerializer):
    """Сериализатор для списка загруженных таблиц."""

    class Meta:
        model = DataImport
        fields = ["id", "name", "filename", "data_type", "year", "row_count", "created_at"]


class ProcurementItemSerializer(serializers.ModelSerializer):
    """Сериализатор для позиций закупок."""

    class Meta:
        model = ProcurementItem
        fields = [
            "id",
            "nomenclature",
            "quantity",
            "total_amount",
            "destination",
            "purpose",
            "unit",
            "unit_price",
            "extra_fields",
            "created_at",
            "updated_at",
        ]


class ProcurementItemUpdateSerializer(serializers.ModelSerializer):
    """Сериализатор для частичного обновления позиции (PATCH)."""

    class Meta:
        model = ProcurementItem
        fields = [
            "nomenclature",
            "quantity",
            "total_amount",
            "destination",
            "purpose",
            "unit",
            "unit_price",
            "extra_fields",
        ]


class UploadResponseSerializer(serializers.Serializer):
    """Сериализатор ответа на загрузку файла."""

    upload_id = serializers.UUIDField()
    filename = serializers.CharField()
    sheets = serializers.ListField(child=serializers.CharField())
    columns = serializers.ListField(child=serializers.CharField())
    preview = serializers.ListField(child=serializers.DictField())


class CommitRequestSerializer(serializers.Serializer):
    """Сериализатор запроса на подтверждение импорта."""

    name = serializers.CharField(max_length=255)
    data_type = serializers.ChoiceField(choices=["planned", "stock", "purchased"])
    year = serializers.IntegerField(required=False, allow_null=True)
    sheet_name = serializers.CharField(max_length=255, required=False, default=None)
    mapping = serializers.DictField(
        child=serializers.CharField(),
        help_text="Словарь: ключ — название столбца Excel, значение — поле модели",
    )

    

    def validate_mapping(self, value):
        if not isinstance(value, dict):
            raise serializers.ValidationError(
                "Сопоставление должно быть объектом."
            )

        for column, field in value.items():
            if field not in ALLOWED_MAPPING_VALUES:
                raise serializers.ValidationError(
                    f"Недопустимое поле сопоставления: {field}"
                )

        mapped_fields = [
            field for field in value.values()
            if field in MODEL_FIELDS
        ]

        if len(mapped_fields) != len(set(mapped_fields)):
            raise serializers.ValidationError(
                "Нельзя сопоставить несколько столбцов с одним полем."
            )

        if "nomenclature" not in mapped_fields:
            raise serializers.ValidationError(
                "Необходимо указать столбец с наименованием."
            )

        return value

    def validate(self, attrs):
        data_type = attrs.get("data_type")
        year = attrs.get("year")

        if data_type in ["planned", "purchased"] and year is None:
            raise serializers.ValidationError({
                "year": "Для этого типа данных необходимо указать год."
            })

        if year is not None and not 2000 <= year <= 2100:
            raise serializers.ValidationError({
                "year": "Указан некорректный год."
            })

        return attrs


class CommitResponseSerializer(serializers.Serializer):
    """Сериализатор ответа на подтверждение импорта."""

    import_id = serializers.UUIDField()
    status = serializers.CharField()
    total_rows = serializers.IntegerField()
    imported_rows = serializers.IntegerField()


class DataImportUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = DataImport
        fields = ["name", "data_type", "year"]