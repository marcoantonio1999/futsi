import django.db.models.deletion
from django.db import migrations, models


def secure_site_match_schedule_blocks(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    with schema_editor.connection.cursor() as cursor:
        cursor.execute(
            """
            alter table site_match_schedule_blocks enable row level security;

            do $$
            begin
                if exists (select 1 from pg_roles where rolname = 'anon') then
                    revoke all privileges on table site_match_schedule_blocks from anon;
                end if;
                if exists (select 1 from pg_roles where rolname = 'authenticated') then
                    revoke all privileges on table site_match_schedule_blocks from authenticated;
                end if;
            end
            $$;
            """
        )


class Migration(migrations.Migration):

    dependencies = [
        ("core", "0035_face_station_monthly_policies"),
    ]

    operations = [
        migrations.CreateModel(
            name="SiteMatchScheduleBlock",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("weekday", models.PositiveSmallIntegerField()),
                ("starts_at", models.TimeField()),
                (
                    "duration_minutes",
                    models.PositiveSmallIntegerField(default=50),
                ),
                (
                    "category",
                    models.CharField(
                        choices=[
                            ("academy", "Academia"),
                            ("registered", "Partido registrado"),
                        ],
                        default="registered",
                        max_length=20,
                    ),
                ),
                ("label", models.CharField(max_length=120)),
                (
                    "site",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="match_schedule_blocks",
                        to="core.site",
                    ),
                ),
            ],
            options={
                "db_table": "site_match_schedule_blocks",
                "ordering": ["site_id", "weekday", "starts_at", "id"],
                "indexes": [
                    models.Index(
                        fields=["site", "weekday", "starts_at"],
                        name="ix_site_match_schedule_day",
                    ),
                ],
                "constraints": [
                    models.UniqueConstraint(
                        fields=("site", "weekday", "starts_at"),
                        name="uq_site_match_schedule_start",
                    ),
                    models.CheckConstraint(
                        condition=models.Q(
                            ("weekday__gte", 0),
                            ("weekday__lte", 6),
                        ),
                        name="ck_site_match_schedule_weekday",
                    ),
                    models.CheckConstraint(
                        condition=models.Q(
                            ("duration_minutes__gte", 30),
                            ("duration_minutes__lte", 180),
                        ),
                        name="ck_site_match_schedule_duration",
                    ),
                ],
            },
        ),
        migrations.RunPython(
            secure_site_match_schedule_blocks,
            migrations.RunPython.noop,
        ),
    ]
