"""
URL configuration for education_erp project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/6.1/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.contrib import admin
from django.conf import settings
from django.db import DatabaseError, connection
from django.http import JsonResponse
from django.urls import include, path
from django.views.decorators.http import require_GET

from education_erp.api import hosted_demo_ready


@require_GET
def health(request):
    try:
        if settings.WADIA_HOSTED_DEMO:
            ready = hosted_demo_ready()
        else:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
            ready = True
    except DatabaseError:
        ready = False
    return JsonResponse({"ready": ready}, status=200 if ready else 503)

urlpatterns = [
    path('healthz', health),
    path('admin/', admin.site.urls),
    path('api/academics/', include('apps.academics.urls')),
    path('api/admissions/', include('apps.admissions.urls')),
    path('api/faculty/', include('apps.faculty.urls')),
    path('api/students/', include('apps.students.urls')),
    path('api/workspace/', include('education_erp.workspace_urls')),
]
