# SSVM ERP — Dedicated Parent Companion Android Application

Official Flutter-based companion Android application for SSVM ERP parents and guardians.

---

## 1. Overview & Capabilities

The Parent Android Application connects to the SSVM ERP REST API and provides parents with:
- **Parent Account Authentication**: Login with session persistence, role verification, and auto-login.
- **Multi-Child Switcher**: Easily switch between enrolled children (e.g., `Aarav Sharma`) with persistent state.
- **Attendance Monitoring**: Real-time roll-call stats, monthly attendance percentage, presence breakdown, and leave records.
- **Fee Ledger & Payments**: View fee breakdown, paid receipts, dues, and integration hooks for payment settlement.
- **Academics & Gradebook**: Exam term reports, subject-wise marks, ranks, and performance indicators.
- **Circulars & Notices**: Push notices, official circulars, event announcements, and holiday schedules.

---

## 2. Directory Structure

```
parent application/
├── .metadata                  # Flutter project metadata
├── .gitignore                 # Flutter & Android ignore definitions
├── analysis_options.yaml      # Dart analysis and linter rules
├── pubspec.yaml               # Flutter package configuration & dependencies
├── README.md                  # This documentation
├── android/                   # Native Android platform shell
│   ├── build.gradle           # Root Gradle build script
│   ├── settings.gradle        # Gradle project settings
│   └── app/
│       ├── build.gradle       # App module Gradle build (compileSdk 34, minSdk 21)
│       └── src/main/
│           ├── AndroidManifest.xml # Android permissions and activity
│           ├── kotlin/org/ssvm/parent/MainActivity.kt # Main Flutter activity
│           └── res/           # Android resources, styles, launch screen
└── lib/                       # Flutter Application Source Code
    ├── main.dart              # App bootstrap and authentication router
    ├── core/
    │   ├── config/            # API endpoints & network config
    │   ├── services/          # HTTP client & secure storage services
    │   └── theme/             # SSVM ERP design system & colors
    ├── models/                # Typed data models (User, Student, Attendance, Fee, Academics)
    ├── widgets/               # Reusable UI components (Child switcher, Metric cards)
    └── screens/               # App screens (Login, Dashboard, Attendance, Fees, Academics, Notices)
```

---

## 3. Environment Setup & Prerequisites

### Step 1: Install Flutter SDK (if not already installed)
1. Download Flutter SDK for Windows from [flutter.dev](https://docs.flutter.dev/get-started/install/windows).
2. Extract the zip file (e.g., to `C:\src\flutter`).
3. Add `C:\src\flutter\bin` to your Windows user or system `PATH` environment variable.
4. Verify installation in PowerShell:
   ```bash
   flutter doctor
   ```

### Step 2: Install Android Studio / Android SDK
1. Install [Android Studio](https://developer.android.com/studio).
2. Through Android Studio SDK Manager, ensure:
   - Android SDK Command-line Tools
   - Android SDK Platform-Tools
   - Android 14.0 (API 34) SDK Platform

---

## 4. Running the Application

### 1. Install Dependencies
Navigate to the `parent application` directory and fetch Dart packages:
```bash
cd "parent application"
flutter pub get
```

### 2. Configure Backend API Endpoint
Edit `lib/core/config/api_config.dart` to match your target environment:
- **Android Emulator**: `http://10.0.2.2:5000/api/v1` (Default)
- **Physical Device**: `http://<YOUR_COMPUTER_LAN_IP>:5000/api/v1`
- **Web / Desktop**: `http://localhost:5000/api/v1`

### 3. Launch the App
Start an Android emulator or connect an Android device with USB debugging enabled, then run:
```bash
flutter run
```

---

## 5. Default Demo Credentials
- **Email:** `parent@ssvm-cuttack.org`
- **Password:** `Password@123`
- **Linked Student:** `Aarav Sharma` (Class 10-A, Roll: 101)

*(A quick-fill button is available directly on the login screen for one-tap sign-in).*

---

## 6. Building Production Release APK

To generate a standalone release APK:
```bash
flutter build apk --release
```
The output APK will be generated at:
`parent application/build/app/outputs/flutter-apk/app-release.apk`
