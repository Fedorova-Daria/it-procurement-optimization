from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("procurement", "0001_initial")]

    operations = [
        migrations.AddField(
            model_name="dataimport",
            name="source_file",
            field=models.FileField(blank=True, null=True, upload_to="imports/%Y/%m/%d/", verbose_name="Исходный файл"),
        ),
    ]
