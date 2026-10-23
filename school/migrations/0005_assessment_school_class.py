import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("school", "0004_examcandidate_column_examcandidate_room_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="assessment",
            name="school_class",
            field=models.ForeignKey(
                blank=True,
                help_text="Class assessed. Older assessments may be blank until they are assigned.",
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="assessments",
                to="school.schoolclass",
            ),
        ),
    ]
