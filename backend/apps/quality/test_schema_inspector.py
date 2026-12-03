from django.contrib.auth import get_user_model
from django.db import connection
from django.test import TestCase, override_settings

from apps.accounts.models import AccountProfile
from apps.quality.models import WorkspaceState


class SchemaInspectorTests(TestCase):
    url = "/api/admin/system/schema"

    def login_as(self, role):
        user = get_user_model().objects.create_user(username=role)
        AccountProfile.objects.create(user=user, role=role, display_name=role)
        self.client.force_login(user)

    def test_read_access_requires_system_or_super_admin(self):
        self.assertEqual(self.client.get(self.url).status_code, 403)
        for role in ("student", "faculty", "system_admin", "super_admin"):
            with self.subTest(role=role):
                self.login_as(role)
                expected = (200 if connection.vendor == "postgresql" else 503) if role.endswith("_admin") else 403
                self.assertEqual(self.client.get(self.url).status_code, expected)

    @override_settings(WADIA_HOSTED_DEMO=True)
    def test_hosted_demo_super_admin_cannot_read_schema(self):
        self.login_as("super_admin")
        session = self.client.session
        session["wadia_demo_account"] = True
        session.save()
        WorkspaceState.objects.create(collection="demo-fixtures")
        self.assertEqual(self.client.get(self.url).status_code, 403)

    def test_composite_foreign_keys_and_partial_index_lint(self):
        if connection.vendor != "postgresql":
            self.skipTest("The schema inspector uses PostgreSQL catalog metadata.")
        with connection.cursor() as cursor:
            cursor.execute("CREATE TABLE schema_probe_parent (a int, b int, PRIMARY KEY (a, b))")
            cursor.execute("""
                CREATE TABLE schema_probe_child (
                    id int PRIMARY KEY, a int, b int, private_value text,
                    FOREIGN KEY (a, b) REFERENCES schema_probe_parent(a, b) ON DELETE SET NULL
                )
            """)
            cursor.execute("CREATE INDEX probe_partial ON schema_probe_child (a, b) WHERE a IS NOT NULL")
            cursor.execute("INSERT INTO schema_probe_child VALUES (1, NULL, NULL, 'fictional_row_value')")
        self.login_as("system_admin")
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertIn("no-store", response.headers["Cache-Control"])
        self.assertNotContains(response, "fictional_row_value")
        data = response.json()
        edge = next(edge for edge in data["relationships"] if edge["sourceTable"] == "schema_probe_child")
        self.assertEqual(edge["sourceColumns"], ["a", "b"])
        self.assertEqual(edge["targetColumns"], ["a", "b"])
        self.assertEqual(edge["onDelete"], "SET NULL")
        self.assertFalse(edge["hasIndex"])
        self.assertTrue(any(item["type"] == "Unindexed foreign key" and item["table"] == "schema_probe_child"
                            for item in data["healthReport"]["warnings"]))
        with connection.cursor() as cursor:
            cursor.execute("CREATE UNIQUE INDEX probe_full ON schema_probe_child (b, a)")
        next_data = self.client.get(self.url).json()
        edge = next(edge for edge in next_data["relationships"] if edge["sourceTable"] == "schema_probe_child")
        self.assertEqual(edge["cardinality"], "1:1")
        self.assertTrue(edge["hasIndex"])
