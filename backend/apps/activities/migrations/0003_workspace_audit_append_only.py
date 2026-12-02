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


class Migration(migrations.Migration):
    dependencies = [("activities", "0002_workspaceactivity_workspaceaudit_workspaceallocation")]
    operations = [migrations.RunSQL(CREATE, DROP)]
