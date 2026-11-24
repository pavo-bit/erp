# SSVM Family — Parent Android Application

Official Flutter companion application for SSVM ERP parents and guardians.

## Project identity

- Flutter package: \`ssvm_parent_app\`
- Android application ID: \`org.ssvm.parent\`
- Existing Android Gradle project and package identity are preserved.
- The app uses the shared SSVM ERP REST API, not direct ERP Admin or PostgreSQL access.

## Current experience

- Animated SSVM Family splash screen.
- Parent sign-in using registered Indian mobile number or email and password.
- Authenticator TOTP/recovery-code verification when account MFA is enabled.
- Secure session restoration using Android encrypted storage.
- Family selector for verified linked children.
- Family-wide home overview across all verified children, per-child summary cards, an All children / selected-child context switch, Personal Board, Favourite Menu, dashboard actions and published school updates.
- Attendance calendar, guardian fee ledger, homework, published results, timetable, notices, transport, behaviour, private messaging, profile/settings and secure sign-out.
- Loading, error and honest empty states rather than fabricated school records.

## Run on Android emulator

From the repository root:

\`\`\`bash
cd "parent application"
flutter pub get
flutter run
\`\`\`

Default API endpoint: \`http://10.0.2.2:5000/api/v1\`.

## Run on a physical Android device

The phone and development computer must be on a reachable network. Pass the development computer's LAN address:

\`\`\`bash
flutter run --dart-define=API_BASE_URL=http://192.168.x.x:5000/api/v1
\`\`\`

Use the actual LAN IP and ensure the backend is listening on the appropriate interface and firewall allows access. The emulator-only \`10.0.2.2\` address does not work on physical phones.

For production, configure an HTTPS endpoint:

\`\`\`bash
flutter build apk --release --dart-define=API_BASE_URL=https://<your-erp-api-host>/api/v1
\`\`\`

## Authentication

The backend issues the audience-specific cookies \`school_access_token\` and \`school_refresh_token\`, not a JSON access-token field. The app captures the cookies, stores them using Android encrypted storage, uses the access token as a Bearer credential for regular calls, and sends the refresh cookie to the existing refresh/logout routes.

Mobile login is registered mobile number + password. When account MFA is enabled, the app asks for the configured authenticator code or recovery code. SMS OTP delivery is not implemented.

## Functional boundaries

- Fee balances and invoices are visible from the guardian fee ledger. Direct in-app payment is disabled until the ERP owner approves the Android payment-channel policy; this app does not invent a second payment flow.
- Parent leave submission is not an authorised backend workflow yet. The attendance screen explains the school-office route.
- Live bus location is not presented unless the allocated vehicle has actual GPS telemetry.
- Hostel allocation/details are not connected yet: this backend repository currently exposes no verified parent-facing hostel allocation endpoint.
- Messaging can be read where the parent is a thread participant; message sending is not enabled in this first mobile release.

## Local verification

\`\`\`bash
flutter analyze
flutter test
flutter build apk --debug
\`\`\`

Do not commit \`local.properties\`, credentials, signing keys, build outputs or generated dependencies.
