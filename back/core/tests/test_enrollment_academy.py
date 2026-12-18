from datetime import timedelta

from django.contrib.auth.hashers import make_password
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from core.face_station_auth import build_station_token
from core.models import AcademyAttendanceSnapshot, FaceStationDevice, Site, Student, User


class AcademyEnrollmentPortalTests(TestCase):
    def setUp(self):
        self.site = Site.objects.create(name="Franco", code="franco")
        self.other_site = Site.objects.create(name="Otra sede", code="otra")
        self.operator = User.objects.create_user(
            username="academy-operator", role="collaborator", primary_site=self.site,
            section_permissions=["player_enrollments_only", "academy_enrollments_manage"],
        )
        self.client = APIClient()
        self.client.force_authenticate(self.operator)
        self.base = "/api/enrollment-academy/"
        self.month = timezone.localdate().strftime("%Y-%m")

    def test_register_requires_category_and_reuses_students(self):
        birth_date = timezone.localdate().replace(year=timezone.localdate().year - 9, day=1).isoformat()
        form = {"full_name": "Ána Ejemplo Pérez", "birth_date": birth_date, "site": self.site.pk}
        self.assertEqual(self.client.post(self.base, form, format="json").status_code, 400)
        form["category"] = "2018"
        saved = self.client.post(self.base, form, format="json")
        self.assertEqual(saved.status_code, 201, saved.data)
        student = Student.objects.get(pk=saved.data["id"])
        self.assertEqual((student.category, student.status, student.site), ("2018", "active", self.site))
        form["full_name"] = "ANA   Ejemplo Perez"
        self.assertEqual(self.client.post(self.base, form, format="json").status_code, 400)
        form["site"] = self.other_site.pk
        self.assertEqual(self.client.post(self.base, form, format="json").status_code, 403)
        self.assertEqual(Student.objects.count(), 1)

    def test_scope_blocks_other_sites_and_league_only_accounts(self):
        self.assertEqual(self.client.get(self.base).data["sites"], [{"id": self.site.pk, "name": self.site.name}])
        self.assertEqual(self.client.get(f"{self.base}{self.other_site.pk}/attendance/").status_code, 404)
        league = User.objects.create_user(username="league-only", role="collaborator", section_permissions=["player_enrollments_only"])
        self.client.force_authenticate(league)
        self.assertEqual(self.client.get(self.base).status_code, 403)

    def test_snapshot_preserves_category_history_and_checks_names_before_linking(self):
        student = Student.objects.create(site=self.site, full_name="Ána Ejemplo", category="Vieja")
        mismatch = Student.objects.create(site=self.site, full_name="Otra persona", category="2020")
        service = User.objects.create_user(username="station", role="admin")
        device = FaceStationDevice.objects.create(
            site=self.site, service_user=service, name="Franco estación", secret_hash=make_password("example-station-secret"),
        )
        now = timezone.now()
        today = timezone.localdate().isoformat()
        payload = {
            "through": today, "captured_at": now.isoformat(),
            "groups": [{"code": "F", "category": "2018", "weekdays": [0, 2]}],
            "people": [
                {"key": f"student:{student.pk}", "name": "Ana Ejemplo", "groups": ["F"], "dates": [today, today]},
                {"key": f"student:{mismatch.pk}", "name": "Ficha de otro padrón", "groups": ["F"], "dates": [today]},
            ],
        }
        uploader = APIClient()
        uploader.credentials(HTTP_X_FUTSI_STATION_KEY=build_station_token(device.public_id, "example-station-secret"))
        path = "/api/face-station/academy-snapshot/"
        response = uploader.put(path, payload, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        older = {**payload, "captured_at": (now - timedelta(minutes=1)).isoformat(), "people": []}
        self.assertEqual(uploader.put(path, older, format="json").status_code, 200)
        self.assertEqual(AcademyAttendanceSnapshot.objects.count(), 1)
        report = self.client.get(f"{self.base}{self.site.pk}/attendance/?month={self.month}").data
        groups = {group["category"]: group for group in report["groups"]}
        self.assertNotIn("Vieja", groups)
        self.assertEqual([row["dates"] for row in groups["2018"]["rows"]], [[today], [today]])
        self.assertEqual(groups["2020"]["rows"][0]["name"], mismatch.full_name)
        self.assertIsNone(groups["2018"]["rows"][1]["photo_id"])

    def test_historical_month_does_not_emit_time_outside_filter(self):
        self.assertEqual(self.client.get(f"{self.base}{self.site.pk}/attendance/?month=nope").status_code, 400)
