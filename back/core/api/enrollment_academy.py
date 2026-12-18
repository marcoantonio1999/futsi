"""Enrollment portal access to the academy roster and the station's class report."""
import re
import unicodedata
from collections import defaultdict
from datetime import date, timedelta

from django.db import transaction
from django.http import FileResponse, HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from core.domain_serializers.catalog import StudentSerializer
from core.enrollment_access import enrollment_site_ids
from core.models import AcademyAttendanceSnapshot, AttendanceRecord, AttendanceSessionType, AttendanceStatus
from core.models import FaceStationDevice, Site, Student, StudentStatus
from core.services.student_photos import PHOTO_BUCKET, save_student
from core.services.supabase_storage import download_private_file, parse_storage_uri

from .face_station import FaceStationAPIView
from .enrollments import is_minor


def academy_sites(user):
    sites = Site.objects.filter(is_active=True)
    if user.role in {"admin", "owner", "dev"}:
        return sites
    if "academy_enrollments_manage" in (user.section_permissions or []):
        ids = enrollment_site_ids(user)
        return sites.filter(pk__in=ids if ids is not None else [user.primary_site_id])
    return sites.none()


class AcademyEnrollmentPermission(BasePermission):
    def has_permission(self, request, view):
        return request.user.is_authenticated and academy_sites(request.user).exists()


def identity_name(value):
    decomposed = unicodedata.normalize("NFKD", value)
    return " ".join("".join(char for char in decomposed if not unicodedata.combining(char)).casefold().split())


class AcademyStudentInput(StudentSerializer):
    category = serializers.CharField(max_length=60, allow_blank=False)
    birth_date = serializers.DateField()

    class Meta(StudentSerializer.Meta):
        fields = ("id", "full_name", "site", "category", "group_name", "birth_date", "photo",
                  "emergency_contact", "emergency_phone")

    def validate(self, attrs):
        attrs = super().validate(attrs)
        if not is_minor(attrs["birth_date"]):
            raise ValidationError({"birth_date": "La inscripción de academia es para menores de edad."})
        return attrs


class StationGroup(serializers.Serializer):
    code = serializers.CharField(max_length=24)
    category = serializers.CharField(max_length=60)
    weekdays = serializers.ListField(child=serializers.IntegerField(min_value=0, max_value=6), max_length=7)
    starts_at = serializers.TimeField(required=False)
    ends_at = serializers.TimeField(required=False)


class StationStudent(serializers.Serializer):
    key = serializers.RegexField(r"^(?:student:[0-9]{1,18}|unknown:[A-Za-z0-9_-]{1,100})$")
    name = serializers.CharField(max_length=160)
    groups = serializers.ListField(child=serializers.CharField(max_length=24), max_length=20)
    dates = serializers.ListField(child=serializers.DateField(), max_length=4000)


class StationSnapshotInput(serializers.Serializer):
    through = serializers.DateField()
    captured_at = serializers.DateTimeField()
    groups = StationGroup(many=True, max_length=75)
    people = StationStudent(many=True, max_length=2500)

    def validate(self, data):
        through = data["through"]
        captured_at = data["captured_at"]
        if through > timezone.localdate() or captured_at > timezone.now() + timedelta(minutes=5):
            raise ValidationError("El reporte tiene fecha futura.")
        codes = {group["code"] for group in data["groups"]}
        if len(codes) != len(data["groups"]):
            raise ValidationError("Hay códigos de categoría repetidos.")
        seen = set()
        for person in data["people"]:
            if person["key"] in seen or not set(person["groups"]) <= codes:
                raise ValidationError("Hay fichas repetidas o categorías que no existen en el reporte.")
            if any(day > through for day in person["dates"]):
                raise ValidationError("Una asistencia excede la fecha de corte.")
            seen.add(person["key"])
            person["dates"] = [day.isoformat() for day in sorted(set(person["dates"]))]
        for group in data["groups"]:
            for field in ("starts_at", "ends_at"):
                if field in group:
                    group[field] = group[field].strftime("%H:%M")
        return data


class FaceStationAcademySnapshotView(FaceStationAPIView):
    def put(self, request):
        incoming = StationSnapshotInput(data=request.data)
        incoming.is_valid(raise_exception=True)
        data = incoming.validated_data
        with transaction.atomic():
            FaceStationDevice.objects.select_for_update().get(pk=self.device.pk)
            previous = AcademyAttendanceSnapshot.objects.filter(device=self.device).first()
            if previous and (data["through"], data["captured_at"]) <= (previous.through, previous.captured_at):
                return Response({"through": previous.through})
            AcademyAttendanceSnapshot.objects.update_or_create(device=self.device, defaults={
                "through": data["through"], "captured_at": data["captured_at"],
                "roster": {"groups": data["groups"], "people": data["people"]},
            })
        return Response({"through": data["through"]})


def latest_snapshot(site):
    return AcademyAttendanceSnapshot.objects.filter(device__site=site, device__is_active=True).order_by(
        "-through", "-captured_at", "pk",
    ).first()


def academy_people(sites):
    return Student.objects.filter(site_id__in=sites).exclude(status=StudentStatus.DROPPED).only(
        "id", "full_name", "category", "birth_date", "photo_url", "photo",
    )


def photo_available(student):
    stored = parse_storage_uri(student.photo_url)
    return bool(student.photo or (stored and stored[0] == PHOTO_BUCKET))


class AcademyEnrollmentView(APIView):
    permission_classes = [AcademyEnrollmentPermission]

    def get(self, request):
        sites = academy_sites(request.user)
        site_id = request.query_params.get("site")
        if not site_id:
            return Response({"sites": list(sites.values("id", "name"))})
        if not re.fullmatch(r"[0-9]{1,18}", site_id):
            raise ValidationError("Selecciona una sede.")
        site = get_object_or_404(sites, pk=site_id)
        snapshot = latest_snapshot(site)
        categories = {category for category in academy_people([site.pk]).order_by().values_list("category", flat=True).distinct() if category}
        if snapshot:
            categories.update(group["category"] for group in snapshot.roster["groups"])
        return Response({"categories": sorted(categories)})

    def post(self, request):
        incoming = AcademyStudentInput(data=request.data)
        incoming.is_valid(raise_exception=True)
        data = incoming.validated_data
        if not academy_sites(request.user).filter(pk=data["site"].pk).exists():
            raise PermissionDenied("Solo puedes registrar alumnos en tus sedes autorizadas.")
        site = data["site"]
        name = identity_name(data["full_name"])
        with transaction.atomic():
            Site.objects.select_for_update().get(pk=site.pk)
            existing = Student.objects.filter(site=site).values_list("full_name", "birth_date")
            if any(identity_name(full_name) == name and (birth_date is None or birth_date == data["birth_date"])
                   for full_name, birth_date in existing):
                raise ValidationError("Ya existe una ficha con ese nombre y fecha de nacimiento en esta sede.")
            incoming.validated_data["status"] = StudentStatus.ACTIVE
            student = save_student(incoming)
        return Response({"id": student.pk, "full_name": student.full_name, "category": student.category}, status=201)


class AcademyAttendanceView(APIView):
    permission_classes = [AcademyEnrollmentPermission]

    def get(self, request, site_id):
        site = get_object_or_404(academy_sites(request.user), pk=site_id)
        today = timezone.localdate()
        month = request.query_params.get("month", today.strftime("%Y-%m"))
        try:
            if not re.fullmatch(r"[0-9]{4}-[0-9]{2}", month):
                raise ValueError()
            start = date.fromisoformat(month + "-01")
            if start.year < 2000 or start > today:
                raise ValueError()
            through_month = start.replace(day=28) + timedelta(days=4)
            end = through_month.replace(day=1)
        except ValueError as exc:
            raise ValidationError("Selecciona un mes válido.") from exc
        snapshot = latest_snapshot(site)
        roster = snapshot.roster if snapshot else {"groups": [], "people": []}
        students = {f"student:{row.pk}": row for row in academy_people([site.pk])}
        dates = defaultdict(set)
        records = AttendanceRecord.objects.filter(
            session__site=site, session__session_type=AttendanceSessionType.ACADEMY_CLASS,
            session__date__gte=start, session__date__lt=end, status=AttendanceStatus.PRESENT,
            student__site=site,
        ).values_list("student_id", "session__date").distinct()
        for student_id, day in records:
            dates[student_id].add(day.isoformat())

        groups = {group["code"]: {**group, "rows": []} for group in roster["groups"]}
        by_label = {identity_name(group["category"]): group for group in groups.values()}

        def category_group(category):
            label = identity_name(category)
            if label not in by_label:
                code = "central:" + label
                by_label[label] = groups[code] = {
                    "code": code, "category": category, "weekdays": [], "rows": [],
                }
            return by_label[label]

        for person in roster["people"]:
            key = person["key"]
            student = students.get(key)
            # Local keys may come from a previous central database. Require the
            # same name as well before exposing a central portrait or identity.
            if student and identity_name(student.full_name) == identity_name(person["name"]):
                students.pop(key)
            else:
                student = None
            days = {day for day in person["dates"] if day.startswith(month)}
            if student:
                days.update(dates[student.pk])
            if not person["groups"] and not days and not student:
                continue
            row = {"key": f"station:{key}", "name": person["name"], "dates": sorted(days),
                   "photo_id": student.pk if student and photo_available(student) else None}
            if person["groups"]:
                for code in person["groups"]:
                    groups[code]["rows"].append(row)
            else:
                category_group((student.category if student else "") or "Sin categoría")["rows"].append(row)
        for key, student in students.items():
            category_group(student.category or "Sin categoría")["rows"].append({
                "key": key, "name": student.full_name, "dates": sorted(dates[student.pk]),
                "photo_id": student.pk if photo_available(student) else None,
            })
        return Response({"through": snapshot.through if snapshot else None, "groups": list(groups.values())})


class AcademyPhotoView(APIView):
    permission_classes = [AcademyEnrollmentPermission]

    def get(self, request, student_id):
        student = get_object_or_404(academy_people(academy_sites(request.user).values("pk")), pk=student_id)
        stored = parse_storage_uri(student.photo_url)
        if stored and stored[0] == PHOTO_BUCKET:
            path = None
            try:
                path = download_private_file(*stored, suffix=".jpg")
                with open(path, "rb") as source:
                    response = HttpResponse(source.read(), content_type="image/jpeg")
            except (ValueError, OSError, RuntimeError) as exc:
                raise NotFound("Foto no disponible.") from exc
            finally:
                if path:
                    path.unlink(missing_ok=True)
        elif student.photo:
            try:
                response = FileResponse(student.photo.open("rb"))
            except (OSError, ValueError) as exc:
                raise NotFound("Foto no disponible.") from exc
        else:
            raise NotFound("Foto no disponible.")
        response["Cache-Control"] = "private, no-store"
        response["X-Content-Type-Options"] = "nosniff"
        return response
