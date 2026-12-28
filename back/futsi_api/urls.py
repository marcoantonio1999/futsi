from core.api.enrollment_permits import EnrollmentPermitView, EnrollmentPermitPhotoView, EnrollmentPermitInvitationView, PublicEnrollmentPermitView
from core.api.erp import ErpSessionView
from django.contrib import admin
from django.urls import include, path
from core.api.veronica import VeronicaConsoleView, VeronicaWeeklyStatsView
from core.api.exams import ExamAdminView, ExamTemplateView, PublicExamView, ExamAttemptView, ExamGradeView, ExamGradingTestView, ExamSecondStageView
from core.api.exam_profiles import ExamProfilesView, ExamProfileImportView, ExamCVImportView
from core.api.exam_statistics import ExamStatisticsView
from core.api.exam_export import ExamExportView
from core.api.employment_forms import PublicEmploymentFormView, EmploymentFormsAdminView
from core.api.bulk import BulkView
from core.api.enrollments import EnrollmentIdentityExtractionView, PublicEnrollmentView, PublicWithdrawalView, PublicWithdrawalPhotoView, EnrollmentAdminView, EnrollmentValidationView, EnrollmentDiscardView, EnrollmentDocumentView, EnrollmentCatalogView, EnrollmentTournamentDeletionView, EnrollmentTeamDeletionView, EnrollmentUploadView
from core.api.app_errors import BrowserErrorView
from core.api.team_reuse import TeamReuseView
from core.api.sanctions import PlayerSanctionView
from core.api.disciplinary import DisciplinaryHistoryView, BlacklistView, BlacklistRevokeView, DisciplinaryPhotoView, BlacklistPhotoView
from core.api.sanction_appeals import SanctionAppealView, SanctionDecisionView
from core.api.enrollment_delegate import EnrollmentDelegateView
from core.api.enrollment_players import EnrollmentPlayersView
from core.api.enrollment_academy import (
    AcademyAttendanceView, AcademyEnrollmentView, AcademyPhotoView, FaceStationAcademySnapshotView,
)
from core.api.game_roles import GameRoleMatrixView, GameRoleShareView, GameRoleTeamNotesView, PublicGameRoleView

from core.api.automatic_attendance import (
    AutomaticAttendanceCancelJobView,
    AutomaticAttendanceJobView,
    AutomaticAttendanceConfirmReviewView,
    AutomaticAttendanceDownloadPendingView,
    AutomaticAttendanceEvidenceView,
    AutomaticAttendanceProcessView,
    AutomaticAttendanceReprocessClipView,
    AutomaticAttendanceStatusView,
    AutomaticAttendanceStorageEvidenceView,
    AutomaticAttendanceUploadView,
)
from core.api.video_occupancy import (
    VideoOccupancyEvidenceView,
    VideoOccupancyJobView,
    VideoOccupancyProcessView,
    VideoOccupancyStatusView,
    VideoOccupancyUploadView,
)
from core.api.unknown_attendance import (
    UnknownAttendanceCaptureImageView,
    UnknownAttendanceLocalFaceImageView,
    UnknownAttendanceProcessView,
    UnknownAttendanceRejectedFaceImageView,
    UnknownAttendanceRejectedFacesView,
    UnknownAttendanceRecordsView,
    UnknownAttendanceStatusView,
    UnknownAttendanceSubjectAcceptView,
    UnknownAttendanceSubjectDiscardView,
    UnknownAttendanceSubjectRegisterPersonView,
)
from core.api.face_station import (
    FaceStationBootstrapView,
    FaceStationCollaboratorQuickCreateView,
    FaceStationEventBatchView,
    FaceStationHeartbeatView,
    FaceStationPersonNameView,
    FaceStationPersonPhotoView,
    FaceStationStudentQuickCreateView,
    FaceStationUnknownRegisterView,
)
from core.api.face_station_reports import (
    FaceStationDailyReportSyncView,
    FaceStationMonthlyReportView,
)
from core.api.dashboard import DashboardSummaryView
from core.api.router import AccountingExportView, FaceAttendanceView, router
from core.auth_views import LoginView, LogoutView, MeView
from core.voice.twilio_webhooks import (
    call_status as twilio_call_status,
    consent_call as twilio_consent_call,
    incoming_call as twilio_incoming_call,
    stream_status as twilio_stream_status,
)
from core.whatsapp.twilio_webhooks import incoming_message as twilio_whatsapp_incoming
from core.whatsapp.meta_webhooks import meta_webhook
from futsi_api.health import (
    db_health,
    health,
    index,
    meta_whatsapp_health,
    voice_health,
    whatsapp_health,
)


urlpatterns = [
    path('api/public-employment-form/', PublicEmploymentFormView.as_view()),
    path('api/recruitment-applications/', EmploymentFormsAdminView.as_view()),
    path('api/recruitment-applications/<int:pk>/', EmploymentFormsAdminView.as_view()),
    path('api/recruitment-exams/', ExamAdminView.as_view()),
    path('api/recruitment-exams/statistics/', ExamStatisticsView.as_view()),
    path('api/recruitment-exams/export/', ExamExportView.as_view()),
    path('api/recruitment-profiles/', ExamProfilesView.as_view()),
    path('api/recruitment-profiles/import/', ExamProfileImportView.as_view()),
    path('api/recruitment-profiles/import-cv/', ExamCVImportView.as_view()),
    path('api/recruitment-profiles/<int:pk>/', ExamProfilesView.as_view()),
    path('api/recruitment-exams/template/', ExamTemplateView.as_view()),
    path('api/recruitment-exams/test-grading/', ExamGradingTestView.as_view()),
    path('api/recruitment-exams/<int:pk>/grade/', ExamGradeView.as_view()),
    path('api/recruitment-exams/<int:pk>/second-stage/', ExamSecondStageView.as_view()),
    path('api/recruitment-exams/<int:pk>/', ExamAdminView.as_view()),
    path('api/public-exams/attempt/', ExamAttemptView.as_view()),
    path('api/public-exams/<str:token>/', PublicExamView.as_view()),
    path("api/player-enrollments/", EnrollmentAdminView.as_view()),
    path("api/player-enrollments/<int:pk>/validate/", EnrollmentValidationView.as_view()),
    path("api/player-enrollments/<int:pk>/discard/", EnrollmentDiscardView.as_view()),
    path("api/app-errors/", BrowserErrorView.as_view()),
    path("api/player-enrollments/permits/", EnrollmentPermitView.as_view()),
    path("api/player-enrollments/permits/invitations/", EnrollmentPermitInvitationView.as_view()),
    path("api/player-enrollments/permits/public/<str:token>/", PublicEnrollmentPermitView.as_view()),
    path("api/player-enrollments/permits/<int:pk>/signature/", EnrollmentPermitPhotoView.as_view(), {"kind": "signature"}),
    path("api/player-enrollments/permits/<int:pk>/photo/", EnrollmentPermitPhotoView.as_view()),
    path("api/player-enrollments/catalog/", EnrollmentCatalogView.as_view()),
    path("api/player-enrollments/game-roles/<int:tournament_id>/", GameRoleMatrixView.as_view()),
    path("api/player-enrollments/game-roles/<int:tournament_id>/team-notes/", GameRoleTeamNotesView.as_view()),
    path("api/player-enrollments/game-roles/<int:tournament_id>/rounds/<int:round_id>/share/", GameRoleShareView.as_view()),
    path("api/public/game-roles/<str:token>/", PublicGameRoleView.as_view()),
    path("api/player-enrollments/players/", EnrollmentPlayersView.as_view()),
    path("api/enrollment-academy/", AcademyEnrollmentView.as_view()),
    path("api/enrollment-academy/<int:site_id>/attendance/", AcademyAttendanceView.as_view()),
    path("api/enrollment-academy/photos/<int:student_id>/", AcademyPhotoView.as_view()),
    path("api/player-enrollments/teams/<int:pk>/deletion-preview/", EnrollmentTeamDeletionView.as_view()),
    path("api/player-enrollments/teams/<int:pk>/delegate/", EnrollmentDelegateView.as_view()),
    path("api/player-enrollments/teams/<int:pk>/", EnrollmentTeamDeletionView.as_view()),
    path("api/player-enrollments/tournaments/deletion-cleanup/", EnrollmentTournamentDeletionView.as_view()),
    path("api/player-enrollments/tournaments/<int:pk>/deletion-preview/", EnrollmentTournamentDeletionView.as_view()),
    path("api/player-enrollments/tournaments/<int:pk>/", EnrollmentTournamentDeletionView.as_view()),
    path("api/player-enrollments/documents/<int:pk>/", EnrollmentDocumentView.as_view()),
    path("api/player-enrollments/public/<str:token>/", PublicEnrollmentView.as_view()),
    path("api/player-enrollments/public/<str:token>/extract-identity/", EnrollmentIdentityExtractionView.as_view()),
    path("api/player-enrollments/public/<str:token>/uploads/", EnrollmentUploadView.as_view(), {'purpose': 'enroll'}),
    path("api/player-enrollments/withdrawal/<str:token>/", PublicWithdrawalView.as_view()),
    path("api/player-enrollments/withdrawal/<str:token>/uploads/", EnrollmentUploadView.as_view(), {'purpose': 'withdraw'}),
    path("api/player-enrollments/reuse-teams/", TeamReuseView.as_view()),
    path("api/player-enrollments/sanctions/", PlayerSanctionView.as_view()),
    path("api/player-enrollments/sanctions/<int:pk>/appeal/", SanctionAppealView.as_view()),
    path("api/player-enrollments/sanctions/<int:pk>/decision/", SanctionDecisionView.as_view()),
    path("api/player-enrollments/disciplinary/", DisciplinaryHistoryView.as_view()),
    path("api/player-enrollments/disciplinary/<int:pk>/photo/", DisciplinaryPhotoView.as_view()),
    path("api/player-enrollments/blacklist/", BlacklistView.as_view()),
    path("api/player-enrollments/blacklist/<int:pk>/photo/", BlacklistPhotoView.as_view()),
    path("api/player-enrollments/blacklist/<int:pk>/revoke/", BlacklistRevokeView.as_view()),
    path("api/player-enrollments/withdrawal/<str:token>/photos/<int:pk>/", PublicWithdrawalPhotoView.as_view()),
    path("api/veronica/bulk/<str:operation>/", BulkView.as_view(), {"kind": "veronica"}),
    path("api/whatsapp-bulk/<str:operation>/", BulkView.as_view(), {"kind": "academy"}),
    path("api/veronica/weekly-stats/", VeronicaWeeklyStatsView.as_view()),
    path("api/veronica/<str:operation>/", VeronicaConsoleView.as_view()),
    path("", index),
    path("health/", health),
    path("health/db/", db_health),
    path("health/voice/", voice_health),
    path("health/whatsapp/", whatsapp_health),
    path("health/whatsapp/meta/", meta_whatsapp_health),
    path("admin/", admin.site.urls),
    path("api/erp/session/", ErpSessionView.as_view()),
    path("api/auth/login/", LoginView.as_view()),
    path("api/auth/logout/", LogoutView.as_view()),
    path("api/auth/me/", MeView.as_view()),
    path("api/voice/twilio/incoming/", twilio_incoming_call),
    path("api/voice/twilio/consent/", twilio_consent_call),
    path("api/voice/twilio/status/", twilio_call_status),
    path("api/voice/twilio/stream-status/", twilio_stream_status),
    path("api/whatsapp/twilio/incoming/", twilio_whatsapp_incoming),
    path("api/whatsapp/meta/webhook/", meta_webhook),
    path("api/dashboard/summary/", DashboardSummaryView.as_view()),
    path("api/reports/accounting.xlsx", AccountingExportView.as_view()),
    path("api/face-attendance/recognize/", FaceAttendanceView.as_view()),
    path("api/automatic-attendance/status/", AutomaticAttendanceStatusView.as_view()),
    path("api/automatic-attendance/upload/", AutomaticAttendanceUploadView.as_view()),
    path("api/automatic-attendance/download-pending-local/", AutomaticAttendanceDownloadPendingView.as_view()),
    path("api/automatic-attendance/process-pending/", AutomaticAttendanceProcessView.as_view()),
    path("api/automatic-attendance/reprocess-video-clip/", AutomaticAttendanceReprocessClipView.as_view()),
    path("api/automatic-attendance/jobs/<str:job_id>/", AutomaticAttendanceJobView.as_view()),
    path("api/automatic-attendance/jobs/<str:job_id>/cancel/", AutomaticAttendanceCancelJobView.as_view()),
    path("api/automatic-attendance/jobs/<str:job_id>/confirm-review/", AutomaticAttendanceConfirmReviewView.as_view()),
    path("api/automatic-attendance/evidence/<str:job_id>/<path:evidence_path>", AutomaticAttendanceEvidenceView.as_view()),
    path("api/automatic-attendance/evidence-storage/<str:bucket>/<path:object_path>", AutomaticAttendanceStorageEvidenceView.as_view()),
    path("api/video-occupancy/status/", VideoOccupancyStatusView.as_view()),
    path("api/video-occupancy/upload/", VideoOccupancyUploadView.as_view()),
    path("api/video-occupancy/process-pending/", VideoOccupancyProcessView.as_view()),
    path("api/video-occupancy/jobs/<str:job_id>/", VideoOccupancyJobView.as_view()),
    path("api/video-occupancy/evidence/<str:job_id>/<path:evidence_path>", VideoOccupancyEvidenceView.as_view()),
    path("api/unknown-attendance/status/", UnknownAttendanceStatusView.as_view()),
    path("api/unknown-attendance/records/", UnknownAttendanceRecordsView.as_view()),
    path("api/unknown-attendance/process-pending/", UnknownAttendanceProcessView.as_view()),
    path("api/unknown-attendance/subjects/<str:subject_id>/accept/", UnknownAttendanceSubjectAcceptView.as_view()),
    path("api/unknown-attendance/subjects/<str:subject_id>/discard/", UnknownAttendanceSubjectDiscardView.as_view()),
    path("api/unknown-attendance/subjects/<str:subject_id>/register-person/", UnknownAttendanceSubjectRegisterPersonView.as_view()),
    path("api/unknown-attendance/rejected-faces/", UnknownAttendanceRejectedFacesView.as_view()),
    path("api/unknown-attendance/rejected-faces/<str:capture_id>/<int:face_index>/image/", UnknownAttendanceRejectedFaceImageView.as_view()),
    path("api/unknown-attendance/captures/<str:capture_id>/image/", UnknownAttendanceCaptureImageView.as_view()),
    path("api/unknown-attendance/faces/<path:object_path>", UnknownAttendanceLocalFaceImageView.as_view()),
    path("api/face-station/bootstrap/", FaceStationBootstrapView.as_view()),
    path("api/face-station/academy-snapshot/", FaceStationAcademySnapshotView.as_view()),
    path("api/face-station/heartbeat/", FaceStationHeartbeatView.as_view()),
    path("api/face-station/events/batch/", FaceStationEventBatchView.as_view()),
    path("api/face-station/unknowns/register/", FaceStationUnknownRegisterView.as_view()),
    path(
        "api/face-station/students/quick-create/",
        FaceStationStudentQuickCreateView.as_view(),
    ),
    path(
        "api/face-station/collaborators/quick-create/",
        FaceStationCollaboratorQuickCreateView.as_view(),
    ),
    path(
        "api/face-station/reports/daily/",
        FaceStationDailyReportSyncView.as_view(),
    ),
    path(
        "api/face-station/reports/monthly/",
        FaceStationMonthlyReportView.as_view(),
    ),
    path("api/face-station/people/<str:person_type>/<int:person_id>/photo/", FaceStationPersonPhotoView.as_view()),
    path("api/face-station/people/<str:person_type>/<int:person_id>/name/", FaceStationPersonNameView.as_view()),
    path("api/", include(router.urls)),
]
