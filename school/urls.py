from django.urls import path
from . import finance_views
from fees.views import change, arrears
from . import academic_views

from . import views
from gate.views import release, staff_exit
from examplan.views import plans
from coach.views import review, help_api
from . import portal_views
from . import practice_views

from .admissions import admissions

urlpatterns = [
    path("admissions/", admissions),
    path("finance/invoices/<int:invoice_id>/", change),
    path("finance/arrears/", arrears),
    path("coach/review/<int:question_id>/<int:note_id>/", review),
    path("coach/<int:attempt_id>/<int:question_id>/<str:stage>/", help_api),
    path("health/", views.api_health, name="api-health"),
    path("attendance/staff-exit/", staff_exit),
    path("attendance/release/", release, name="release"),
    path("attendance/", views.attendance_api, name="attendance-api"),
    path("attendance/scan/", views.barcode_scan_api, name="barcode-scan-api"),
    path("attendance/review/", views.attendance_review_api, name="attendance-review-api"),
    path("timetable/entries/", views.manual_timetable_entry_api, name="timetable-entry-create"),
    path("timetable/entries/<int:entry_id>/", views.edit_timetable_entry_api, name="timetable-entry-edit"),
    path("timetable/<int:term_id>/", views.timetable_api, name="timetable-api"),
    path("timetable/<int:term_id>/preview/", views.timetable_preview_api, name="timetable-preview-api"),
    path("timetable/<int:term_id>/publish/", views.publish_timetable_api, name="timetable-publish-api"),
    path("students/<int:student_id>/portal/", views.student_portal_api, name="student-portal-api"),
    path("announcements/", views.announcements_api, name="announcements-api"),
    path("notifications/", views.notifications_api, name="notifications-api"),
    path("notifications/<int:notification_id>/read/", views.mark_notification_read_api, name="notification-read-api"),
    path("terms/", views.terms_api, name="terms-api"),
    path("classes/", views.classes_api, name="classes-api"),
    path("rooms/", views.rooms_api, name="rooms-api"),
    path("exams/<int:exam_id>/plans/", plans),
    path("exams/papers/", views.exam_papers_api, name="exam-papers-api"),
    path("scheduling/generate-timetable/", views.generate_timetable_api, name="generate-timetable-api"),
    path("scheduling/generate-seating/", views.generate_seating_api, name="generate-seating-api"),
    path("scheduling/seating/<int:paper_id>/", views.seating_plan_api, name="seating-plan-api"),
    # Finance Routes
    path('finance/invoices/', finance_views.invoices_api, name='invoices_api'),

    # Academic Routes
    path('academics/assessments/', academic_views.assessments_api, name='assessments_api'),
    path('academics/roster/<int:assessment_id>/', academic_views.roster_api, name='roster_api'),
    path('academics/grades/bulk-save/', academic_views.bulk_save_grades_api, name='bulk_save_grades'),
    path("academics/report-cards/<int:student_id>/<int:term_id>/pdf/", academic_views.released_pdf),
    path('academics/topics/', academic_views.topics_api, name='topics-api'),
    path('academics/lesson-notes/', academic_views.lesson_notes_api, name='lesson-notes-api'),
    path('academics/lesson-notes/<int:note_id>/approve/', academic_views.approve_lesson_note_api, name='lesson-note-approve-api'),
    path('academics/report-cards/publish/', academic_views.publish_report_card_api, name='report-card-publish-api'),
    path('academics/report-cards/<int:student_id>/<int:term_id>/revisions/', academic_views.report_card_revisions_api, name='report-card-revisions-api'),
    path('family/portal/', portal_views.parent_portal_api, name='parent-portal-api'),
    path('family/preferences/', portal_views.parent_preferences_api, name='parent-preferences-api'),
    path('family/notifications/', portal_views.parent_notifications_api, name='parent-notifications-api'),
    path('practice/catalog/', portal_views.practice_catalog_api, name='practice-catalog-api'),
    path('practice/sets/', practice_views.practice_sets_api, name='practice-sets-api'),
    path('practice/readings/', practice_views.reading_passages_api, name='practice-readings-api'),
    path('practice/weekly-plan/', practice_views.weekly_plan_api, name='practice-weekly-plan-api'),
    path('practice/teacher-summary/', practice_views.teacher_summary_api, name='practice-teacher-summary-api'),
    path('practice/admin/sets/', practice_views.practice_admin_sets_api, name='practice-admin-sets-api'),
    path('practice/admin/sets/<int:set_id>/questions/', practice_views.practice_question_api, name='practice-question-api'),
    path('practice/admin/sets/<int:set_id>/approve/', practice_views.approve_practice_set_api, name='practice-set-approve-api'),
    path('practice/attempts/', practice_views.practice_attempts_api, name='practice-attempts-api'),
    path('practice/attempts/<int:attempt_id>/', practice_views.practice_attempt_api, name='practice-attempt-api'),
    path('practice/attempts/<int:attempt_id>/submit/', practice_views.submit_practice_attempt_api, name='practice-submit-api'),
    path('operations/', portal_views.operations_api, name='operations-api'),
    path('operations/performance/', portal_views.operations_performance_api, name='operations-performance-api'),
    path('operations/leave/', portal_views.operations_leave_api, name='operations-leave-api'),
    path('operations/inventory/transaction/', portal_views.inventory_transaction_api, name='inventory-transaction-api'),
    path('operations/library/<int:loan_id>/return/', portal_views.library_return_api, name='library-return-api'),
    path('operations/transport/<int:student_id>/', portal_views.transport_assignment_api, name='transport-assignment-api'),
    path('operations/students/<int:student_id>/sensitive/', portal_views.sensitive_student_records_api, name='sensitive-student-records-api'),

]
