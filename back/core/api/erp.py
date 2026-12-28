import hashlib
import secrets
from datetime import timedelta

from django.conf import settings
from django.db import connection, transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.authentication import ExpiringTokenAuthentication


class ErpSessionView(APIView):
    authentication_classes = [ExpiringTokenAuthentication]
    permission_classes = [IsAuthenticated]

    def post(self, request):
        if request.user.role != "admin":
            raise PermissionDenied("Esta cuenta no tiene acceso al ERP.")
        token = secrets.token_urlsafe(32)
        expires = request.auth.created + timedelta(minutes=settings.API_TOKEN_TTL_MINUTES)
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute("""
                INSERT INTO erp_bpower_20261218.futsi_sessions
                    (digest, futsi_id, login_created, expires)
                SELECT %s, u.id, t.created, %s
                FROM public.core_user u JOIN public.authtoken_token t ON t.user_id=u.id
                JOIN erp_bpower_20261218.futsi_access a ON a.futsi_id=u.id
                JOIN erp_bpower_20261218."Usuario" e ON e.id=a.erp_id
                WHERE u.id=%s AND t.key=%s AND u.is_active AND u.role='admin'
                  AND e.activo AND e.rol='ADMIN'
            """, [hashlib.sha256(token.encode()).hexdigest(), expires,
                  request.user.pk, request.auth.key])
            if not cursor.rowcount:
                raise PermissionDenied("Esta cuenta no tiene acceso al ERP.")
            cursor.execute("DELETE FROM erp_bpower_20261218.futsi_sessions WHERE expires <= %s",
                           [timezone.now()])
        return Response({"token": token}, headers={"Cache-Control": "no-store"})
