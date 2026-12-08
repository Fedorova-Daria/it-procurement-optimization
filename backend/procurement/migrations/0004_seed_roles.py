from django.db import migrations


def create_roles(apps, schema_editor):
    Group = apps.get_model("auth", "Group")
    for role in ("Сотрудник", "Координатор", "Администратор"):
        Group.objects.get_or_create(name=role)


class Migration(migrations.Migration):
    dependencies = [("auth", "0012_alter_user_first_name_max_length"), ("procurement", "0003_dataimport_source_file")]
    operations = [migrations.RunPython(create_roles, migrations.RunPython.noop)]
