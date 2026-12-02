from django.db import models


class AppErrorLog(models.Model):
    day = models.DateField()
    fingerprint = models.CharField(max_length=64)
    source = models.CharField(max_length=12)
    area = models.CharField(max_length=240)
    kind = models.CharField(max_length=80)
    location = models.CharField(max_length=200, blank=True)
    status_code = models.PositiveSmallIntegerField(null=True)
    occurrences = models.PositiveBigIntegerField(default=1)
    first_seen_at = models.DateTimeField()
    last_seen_at = models.DateTimeField()

    class Meta:
        db_table = "app_error_logs"
        ordering = ["-day", "-last_seen_at"]
        constraints = [
            models.UniqueConstraint(fields=["day", "fingerprint"], name="uq_app_error_day_fingerprint"),
        ]
