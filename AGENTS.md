# Database changes

Treat the Database Schema & ER Diagram Inspector as part of every feature that adds or alters database structures. Apply the migrations to a local PostgreSQL test database and verify the inspector reflects the change, including affected tables, columns, relationships, constraints, indexes, domain filters, diagnostics, and exports where relevant.

Update the inspector and its tests in the same change whenever its existing behavior cannot represent the new schema correctly. Keep introspection dynamic and metadata-only. When it already discovers the change correctly, record the verification without adding hardcoded schema entries.
