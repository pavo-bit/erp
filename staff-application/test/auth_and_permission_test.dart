import 'package:flutter_test/flutter_test.dart';
import 'package:ssvm_staff_app/authentication/auth_models.dart';
import 'package:ssvm_staff_app/authorization/permission_service.dart';

void main() {
  group('PermissionService & RBAC/Entitlement enforcement', () {
    const allEnabled = [
      SchoolModuleEntitlement(code: 'ACADEMICS', name: 'Academics', isEnabled: true, isCore: true),
      SchoolModuleEntitlement(code: 'FEES_FINANCE', name: 'Fees & Finance', isEnabled: true, isCore: false),
      SchoolModuleEntitlement(code: 'HR_PAYROLL', name: 'HR & Payroll', isEnabled: true, isCore: false),
      SchoolModuleEntitlement(code: 'TRANSPORT', name: 'Transport', isEnabled: true, isCore: false),
      SchoolModuleEntitlement(code: 'HOSTEL', name: 'Hostel', isEnabled: true, isCore: false),
      SchoolModuleEntitlement(code: 'LIBRARY', name: 'Library', isEnabled: true, isCore: false),
      SchoolModuleEntitlement(code: 'INVENTORY', name: 'Inventory', isEnabled: true, isCore: false),
      SchoolModuleEntitlement(code: 'COMMUNICATIONS', name: 'Communications', isEnabled: true, isCore: false),
      SchoolModuleEntitlement(code: 'EXAMS', name: 'Exams', isEnabled: true, isCore: false),
      SchoolModuleEntitlement(code: 'ATTENDANCE', name: 'Attendance', isEnabled: true, isCore: false),
    ];

    test('ERP_ADMIN receives all 20 school-level modules when enabled', () {
      const admin = StaffUser(
        id: 'u1',
        email: 'demo.staff@ssvmerp.local',
        name: 'SSVM Demo Staff Administrator',
        role: 'ERP_ADMIN',
        employeeId: 'SSVM-DEMO-STAFF-001',
        schoolId: 's1',
        schoolName: 'SSVM Demo School',
      );

      final visible = PermissionService.visibleModules(user: admin, entitlements: allEnabled);
      expect(visible.length, kStaffModuleCatalogue.length);
    });

    test('Disabled SchoolModule hides module even for ERP_ADMIN', () {
      const admin = StaffUser(
        id: 'u1',
        email: 'admin@school.edu.in',
        name: 'Admin',
        role: 'ERP_ADMIN',
        schoolId: 's1',
      );
      const entitlements = [
        SchoolModuleEntitlement(code: 'HOSTEL', name: 'Hostel', isEnabled: false, isCore: false),
        SchoolModuleEntitlement(code: 'TRANSPORT', name: 'Transport', isEnabled: true, isCore: false),
      ];

      final hostel = kStaffModuleCatalogue.firstWhere((m) => m.id == StaffModuleId.hostel);
      final transport = kStaffModuleCatalogue.firstWhere((m) => m.id == StaffModuleId.transport);

      expect(
        PermissionService.canAccessModule(user: admin, module: hostel, entitlements: entitlements),
        isFalse,
      );
      expect(
        PermissionService.canAccessModule(user: admin, module: transport, entitlements: entitlements),
        isTrue,
      );
    });

    test('SUPER_ADMIN, PARENT, STUDENT, ALUMNI, and inactive users are blocked from all modules', () {
      for (final role in const ['SUPER_ADMIN', 'PARENT', 'STUDENT', 'ALUMNI']) {
        final user = StaffUser(id: 'u-$role', email: '$role@test.com', name: role, role: role);
        expect(PermissionService.visibleModules(user: user, entitlements: allEnabled), isEmpty);
      }

      const inactive = StaffUser(
        id: 'u-inactive',
        email: 'inactive@test.com',
        name: 'Inactive',
        role: 'ERP_ADMIN',
        isActive: false,
      );
      expect(PermissionService.visibleModules(user: inactive, entitlements: allEnabled), isEmpty);
    });

    test('CUSTOM_STAFF only sees modules matching granted backend permissions', () {
      const custom = StaffUser(
        id: 'u-custom',
        email: 'custom@school.edu.in',
        name: 'Custom Staff',
        role: 'CUSTOM_STAFF',
        permissions: ['library.read', 'communications.write'],
      );

      final visibleIds = PermissionService.visibleModules(user: custom, entitlements: allEnabled)
          .map((m) => m.id)
          .toSet();

      expect(visibleIds, containsAll([StaffModuleId.dashboard, StaffModuleId.library, StaffModuleId.notices]));
      expect(visibleIds, isNot(contains(StaffModuleId.finance)));
      expect(visibleIds, isNot(contains(StaffModuleId.hrPayroll)));
      expect(visibleIds, isNot(contains(StaffModuleId.settings)));
    });
  });
}
