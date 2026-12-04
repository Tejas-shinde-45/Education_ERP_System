"""Live, metadata-only PostgreSQL inspection for ERP system administrators."""
import re
from collections import defaultdict

from django.apps import apps
from django.db import DatabaseError, connection
from django.views.decorators.cache import never_cache

from .api import APIError, can_inspect_schema, endpoint, permit


DOMAINS = {
    "Student SIS": ("student", "admission", "mentor", "enrollment"),
    "Faculty & NBA/NIRF": ("faculty", "quality", "nba", "nirf", "accreditation"),
    "Academics & Timetable": ("academic", "attendance", "exam", "timetable", "course"),
    "Forms & Surveys": ("form", "survey", "questionnaire"),
    "Activities & Events": ("activit", "event", "club"),
    "Governance & Audit": ("account", "auth", "django", "audit", "permission", "finance"),
}
IDENTIFIER = re.compile(r"[a-z][a-z0-9]*(?:_[a-z0-9]+)*")
TABLES = """
    SELECT c.oid, n.nspname, c.relname, GREATEST(0, COALESCE(s.n_live_tup, 0))
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
    WHERE c.relkind IN ('r', 'p') AND n.nspname = ANY(current_schemas(false))
      AND n.nspname NOT IN ('pg_catalog', 'information_schema')
    ORDER BY n.nspname, c.relname
"""
COLUMNS = """
    SELECT a.attrelid, a.attnum, a.attname, format_type(a.atttypid, a.atttypmod),
           NOT a.attnotnull, pg_get_expr(d.adbin, d.adrelid), a.attidentity, a.attgenerated
    FROM pg_attribute a LEFT JOIN pg_attrdef d
        ON d.adrelid = a.attrelid AND d.adnum = a.attnum
    WHERE a.attrelid = ANY(%s) AND a.attnum > 0 AND NOT a.attisdropped
    ORDER BY a.attrelid, a.attnum
"""
CONSTRAINTS = """
    SELECT conrelid, conname, contype, conkey, confrelid, confkey,
           confdeltype, confupdtype, pg_get_constraintdef(oid, true)
    FROM pg_constraint WHERE conrelid = ANY(%s) AND contype IN ('p', 'u', 'f', 'c', 'x')
    ORDER BY conname
"""
INDEXES = """
    SELECT i.indrelid, c.relname, i.indisunique, i.indisprimary,
           i.indpred IS NOT NULL, am.amname, pg_get_indexdef(i.indexrelid),
           ARRAY(SELECT key FROM unnest(i.indkey) WITH ORDINALITY AS keys(key, position)
                 WHERE position <= i.indnkeyatts ORDER BY position)
    FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
    JOIN pg_am am ON am.oid = c.relam
    WHERE i.indrelid = ANY(%s) AND i.indisvalid AND i.indisready
    ORDER BY c.relname
"""
ACTIONS = {"a": "NO ACTION", "r": "RESTRICT", "c": "CASCADE", "n": "SET NULL", "d": "SET DEFAULT"}


def quote(name):
    return '"' + name.replace('"', '""') + '"'


def domain_for(table, model):
    tokens = ((model._meta.app_label if model else "") + " " + table).split()
    return next((name for name, prefixes in DOMAINS.items()
                 if any(token.startswith(prefixes) for token in tokens)), "Uncategorized")


def column_sql(column):
    result = f'{quote(column["name"])} {column["type"]}'
    if column["identity"]:
        result += " GENERATED " + ("ALWAYS" if column["identity"] == "a" else "BY DEFAULT") + " AS IDENTITY"
    elif column["generated"]:
        result += f' GENERATED ALWAYS AS ({column["defaultValue"]}) STORED'
    elif column["defaultValue"] is not None:
        result += f' DEFAULT {column["defaultValue"]}'
    if not column["isNullable"]:
        result += " NOT NULL"
    return result


def health_report(tables, relationships, models):
    warnings = []
    outgoing = defaultdict(set)
    connected = set()
    for relation in relationships:
        source, target = relation["sourceTable"], relation["targetTable"]
        outgoing[source].add(target)
        connected.update((source, target))
        if not relation["hasIndex"]:
            warnings.append({"type": "Unindexed foreign key", "table": source,
                             "message": f'Add a supporting index for {", ".join(relation["sourceColumns"])}.'})

    def reachable(start):
        pending = list(outgoing[start])
        visited = set()
        while pending:
            current = pending.pop()
            if current not in visited:
                visited.add(current)
                pending.extend(outgoing[current] - visited)
        return visited

    reported = set()
    for table in tables:
        key, name = table["name"], table["tableName"]
        model = models.get(name)
        infrastructure = (name.startswith(("django_", "auth_"))
                          or name.endswith(("_config", "_lookup", "_settings", "_state", "_workspacestate")))
        if key not in connected and not infrastructure:
            warnings.append({"type": "Orphaned table", "table": key, "message": "No incoming or outgoing foreign keys. Verify whether the table is intentionally independent."})
        column_names = {column["name"] for column in table["columns"]}
        if model and not model._meta.auto_created and not infrastructure:
            missing = sorted({"created_at", "updated_at"} - column_names)
            if missing:
                warnings.append({"type": "Missing audit timestamps", "table": key,
                                 "message": f'Check lifecycle tracking for {", ".join(missing)}.'})
        invalid = sorted(column for column in column_names if not IDENTIFIER.fullmatch(column))
        if not IDENTIFIER.fullmatch(name) or invalid:
            names = ([name] if not IDENTIFIER.fullmatch(name) else []) + invalid
            warnings.append({"type": "Naming convention", "table": key, "message": "Use lowercase snake_case for " + ", ".join(names) + "."})
        if model and not model._meta.auto_created and not infrastructure:
            expected = f"{model._meta.app_label}_{model._meta.model_name}"
            if name != expected:
                warnings.append({"type": "Naming convention", "table": key,
                                 "message": f"The Django convention for this entity is {expected}. Check whether the override is intentional."})
        if key not in reported:
            cycle = sorted(other for other in reachable(key) if key in reachable(other))
            if len(cycle) > 1:
                reported.update(cycle)
                warnings.append({"type": "Circular dependency", "table": key, "message": "Mutually dependent tables: " + ", ".join(cycle) + "."})
    return {"score": max(0, 100 - 3 * len(warnings)), "warnings": warnings}


def many_to_many_links(models, tables, foreign_keys):
    known = {table["tableName"]: table["name"] for table in tables}
    by_column = {(edge["sourceTable"], edge["sourceColumn"]): edge for edge in foreign_keys}
    for model in models.values():
        for field in model._meta.local_many_to_many:
            through = known.get(field.remote_field.through._meta.db_table)
            left = by_column.get((through, field.m2m_column_name()))
            right = by_column.get((through, field.m2m_reverse_name()))
            if left and right:
                yield {
                    "id": f'{through}:m2m:{field.name}', "throughTable": through,
                    "sourceTable": left["targetTable"], "sourceColumn": left["targetColumn"],
                    "sourceColumns": left["targetColumns"], "targetTable": right["targetTable"],
                    "targetColumn": right["targetColumn"], "targetColumns": right["targetColumns"],
                    "cardinality": "M:N", "onDelete": None, "onUpdate": None,
                }


def inspect_schema():
    models = {model._meta.db_table: model for model in apps.get_models(include_auto_created=True)}
    with connection.cursor() as cursor:
        cursor.execute(TABLES)
        physical_tables = cursor.fetchall()
        ids = [row[0] for row in physical_tables]
        if not ids:
            return {"tables": [], "relationships": [], "healthReport": {"score": 100, "warnings": []}}
        cursor.execute(COLUMNS, [ids])
        columns = cursor.fetchall()
        cursor.execute(CONSTRAINTS, [ids])
        constraints = cursor.fetchall()
        cursor.execute(INDEXES, [ids])
        indexes = cursor.fetchall()

    tables = {}
    by_number = defaultdict(dict)
    for oid, schema, name, estimated_count in physical_tables:
        tables[oid] = {"name": name if schema == "public" else f"{schema}.{name}",
                       "schema": schema, "tableName": name, "domain": domain_for(name, models.get(name)),
                       "rowCount": estimated_count, "rowCountEstimated": True, "columns": [],
                       "indexes": [], "constraints": []}
    for oid, number, name, data_type, nullable, default, identity, generated in columns:
        column = {"name": name, "type": data_type, "isNullable": nullable, "defaultValue": default,
                  "isPrimaryKey": False, "isForeignKey": False, "isUnique": False, "hasIndex": False,
                  "identity": identity, "generated": generated}
        by_number[oid][number] = column
        tables[oid]["columns"].append(column)

    full_keys = defaultdict(list)
    exact_unique = defaultdict(list)
    for oid, name, unique, primary, partial, method, definition, keys in indexes:
        fields = [by_number[oid].get(key) for key in keys]
        tables[oid]["indexes"].append({"name": name, "columns": [col["name"] if col else "(expression)" for col in fields],
                                       "isUnique": unique, "isPrimary": primary, "isPartial": partial, "definition": definition})
        for column in fields:
            if column:
                column["hasIndex"] = True
        if not partial and all(fields):
            if method in {"btree", "hash"}:
                full_keys[oid].append(keys)
            if unique:
                exact_unique[oid].append(set(keys))
                if len(fields) == 1:
                    fields[0]["isUnique"] = True

    relations = []
    for oid, name, kind, keys, target, target_keys, delete, update, definition in constraints:
        tables[oid]["constraints"].append({"name": name, "type": kind, "definition": definition})
        if kind == "p":
            for key in keys:
                by_number[oid][key]["isPrimaryKey"] = True
        if kind != "f":
            continue
        source_columns = [by_number[oid][key] for key in keys]
        for column in source_columns:
            column["isForeignKey"] = True
        if target not in tables:
            continue
        source_fields = [column["name"] for column in source_columns]
        target_fields = [by_number[target][key]["name"] for key in target_keys]
        relations.append({
            "id": f'{tables[oid]["name"]}:{name}', "sourceTable": tables[oid]["name"],
            "sourceColumn": source_fields[0], "sourceColumns": source_fields,
            "targetTable": tables[target]["name"], "targetColumn": target_fields[0], "targetColumns": target_fields,
            "cardinality": "1:1" if any(unique <= set(keys) for unique in exact_unique[oid]) else "1:N",
            "onDelete": ACTIONS[delete], "onUpdate": ACTIONS[update],
            "hasIndex": any(set(index[:len(keys)]) == set(keys) for index in full_keys[oid]),
        })

    for table in tables.values():
        terms = [column_sql(column) for column in table["columns"]]
        terms.extend(f'CONSTRAINT {quote(item["name"])} {item["definition"]}' for item in table["constraints"])
        table["ddl"] = f'CREATE TABLE {quote(table["schema"])}.{quote(table["tableName"])} (\n  ' + ",\n  ".join(terms) + "\n);"
    result = list(tables.values())
    return {"tables": result, "relationships": [*relations, *many_to_many_links(models, result, relations)],
            "healthReport": health_report(result, relations, models)}


@never_cache
@endpoint("GET")
def database_schema(request, profile, body):
    # Public demo role selection is not an authenticated administrative identity.
    permit(can_inspect_schema(profile))
    if connection.vendor != "postgresql":
        raise APIError("The schema inspector requires PostgreSQL.", 503)
    try:
        return inspect_schema()
    except DatabaseError as error:
        raise APIError("The database schema could not be read. Try again.", 503) from error
