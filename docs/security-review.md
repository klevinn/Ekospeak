# Security Review

## 1. Overview

This document records the security review conducted on Ekospeak, a Telegram-based translation assistant built with TypeScript, Node.js and the grammY framework.

The review focuses on application-level security, input validation, session management, callback handling, rate limiting, external API communication, dependency vulnerabilities and environment configuration.

The objective is to identify potential security weaknesses, assess existing safeguards and document improvements made during the review.

## 2. Review Scope

The following areas were reviewed:

- Input validation and request handling
- Translation session ownership and expiration
- Telegram callback data validation
- Rate limiting and resource management
- External API communication and error handling
- API credential management
- Dependency vulnerability assessment
- Environment variable and Git configuration

## 3. Security Controls

### 3.1 Input Validation

Translation requests are validated before being processed by external providers.

Existing safeguards include:

- Validation of translation text and language codes.
- Maximum input length restrictions.
- Context length restrictions.
- Supported source and target language checks.
- Validation of custom translation instructions.
- Rejection of invalid or unsupported requests.

Word breakdown requests also pass through translation request validation before being processed.

### 3.2 Session Management

Translation sessions use UUID-based identifiers and are associated with individual Telegram users.

Existing safeguards include:

- Session ownership verification.
- Session expiration after a defined period.
- Maximum session storage limits.
- Periodic cleanup of expired sessions.
- Rejection of invalid or inaccessible session identifiers.

Session ownership checks prevent users from accessing another user's translation session through manipulated callback data.

### 3.3 Callback Validation

Telegram callback data is validated before application actions are executed.

Existing safeguards include:

- Strict callback format validation.
- Explicitly accepted callback action types.
- UUID format validation.
- Language code validation.
- Tone and refinement option validation.
- Pagination parameter validation.

This reduces the risk of malformed or unexpected callback data reaching application logic.

### 3.4 Rate Limiting

Rate limiting is implemented to restrict excessive translation operations.

The current configuration includes:

- Five requests per minute.
- Twenty requests per hour.
- One concurrent operation per user.

Rate limits are applied to translation-related operations, including word breakdown and refinement requests.

Active request counters are released after operations complete, including when errors occur.

### 3.5 External API Security

Ekospeak communicates with external translation providers, primarily DeepL, with MyMemory used as a fallback.

Existing safeguards include:

- Fixed HTTPS API endpoints.
- API credentials supplied through authorization headers.
- Request timeouts.
- Bounded retry behaviour for selected transient errors.
- HTTP status validation.
- JSON response validation.
- Translation result validation.
- Validation of expected word translation counts.

The application avoids logging API credentials or translation content directly.

### 3.6 Dependency Security

An npm dependency audit was conducted using:

`npm audit`

**Result:** 0 reported vulnerabilities.

This indicates that the audit did not identify known vulnerabilities in the installed dependency tree at the time of review.

It does not guarantee that all dependencies are free from security issues.

### 3.7 Environment Configuration

Environment variables are used to manage API credentials and configuration.

The following configuration practices are used:

- Real environment files are excluded from version control.
- API credentials are not hardcoded into source files.
- An `.env.example` file documents the required environment variables without containing real credentials.

## 4. Findings and Improvements

| Area | Finding | Action |
|---|---|---|
| Input validation | Requests are validated before processing. | Existing controls retained. |
| Session management | User ownership and expiry checks are implemented. | Existing controls retained. |
| Callback validation | Callback formats and parameters are validated. | Existing controls retained. |
| Rate limiting | Translation operations have per-user limits. | Existing controls retained. |
| Provider error handling | External error messages could enter application logs. | Replaced provider-supplied messages with controlled internal messages. |
| Logging | Raw external error objects were logged during language cache fallback. | Removed unnecessary raw error-object logging. |
| API communication | User translation text is sent to external providers. | Privacy implications documented. |
| Dependency security | No known vulnerabilities reported by npm audit. | Audit result recorded. |
| Environment configuration | Example configuration was not previously documented. | `.env.example` introduced. |

## 5. Known Limitations

The review identified several limitations that remain relevant to the current architecture.

### In-Memory State

Sessions, rate limits and other temporary application state are stored in memory.

Consequently:
- State is lost when the application restarts.
- Multiple application instances do not share session or rate-limit state.
- Rate limiting is not globally enforced across multiple instances.

### External Provider Dependency

Translation requests may be processed by external services.

DeepL failures can trigger automatic fallback to MyMemory for selected errors. This means translation text may be transmitted to more than one external provider.

### External API Availability

Ekospeak depends on external provider availability, network connectivity and API usage limits.

Request timeouts, retries and fallback behaviour reduce the impact of temporary failures but cannot eliminate provider-related downtime.

### Privacy Considerations

Translation text is transmitted to external providers to fulfil translation requests.

Users should be informed of this data flow through appropriate privacy documentation.