// Existing workers can adopt the new configuration without switching databases.
// Carry over only explicitly named settings. Keep all private values on the server.
export function inheritSettings(env) {
  const prefix = env.MATCHMAPPE_PREVIOUS_ENV;
  if (!prefix || !/^[A-Z][A-Z0-9]*_$/.test(prefix)) return;
  const keys = ['DB', 'SCHEDULE', 'HOST', 'IMPORT_COUNTS', 'DE_INDEX', 'DE_SUMMARIES',
    'AI_ORIGIN', 'AI_REVIEW', 'AI_LEDGER', 'PILOT_TOKEN', 'TAILOR'];
  for (const setting of keys) {
    const previous = env[prefix + setting];
    if (previous !== undefined) env['MATCHMAPPE_' + setting] ??= previous;
  }
}

inheritSettings(process.env);
