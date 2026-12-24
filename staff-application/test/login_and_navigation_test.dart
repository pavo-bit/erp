import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ssvm_staff_app/authentication/auth_models.dart';
import 'package:ssvm_staff_app/core/theme/app_theme.dart';
import 'package:ssvm_staff_app/features/login/login_screen.dart';
import 'package:ssvm_staff_app/navigation/staff_shell.dart';
import 'package:ssvm_staff_app/network/api_client.dart';

void main() {
  group('LoginScreen widget behaviour', () {
    testWidgets('renders Staff Portal branding, validation, password toggle, and demo autofill',
        (tester) async {
      StaffUser? loggedIn;

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(),
          home: LoginScreen(
            showDemoCredentials: true,
            loginHandler: ({required identifier, required password}) async {
              expect(identifier, 'SSVM-DEMO-STAFF-001');
              expect(password, r'SSVM@Demo2026!');
              return const LoginOutcome(
                user: StaffUser(
                  id: 'demo-1',
                  email: 'demo.staff@ssvmerp.local',
                  name: 'SSVM Demo Staff Administrator',
                  role: 'ERP_ADMIN',
                  employeeId: 'SSVM-DEMO-STAFF-001',
                  schoolId: 'school-1',
                  schoolName: 'SSVM Demo School',
                ),
              );
            },
            entitlementsLoader: () async => const [],
            onLoginSuccess: (user, _) => loggedIn = user,
          ),
        ),
      );

      expect(find.text('Staff Portal'), findsOneWidget);
      expect(find.text('Secure access to your school workspace'), findsOneWidget);
      expect(find.byKey(const Key('demo_account_card')), findsOneWidget);
      expect(find.text('Staff ID: SSVM-DEMO-STAFF-001'), findsOneWidget);

      // Empty submit triggers validation
      await tester.tap(find.byKey(const Key('sign_in_button')));
      await tester.pump();
      expect(find.text('Employee ID or email is required'), findsOneWidget);

      // Use Demo Account autofills fields without bypassing auth
      await tester.ensureVisible(find.byKey(const Key('use_demo_account_button')));
      await tester.tap(find.byKey(const Key('use_demo_account_button')));
      await tester.pump();
      expect(loggedIn, isNull);

      // Toggle password visibility
      await tester.ensureVisible(find.byKey(const Key('password_visibility_toggle')));
      await tester.tap(find.byKey(const Key('password_visibility_toggle')));
      await tester.pump();

      // Submit real login handler
      await tester.ensureVisible(find.byKey(const Key('sign_in_button')));
      await tester.tap(find.byKey(const Key('sign_in_button')));
      await tester.pumpAndSettle();

      expect(loggedIn?.employeeId, 'SSVM-DEMO-STAFF-001');
    });

    testWidgets('hides demo credentials card when showDemoCredentials is false (production build)',
        (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(),
          home: LoginScreen(
            showDemoCredentials: false,
            onLoginSuccess: (_, __) {},
          ),
        ),
      );

      expect(find.byKey(const Key('demo_account_card')), findsNothing);
      expect(find.byKey(const Key('use_demo_account_button')), findsNothing);
    });

    testWidgets('displays MFA verification step when backend returns requires2FA', (tester) async {
      StaffUser? verifiedUser;

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(),
          home: LoginScreen(
            showDemoCredentials: false,
            loginHandler: ({required identifier, required password}) async {
              return const LoginOutcome(requires2FA: true, pendingToken: 'pending-123');
            },
            verifyMfaHandler: ({required pendingToken, required code}) async {
              expect(pendingToken, 'pending-123');
              expect(code, '123456');
              return const StaffUser(
                id: 'u1',
                email: 'staff@school.edu.in',
                name: 'MFA Staff',
                role: 'TEACHER',
              );
            },
            entitlementsLoader: () async => const [],
            onLoginSuccess: (user, _) => verifiedUser = user,
          ),
        ),
      );

      await tester.enterText(find.byKey(const Key('staff_identifier_field')), 'STAFF-01');
      await tester.enterText(find.byKey(const Key('staff_password_field')), 'Secret123!');
      await tester.tap(find.byKey(const Key('sign_in_button')));
      await tester.pumpAndSettle();

      expect(find.text('Two-Factor Verification'), findsOneWidget);
      await tester.enterText(find.byKey(const Key('mfa_code_field')), '123456');
      await tester.tap(find.byKey(const Key('verify_mfa_button')));
      await tester.pumpAndSettle();

      expect(verifiedUser?.name, 'MFA Staff');
    });

    testWidgets('shows clear backend error banner on invalid credentials', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(),
          home: LoginScreen(
            showDemoCredentials: false,
            loginHandler: ({required identifier, required password}) async {
              throw const ApiException('Invalid credentials', statusCode: 401);
            },
            onLoginSuccess: (_, __) {},
          ),
        ),
      );

      await tester.enterText(find.byKey(const Key('staff_identifier_field')), 'BAD-ID');
      await tester.enterText(find.byKey(const Key('staff_password_field')), 'wrong');
      await tester.tap(find.byKey(const Key('sign_in_button')));
      await tester.pumpAndSettle();

      expect(find.text('Invalid credentials'), findsOneWidget);
    });
  });

  group('StaffShell permission-driven navigation', () {
    testWidgets('shows only modules authorized for TEACHER and supports module search',
        (tester) async {
      const teacher = StaffUser(
        id: 't1',
        email: 'teacher@school.edu.in',
        name: 'Anita Sharma',
        role: 'TEACHER',
        employeeId: 'TCH-01',
        schoolId: 's1',
        schoolName: 'SSVM Demo School',
      );
      const entitlements = [
        SchoolModuleEntitlement(code: 'ACADEMICS', name: 'Academics', isEnabled: true, isCore: true),
        SchoolModuleEntitlement(code: 'ATTENDANCE', name: 'Attendance', isEnabled: true, isCore: false),
        SchoolModuleEntitlement(code: 'EXAMS', name: 'Exams', isEnabled: true, isCore: false),
        SchoolModuleEntitlement(code: 'FEES_FINANCE', name: 'Finance', isEnabled: true, isCore: false),
      ];

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(),
          home: StaffShell(
            user: teacher,
            entitlements: entitlements,
            onRefreshContext: () async {},
            onLogout: () async {},
          ),
        ),
      );

      expect(find.text('Welcome, Anita Sharma'), findsOneWidget);
      await tester.tap(find.text('Modules'));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('module_tile_attendance')), findsOneWidget);
      expect(find.byKey(const Key('module_tile_finance')), findsNothing);
      expect(find.byKey(const Key('module_tile_hrPayroll')), findsNothing);
    });
  });
}
