UPDATE "stores"
SET "bot_ui_config_json" = jsonb_set(
  "bot_ui_config_json",
  '{catalogPageSize}',
  '10'::jsonb,
  true
)
WHERE NOT ("bot_ui_config_json" ? 'catalogPageSize')
  OR ("bot_ui_config_json"->>'catalogPageSize') IN ('1', '4');
