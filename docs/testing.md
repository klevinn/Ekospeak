# Testing

## 1. Overview

EkoSpeak uses automated testing to verify the correctness, reliability and expected behaviour of its core functionality.

Testing focuses on validating individual components, checking interactions between services, and ensuring that invalid or unexpected inputs are handled safely.

The testing strategy covers:

- Input validation
- Translation service reliability
- API response handling
- Word breakdown
- Transliteration
- Session management
- Callback validation
- Rate limiting

## 2. Testing Approach

### Unit Testing

Unit tests verify individual functions and modules independently.

Areas covered include:

| Component | What is tested |
|---|---|
| Input validation | Valid and invalid translation requests |
| Callback validation | Callback formats, UUIDs and invalid payloads |
| Session management | Session creation, expiration and ownership |
| Rate limiter | Request limits, concurrent requests and cleanup |
| Word tokenisation | Word separation and token handling |

### Integration and API Testing

Integration-oriented tests verify that different parts of the application work together as expected.

EkoSpeak also includes translation and provider-related tests covering:

- Translation service behaviour.
- DeepL response handling.
- MyMemory fallback behaviour.
- API errors and timeouts.
- Unexpected or malformed responses.

Tests involving live external APIs depend on network availability and provider access. They should be distinguished from deterministic tests that use mocked responses.

### Edge Case Testing

Additional tests cover scenarios that could cause unexpected behaviour.

Examples include:

- Empty or invalid input.
- Unsupported language combinations.
- Malformed API responses.
- Network failures and timeouts.
- Invalid or expired session identifiers.
- Callbacks containing unexpected values.
- Requests exceeding rate limits.
- Repeated release of rate-limit resources.

## 3. Running Tests

The project uses TypeScript-based test scripts executed through `tsx`.

Run the main test suite:

```bash
npm test
```

Run the dedicated security-related test suites:

```bash
npm run test:security
```

Run the TypeScript build:

```bash
npm run build
```

The build checks that the application compiles successfully under the project's TypeScript configuration.

## 4. Test Organisation

The tests are organised around the functionality they verify.

Relevant test files include:

- `src/test/test-runner.ts`
- `src/test/translation-session-tests.ts`
- `src/test/callback-validation-tests.ts`
- `src/test/rate-limiter-tests.ts`

The main test runner covers translation-related functionality, validation, API reliability, word breakdown, transliteration and rate limiting.

Dedicated test files provide additional coverage for session management, callback validation and rate limiting.

## 5. Testing Limitations

Although automated tests help identify regressions and unexpected behaviour, they do not guarantee that every possible failure has been covered.

Some limitations include:

- External API behaviour can change independently of the application.
- Live API tests depend on network availability and valid credentials.
- Automated tests cannot fully reproduce every Telegram interaction.
- In-memory session and rate-limit behaviour is not equivalent to testing a persistent multi-instance deployment.
- Passing tests do not guarantee that the application is free from defects.

Further testing can be introduced as EkoSpeak evolves.

## 6. Future Improvements

Potential improvements to the testing process include:

- Measuring test coverage.
- Expanding integration tests.
- Automating tests through GitHub Actions.
- Introducing regression tests whenever new bugs are discovered.
- Testing deployment and operational behaviour.

The objective is to maintain a reliable application while keeping the testing process practical and maintainable.