import pg from 'pg';

// Return DATE columns as plain 'YYYY-MM-DD' strings.
// By default pg converts them to JS Date objects, which can shift the day across timezones.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
