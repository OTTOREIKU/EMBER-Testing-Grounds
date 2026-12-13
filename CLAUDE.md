# Notes for anyone (or any AI assistant) changing this repo

This repository is public.

- Never put personal folder paths in the repo: no `E:\...`, `C:\Users\...`,
  `/Users/...`, `/home/...` or any other path from a contributor's own
  computer. Not in code, comments, docs, tests or data. Find files relative to
  the repo (for example `Path(__file__).parent`) or read the location from an
  environment variable instead. (OTTO, 2026-12-13)
- Never commit secrets: API keys, tokens, passwords, `.env` files or server
  details.
