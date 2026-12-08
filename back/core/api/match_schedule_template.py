from __future__ import annotations

from rest_framework import status
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import Site
from core.permissions import ADMIN_ROLES
from core.services.match_schedule_template import (
    replace_site_match_schedule_template,
    site_match_schedule_template_payload,
)


CALENDAR_ROLES = ADMIN_ROLES | {"site_coordinator", "cashier", "coach"}
CALENDAR_EDIT_ROLES = ADMIN_ROLES | {"site_coordinator", "cashier"}


def _requested_site_id(request) -> int | None:
    raw_value = (
        request.data.get("site_id")
        if request.method not in {"GET", "HEAD", "OPTIONS"}
        else request.query_params.get("site")
    )
    if raw_value in {None, ""}:
        return None
    try:
        return int(raw_value)
    except (TypeError, ValueError) as exc:
        raise ValidationError({"site_id": "La sede seleccionada no es válida."}) from exc


def resolve_calendar_site(request) -> Site:
    user = request.user
    if user.role not in CALENDAR_ROLES:
        raise PermissionDenied("Tu usuario no tiene acceso al calendario operativo.")

    requested_site_id = _requested_site_id(request)
    if user.role in ADMIN_ROLES:
        selected_id = requested_site_id or user.primary_site_id
        queryset = Site.objects.filter(is_active=True)
        site = queryset.filter(pk=selected_id).first() if selected_id else queryset.first()
        if not site:
            raise NotFound("No hay una sede activa para mostrar.")
        return site

    if not user.primary_site_id:
        raise PermissionDenied("Tu usuario necesita una sede principal para usar el calendario.")
    if requested_site_id and requested_site_id != user.primary_site_id:
        raise PermissionDenied("Solo puedes consultar y editar el calendario de tu sede.")
    return user.primary_site


def user_schedule_payload(request, site: Site) -> dict:
    return {
        **site_match_schedule_template_payload(site),
        "can_edit": request.user.role in CALENDAR_EDIT_ROLES,
        "can_select_site": request.user.role in ADMIN_ROLES,
    }


class SiteMatchScheduleTemplateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        site = resolve_calendar_site(request)
        return Response(user_schedule_payload(request, site))

    def put(self, request):
        site = resolve_calendar_site(request)
        if request.user.role not in CALENDAR_EDIT_ROLES:
            raise PermissionDenied("Tu usuario puede consultar el calendario, pero no editarlo.")
        try:
            payload = replace_site_match_schedule_template(
                site,
                request.data.get("items"),
            )
        except ValueError as exc:
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(
            {
                **payload,
                "can_edit": True,
                "can_select_site": request.user.role in ADMIN_ROLES,
            }
        )
