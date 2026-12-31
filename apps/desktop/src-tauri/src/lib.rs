use tauri_plugin_sql::{Migration, MigrationKind};

// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = vec![
        Migration {
            version: 1,
            description: "create_initial_tables",
            sql: r#"
                CREATE TABLE IF NOT EXISTS templates (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    max_lang_count INTEGER NOT NULL DEFAULT 4,
                    definition_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS presentations (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    type TEXT NOT NULL,
                    template_id TEXT NOT NULL,
                    language_map TEXT NOT NULL,
                    is_active INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (template_id) REFERENCES templates(id)
                );

                CREATE TABLE IF NOT EXISTS slides (
                    id TEXT PRIMARY KEY,
                    presentation_id TEXT NOT NULL,
                    slide_order INTEGER NOT NULL,
                    line_id TEXT,
                    title_json TEXT,
                    blocks_json TEXT NOT NULL,
                    notes TEXT,
                    is_disabled INTEGER NOT NULL DEFAULT 0,
                    FOREIGN KEY (presentation_id) REFERENCES presentations(id)
                );

                CREATE TABLE IF NOT EXISTS variables (
                    id TEXT PRIMARY KEY,
                    presentation_id TEXT NOT NULL,
                    name TEXT NOT NULL,
                    value TEXT NOT NULL,
                    FOREIGN KEY (presentation_id) REFERENCES presentations(id)
                );

                CREATE INDEX IF NOT EXISTS idx_slides_presentation
                    ON slides(presentation_id, slide_order);

                CREATE INDEX IF NOT EXISTS idx_variables_presentation
                    ON variables(presentation_id);
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "add_footer_to_slides",
            sql: r#"
                ALTER TABLE slides ADD COLUMN footer_json TEXT;
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "add_language_settings_to_presentations",
            sql: r#"
                ALTER TABLE presentations ADD COLUMN language_settings TEXT;
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 4,
            description: "create_app_settings_table",
            sql: r#"
                CREATE TABLE IF NOT EXISTS app_settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 5,
            description: "create_rule_definitions_table",
            sql: r#"
                CREATE TABLE IF NOT EXISTS rule_definitions (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    scope TEXT NOT NULL,
                    presentation_id TEXT,
                    slide_id TEXT,
                    rule_json TEXT NOT NULL,
                    is_enabled INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_rules_presentation
                    ON rule_definitions(presentation_id);

                CREATE INDEX IF NOT EXISTS idx_rules_slide
                    ON rule_definitions(slide_id);

                CREATE INDEX IF NOT EXISTS idx_rules_scope
                    ON rule_definitions(scope);
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 6,
            description: "add_per_language_variable_values",
            sql: r#"
                ALTER TABLE variables ADD COLUMN value_lang1 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang2 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang3 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang4 TEXT NOT NULL DEFAULT '';
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 7,
            description: "create_gitsawes_table",
            sql: r#"
                CREATE TABLE IF NOT EXISTS gitsawes (
                    id TEXT PRIMARY KEY,
                    line_id TEXT NOT NULL UNIQUE,
                    message_st_paul TEXT,
                    message_apostle TEXT,
                    message_book_of_acts TEXT,
                    misbak TEXT,
                    wengel TEXT,
                    kidase_type TEXT,
                    evangelist TEXT,
                    message_apostle_evangelist TEXT,
                    gitsawe_type TEXT,
                    priority INTEGER NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_gitsawes_priority
                    ON gitsawes(priority);

                CREATE INDEX IF NOT EXISTS idx_gitsawes_line_id
                    ON gitsawes(line_id);

                CREATE INDEX IF NOT EXISTS idx_gitsawes_gitsawe_type
                    ON gitsawes(gitsawe_type);

                ALTER TABLE rule_definitions ADD COLUMN gitsawe_id TEXT;

                CREATE INDEX IF NOT EXISTS idx_rules_gitsawe
                    ON rule_definitions(gitsawe_id);
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 8,
            description: "add_is_dynamic_to_slides",
            sql: r#"
                ALTER TABLE slides ADD COLUMN is_dynamic INTEGER NOT NULL DEFAULT 0;
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 9,
            description: "create_verses_table",
            sql: r#"
                CREATE TABLE IF NOT EXISTS verses (
                    id TEXT PRIMARY KEY,
                    segment_id TEXT NOT NULL,
                    verse_order INTEGER NOT NULL,
                    title_lang1 TEXT,
                    title_lang2 TEXT,
                    title_lang3 TEXT,
                    title_lang4 TEXT,
                    text_lang1 TEXT,
                    text_lang2 TEXT,
                    text_lang3 TEXT,
                    text_lang4 TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_verses_segment_id
                    ON verses(segment_id);
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 10,
            description: "add_template_override_id_to_slides",
            sql: "ALTER TABLE slides ADD COLUMN template_override_id TEXT;",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 11,
            description: "add_is_primary_to_presentations",
            sql: "ALTER TABLE presentations ADD COLUMN is_primary INTEGER NOT NULL DEFAULT 1;",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 12,
            description: "add_name_and_additional_info_to_gitsawes",
            sql: r#"
                ALTER TABLE gitsawes ADD COLUMN name TEXT;
                ALTER TABLE gitsawes ADD COLUMN additional_info TEXT;
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 13,
            description: "add_language_slots_5_to_8",
            sql: r#"
                ALTER TABLE variables ADD COLUMN value_lang5 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang6 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang7 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang8 TEXT NOT NULL DEFAULT '';
                ALTER TABLE verses ADD COLUMN title_lang5 TEXT;
                ALTER TABLE verses ADD COLUMN title_lang6 TEXT;
                ALTER TABLE verses ADD COLUMN title_lang7 TEXT;
                ALTER TABLE verses ADD COLUMN title_lang8 TEXT;
                ALTER TABLE verses ADD COLUMN text_lang5 TEXT;
                ALTER TABLE verses ADD COLUMN text_lang6 TEXT;
                ALTER TABLE verses ADD COLUMN text_lang7 TEXT;
                ALTER TABLE verses ADD COLUMN text_lang8 TEXT;
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 14,
            description: "unique_verse_per_segment_order",
            sql: r#"
                UPDATE verses SET verse_order = (
                    SELECT COUNT(*) FROM verses v2
                    WHERE v2.segment_id = verses.segment_id
                      AND (v2.verse_order < verses.verse_order
                           OR (v2.verse_order = verses.verse_order AND v2.rowid <= verses.rowid))
                );
                CREATE UNIQUE INDEX IF NOT EXISTS idx_verses_segment_order
                    ON verses(segment_id, verse_order);
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 15,
            description: "add_language_slots_9_to_24",
            sql: r#"
                ALTER TABLE variables ADD COLUMN value_lang9 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang10 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang11 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang12 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang13 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang14 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang15 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang16 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang17 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang18 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang19 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang20 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang21 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang22 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang23 TEXT NOT NULL DEFAULT '';
                ALTER TABLE variables ADD COLUMN value_lang24 TEXT NOT NULL DEFAULT '';
                ALTER TABLE verses ADD COLUMN title_lang9 TEXT;
                ALTER TABLE verses ADD COLUMN title_lang10 TEXT;
                ALTER TABLE verses ADD COLUMN title_lang11 TEXT;
                ALTER TABLE verses ADD COLUMN title_lang12 TEXT;
                ALTER TABLE verses ADD COLUMN title_lang13 TEXT;
                ALTER TABLE verses ADD COLUMN title_lang14 TEXT;
                ALTER TABLE verses ADD COLUMN title_lang15 TEXT;
                ALTER TABLE verses ADD COLUMN title_lang16 TEXT;
                ALTER TABLE verses ADD COLUMN title_lang17 TEXT;
                ALTER TABLE verses ADD COLUMN title_lang18 TEXT;
                ALTER TABLE verses ADD COLUMN title_lang19 TEXT;
                ALTER TABLE verses ADD COLUMN title_lang20 TEXT;
                ALTER TABLE verses ADD COLUMN title_lang21 TEXT;
                ALTER TABLE verses ADD COLUMN title_lang22 TEXT;
                ALTER TABLE verses ADD COLUMN title_lang23 TEXT;
                ALTER TABLE verses ADD COLUMN title_lang24 TEXT;
                ALTER TABLE verses ADD COLUMN text_lang9 TEXT;
                ALTER TABLE verses ADD COLUMN text_lang10 TEXT;
                ALTER TABLE verses ADD COLUMN text_lang11 TEXT;
                ALTER TABLE verses ADD COLUMN text_lang12 TEXT;
                ALTER TABLE verses ADD COLUMN text_lang13 TEXT;
                ALTER TABLE verses ADD COLUMN text_lang14 TEXT;
                ALTER TABLE verses ADD COLUMN text_lang15 TEXT;
                ALTER TABLE verses ADD COLUMN text_lang16 TEXT;
                ALTER TABLE verses ADD COLUMN text_lang17 TEXT;
                ALTER TABLE verses ADD COLUMN text_lang18 TEXT;
                ALTER TABLE verses ADD COLUMN text_lang19 TEXT;
                ALTER TABLE verses ADD COLUMN text_lang20 TEXT;
                ALTER TABLE verses ADD COLUMN text_lang21 TEXT;
                ALTER TABLE verses ADD COLUMN text_lang22 TEXT;
                ALTER TABLE verses ADD COLUMN text_lang23 TEXT;
                ALTER TABLE verses ADD COLUMN text_lang24 TEXT;
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 16,
            description: "add_updated_at_to_presentations",
            // Triggers, so every way of changing a kidase (edits, imports, replacing) records the date.
            sql: r#"
                ALTER TABLE presentations ADD COLUMN updated_at TEXT;
                CREATE TRIGGER presentations_updated AFTER UPDATE OF name, type, template_id, language_map, language_settings ON presentations
                WHEN OLD.name IS NOT NEW.name OR OLD.type IS NOT NEW.type OR OLD.template_id IS NOT NEW.template_id
                  OR OLD.language_map IS NOT NEW.language_map OR OLD.language_settings IS NOT NEW.language_settings
                BEGIN UPDATE presentations SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = NEW.id; END;
                CREATE TRIGGER slides_inserted AFTER INSERT ON slides
                BEGIN UPDATE presentations SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = NEW.presentation_id; END;
                CREATE TRIGGER slides_updated AFTER UPDATE ON slides
                BEGIN UPDATE presentations SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = NEW.presentation_id; END;
                CREATE TRIGGER slides_deleted AFTER DELETE ON slides
                BEGIN UPDATE presentations SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = OLD.presentation_id; END;
                CREATE TRIGGER variables_updated AFTER UPDATE ON variables
                BEGIN UPDATE presentations SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = NEW.presentation_id; END;
            "#,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 17,
            description: "updated_at_only_on_real_changes",
            // Saving the settings rewrites every value, also unchanged ones, with '' where a column was empty.
            sql: r#"
                DROP TRIGGER slides_updated;
                CREATE TRIGGER slides_updated AFTER UPDATE ON slides
                WHEN (ifnull(OLD.presentation_id, ''), ifnull(OLD.slide_order, ''), ifnull(OLD.line_id, ''), ifnull(OLD.title_json, ''), ifnull(OLD.blocks_json, ''), ifnull(OLD.notes, ''), ifnull(OLD.is_disabled, ''), ifnull(OLD.footer_json, ''), ifnull(OLD.is_dynamic, ''), ifnull(OLD.template_override_id, ''))
                  IS NOT (ifnull(NEW.presentation_id, ''), ifnull(NEW.slide_order, ''), ifnull(NEW.line_id, ''), ifnull(NEW.title_json, ''), ifnull(NEW.blocks_json, ''), ifnull(NEW.notes, ''), ifnull(NEW.is_disabled, ''), ifnull(NEW.footer_json, ''), ifnull(NEW.is_dynamic, ''), ifnull(NEW.template_override_id, ''))
                BEGIN UPDATE presentations SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = NEW.presentation_id; END;
                DROP TRIGGER variables_updated;
                CREATE TRIGGER variables_updated AFTER UPDATE ON variables
                WHEN (ifnull(OLD.name, ''), ifnull(OLD.value, ''), ifnull(OLD.value_lang1, ''), ifnull(OLD.value_lang2, ''), ifnull(OLD.value_lang3, ''), ifnull(OLD.value_lang4, ''), ifnull(OLD.value_lang5, ''), ifnull(OLD.value_lang6, ''), ifnull(OLD.value_lang7, ''), ifnull(OLD.value_lang8, ''), ifnull(OLD.value_lang9, ''), ifnull(OLD.value_lang10, ''), ifnull(OLD.value_lang11, ''), ifnull(OLD.value_lang12, ''), ifnull(OLD.value_lang13, ''), ifnull(OLD.value_lang14, ''), ifnull(OLD.value_lang15, ''), ifnull(OLD.value_lang16, ''), ifnull(OLD.value_lang17, ''), ifnull(OLD.value_lang18, ''), ifnull(OLD.value_lang19, ''), ifnull(OLD.value_lang20, ''), ifnull(OLD.value_lang21, ''), ifnull(OLD.value_lang22, ''), ifnull(OLD.value_lang23, ''), ifnull(OLD.value_lang24, ''))
                  IS NOT (ifnull(NEW.name, ''), ifnull(NEW.value, ''), ifnull(NEW.value_lang1, ''), ifnull(NEW.value_lang2, ''), ifnull(NEW.value_lang3, ''), ifnull(NEW.value_lang4, ''), ifnull(NEW.value_lang5, ''), ifnull(NEW.value_lang6, ''), ifnull(NEW.value_lang7, ''), ifnull(NEW.value_lang8, ''), ifnull(NEW.value_lang9, ''), ifnull(NEW.value_lang10, ''), ifnull(NEW.value_lang11, ''), ifnull(NEW.value_lang12, ''), ifnull(NEW.value_lang13, ''), ifnull(NEW.value_lang14, ''), ifnull(NEW.value_lang15, ''), ifnull(NEW.value_lang16, ''), ifnull(NEW.value_lang17, ''), ifnull(NEW.value_lang18, ''), ifnull(NEW.value_lang19, ''), ifnull(NEW.value_lang20, ''), ifnull(NEW.value_lang21, ''), ifnull(NEW.value_lang22, ''), ifnull(NEW.value_lang23, ''), ifnull(NEW.value_lang24, ''))
                BEGIN UPDATE presentations SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = NEW.presentation_id; END;
                CREATE TRIGGER variables_inserted AFTER INSERT ON variables
                BEGIN UPDATE presentations SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = NEW.presentation_id; END;
                CREATE TRIGGER variables_deleted AFTER DELETE ON variables
                BEGIN UPDATE presentations SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = OLD.presentation_id; END;
            "#,
            kind: MigrationKind::Up,
        },
    ];

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:kidase.db", migrations)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![greet])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
