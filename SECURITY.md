# Security policy

## Supported versions

Only the latest release on npm (`ai-site-check`) and the hosted MCP server at https://misharin.dev/mcp get security fixes.

## Reporting a vulnerability

Please report it privately through GitHub: open the **Security** tab of this repository and choose **Report a vulnerability**. Do not open a public issue.

You can expect a first reply within 3 working days. If the report is confirmed, a fix is released as soon as possible and you are credited in the release notes unless you prefer otherwise.

## Scope

- The CLI, the local MCP server and the GitHub Action in this repository.
- The hosted MCP server and the web tools at misharin.dev.

The scanner is passive by design. Reports that it can be made to send requests to private networks, leak header values, keys or file contents, or run actions on a checked site are especially welcome.
