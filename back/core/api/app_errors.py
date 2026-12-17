from rest_framework import permissions, serializers
from rest_framework.exceptions import ParseError
from rest_framework.parsers import JSONParser
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from core.services.app_errors import record_app_error


class BrowserErrorInput(serializers.Serializer):
    area = serializers.ChoiceField(choices=(
        "futsi", "soccerwa", "inscripciones", "roles-de-juego",
        "inscripcion-publica", "baja-publica", "permiso-publico", "rol-publico",
    ))
    event = serializers.ChoiceField(choices=("render", "runtime", "promise"))
    kind = serializers.ChoiceField(choices=(
        "Error", "TypeError", "ReferenceError", "SyntaxError", "RangeError",
        "URIError", "EvalError", "ChunkLoadError",
    ))
    location = serializers.RegexField(
        regex=r"\A[A-Za-z0-9_-]{1,100}-[A-Za-z0-9_-]{8,32}\.js:\d{1,8}:\d{1,8}\Z",
        required=False, allow_blank=True, max_length=160,
    )


class ScannerErrorInput(serializers.Serializer):
    area = serializers.ChoiceField(choices=("inscripciones", "inscripcion-publica"))
    event = serializers.ChoiceField(choices=("scanner",))
    kind = serializers.ChoiceField(choices=(
        "ScanTimeout", "ScanDisconnected",
        "DeviceError", "ImageTransfer", "InvalidImage", "ImageProcessing",
    ))


class BrowserErrorThrottle(UserRateThrottle):
    scope = "browser_app_error"
    rate = "20/hour"


class BrowserErrorView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [JSONParser]
    throttle_classes = [BrowserErrorThrottle]

    def post(self, request):
        if len(request.body) > 1024:
            raise ParseError("Reporte inválido.")
        scanner = isinstance(request.data, dict) and request.data.get("event") == "scanner"
        serializer = (ScannerErrorInput if scanner else BrowserErrorInput)(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        record_app_error("browser", data["area"], f'{data["event"]}:{data["kind"]}', data.get("location", ""))
        return Response(status=204)
