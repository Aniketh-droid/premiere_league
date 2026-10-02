"""Copy to ingest/secrets.py (gitignored) only if you use the paid Parse.bot fallback.
FotMob's own API is free and is used first; the site itself never calls either.
The PARSE_API_KEY environment variable, if set, takes precedence."""
PARSE_API_KEY = None
