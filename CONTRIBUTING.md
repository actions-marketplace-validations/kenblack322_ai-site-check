# Contributing

Thanks for helping. Small, focused pull requests are easiest to review.

## Setup

```
npm install
npx playwright install chromium
npm test
```

## Guidelines

- Keep every check passive: public GET or HEAD requests only, no payloads, no brute force, nothing submitted.
- Never print secrets. Keys are redacted, file contents and header values are never shown.
- Add a test for each new check, including a false positive case.
- A new finding needs a plain-English explanation and a ready-to-paste fix prompt.
- Run `npm test` before opening the pull request.

## Reporting bugs and ideas

Use the issue templates. For security problems see [SECURITY.md](SECURITY.md).
