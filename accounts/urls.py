from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView

from . import views
from .serializers import SchoolRefreshSerializer

urlpatterns = [
    path("token/", views.SchoolTokenObtainPairView.as_view(), name="token-obtain-pair"),
    path("token/refresh/", TokenRefreshView.as_view(serializer_class=SchoolRefreshSerializer), name="token-refresh"),
    path("auth/me/", views.current_user_api, name="current-user"),
]
