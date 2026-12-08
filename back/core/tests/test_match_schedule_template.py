import pytest

from core.models import SiteMatchScheduleBlock
from core.tests.factories import make_site, make_user


pytestmark = [pytest.mark.api, pytest.mark.django_db]


CUSTOM_ITEMS = [
    {
        "weekday": 0,
        "starts_at": "08:00",
        "duration_minutes": 90,
        "category": "academy",
        "label": "Academia matutina",
    },
    {
        "weekday": 0,
        "starts_at": "19:30",
        "duration_minutes": 50,
        "category": "registered",
        "label": "Torneo local",
    },
    {
        "weekday": 6,
        "starts_at": "22:30",
        "duration_minutes": 90,
        "category": "registered",
        "label": "Renta nocturna",
    },
]


def test_admin_can_manage_independent_templates_for_each_site(auth_client):
    first_site = make_site(name="Sede Norte", code="schedule-norte")
    second_site = make_site(name="Sede Sur", code="schedule-sur")
    client, _payload, _user = auth_client(role="admin")

    default_response = client.get(
        "/api/match-schedule-template/",
        {"site": first_site.id},
    )

    assert default_response.status_code == 200
    assert default_response.json()["site_id"] == first_site.id
    assert default_response.json()["customized"] is False
    assert default_response.json()["can_select_site"] is True
    assert default_response.json()["items"]

    saved_response = client.put(
        "/api/match-schedule-template/",
        {"site_id": first_site.id, "items": CUSTOM_ITEMS},
        format="json",
    )

    assert saved_response.status_code == 200
    assert saved_response.json()["customized"] is True
    assert [item["ends_at"] for item in saved_response.json()["items"]] == [
        "09:30",
        "20:20",
        "24:00",
    ]
    assert SiteMatchScheduleBlock.objects.filter(site=first_site).count() == 3
    assert SiteMatchScheduleBlock.objects.filter(site=second_site).count() == 0

    untouched_response = client.get(
        "/api/match-schedule-template/",
        {"site": second_site.id},
    )
    assert untouched_response.status_code == 200
    assert untouched_response.json()["customized"] is False
    assert untouched_response.json()["items"] != saved_response.json()["items"]


@pytest.mark.parametrize("role", ["cashier", "site_coordinator"])
def test_site_operator_can_only_edit_primary_site(auth_client, role):
    own_site = make_site(code=f"schedule-{role}-own")
    other_site = make_site(code=f"schedule-{role}-other")
    operator = make_user(role=role, primary_site=own_site)
    client, _payload, _user = auth_client(user=operator)

    own_response = client.put(
        "/api/match-schedule-template/",
        {"site_id": own_site.id, "items": CUSTOM_ITEMS},
        format="json",
    )
    other_response = client.put(
        "/api/match-schedule-template/",
        {"site_id": other_site.id, "items": CUSTOM_ITEMS},
        format="json",
    )

    assert own_response.status_code == 200
    assert own_response.json()["site_id"] == own_site.id
    assert own_response.json()["can_select_site"] is False
    assert other_response.status_code == 403
    assert SiteMatchScheduleBlock.objects.filter(site=own_site).count() == 3
    assert SiteMatchScheduleBlock.objects.filter(site=other_site).count() == 0


def test_coach_can_view_own_schedule_but_cannot_edit(auth_client):
    site = make_site(code="schedule-coach")
    coach = make_user(role="coach", primary_site=site)
    client, _payload, _user = auth_client(user=coach)

    read_response = client.get("/api/match-schedule-template/")
    write_response = client.put(
        "/api/match-schedule-template/",
        {"site_id": site.id, "items": CUSTOM_ITEMS},
        format="json",
    )

    assert read_response.status_code == 200
    assert read_response.json()["site_id"] == site.id
    assert read_response.json()["can_edit"] is False
    assert write_response.status_code == 403


def test_schedule_rejects_overlaps_without_replacing_existing_rows(auth_client):
    site = make_site(code="schedule-overlap")
    client, _payload, _user = auth_client(role="admin")
    client.put(
        "/api/match-schedule-template/",
        {"site_id": site.id, "items": CUSTOM_ITEMS},
        format="json",
    )

    response = client.put(
        "/api/match-schedule-template/",
        {
            "site_id": site.id,
            "items": [
                {
                    "weekday": 2,
                    "starts_at": "10:00",
                    "duration_minutes": 60,
                    "category": "academy",
                    "label": "Primer bloque",
                },
                {
                    "weekday": 2,
                    "starts_at": "10:30",
                    "duration_minutes": 50,
                    "category": "registered",
                    "label": "Bloque traslapado",
                },
            ],
        },
        format="json",
    )

    assert response.status_code == 400
    assert "traslapados" in response.json()["detail"]
    assert SiteMatchScheduleBlock.objects.filter(site=site).count() == 3
