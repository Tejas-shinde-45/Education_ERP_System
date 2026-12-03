from django.db import migrations

CREATE = """
CREATE FUNCTION block_workspace_audit_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN
    RAISE EXCEPTION 'Workspace audit entries are append-only';
END; $$;
CREATE TRIGGER workspace_audit_append_only
BEFORE UPDATE OR DELETE ON activities_workspaceaudit
FOR EACH ROW EXECUTE FUNCTION block_workspace_audit_mutation();
"""

DROP = """
DROP TRIGGER IF EXISTS workspace_audit_append_only ON activities_workspaceaudit;
DROP FUNCTION IF EXISTS block_workspace_audit_mutation();
"""


def install_audit_trigger(apps, schema_editor):
    vendor = schema_editor.connection.vendor
    if vendor == "postgresql":
        with schema_editor.connection.cursor() as cursor:
            cursor.execute(CREATE)
    elif vendor == "sqlite":
        with schema_editor.connection.cursor() as cursor:
            cursor.execute("""
                CREATE TRIGGER workspace_audit_append_only_update
                BEFORE UPDATE ON activities_workspaceaudit
                BEGIN SELECT RAISE(ABORT, 'Workspace audit entries are append-only'); END;
            """)
            cursor.execute("""
                CREATE TRIGGER workspace_audit_append_only_delete
                BEFORE DELETE ON activities_workspaceaudit
                BEGIN SELECT RAISE(ABORT, 'Workspace audit entries are append-only'); END;
            """)
    else:
        raise RuntimeError(f"Append-only audit migration does not support {vendor}.")


def remove_audit_trigger(apps, schema_editor):
    vendor = schema_editor.connection.vendor
    with schema_editor.connection.cursor() as cursor:
        if vendor == "postgresql":
            cursor.execute(DROP)
        elif vendor == "sqlite":
            cursor.execute("DROP TRIGGER IF EXISTS workspace_audit_append_only_update;")
            cursor.execute("DROP TRIGGER IF EXISTS workspace_audit_append_only_delete;")


class Migration(migrations.Migration):
    dependencies = [("activities", "0002_workspaceactivity_workspaceaudit_workspaceallocation")]
    operations = [migrations.RunPython(install_audit_trigger, remove_audit_trigger)]
