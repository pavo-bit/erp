import 'package:flutter/material.dart';
import '../authentication/auth_models.dart';

enum StaffModuleId {
  dashboard,
  students,
  guardians,
  admissions,
  sessions,
  classes,
  promotion,
  attendance,
  exams,
  finance,
  hrPayroll,
  transport,
  hostel,
  library,
  assets,
  notices,
  discipline,
  documents,
  reports,
  settings,
}

class StaffModuleDescriptor {
  final StaffModuleId id;
  final String title;
  final String subtitle;
  final String category;
  final String? entitlementCode;
  final String? permissionModule;
  final IconData icon;

  const StaffModuleDescriptor({
    required this.id,
    required this.title,
    required this.subtitle,
    required this.category,
    this.entitlementCode,
    this.permissionModule,
    required this.icon,
  });
}

/// Authoritative school-level ERP Admin module catalogue for the Staff App.
/// Super Admin platform modules are intentionally absent.
const List<StaffModuleDescriptor> kStaffModuleCatalogue = [
  StaffModuleDescriptor(
    id: StaffModuleId.dashboard,
    title: 'Overview Dashboard',
    subtitle: 'Live school metrics & active session',
    category: 'Workspace',
    icon: Icons.dashboard_outlined,
  ),
  StaffModuleDescriptor(
    id: StaffModuleId.admissions,
    title: 'Admissions & Pipeline',
    subtitle: 'Applications & bulk enrollment batches',
    category: 'Admissions & Students',
    entitlementCode: 'ACADEMICS',
    permissionModule: 'admissions',
    icon: Icons.how_to_reg_outlined,
  ),
  StaffModuleDescriptor(
    id: StaffModuleId.students,
    title: 'Student Directory',
    subtitle: 'Search & inspect enrolled students',
    category: 'Admissions & Students',
    entitlementCode: 'ACADEMICS',
    permissionModule: 'students',
    icon: Icons.school_outlined,
  ),
  StaffModuleDescriptor(
    id: StaffModuleId.guardians,
    title: 'Guardians & Reviews',
    subtitle: 'Family links & ambiguity review queue',
    category: 'Admissions & Students',
    entitlementCode: 'ACADEMICS',
    permissionModule: 'students',
    icon: Icons.family_restroom_outlined,
  ),
  StaffModuleDescriptor(
    id: StaffModuleId.sessions,
    title: 'Academic Sessions',
    subtitle: 'Manage terms & active school year',
    category: 'Academics',
    entitlementCode: 'ACADEMICS',
    permissionModule: 'academics',
    icon: Icons.calendar_month_outlined,
  ),
  StaffModuleDescriptor(
    id: StaffModuleId.classes,
    title: 'Classes & Sections',
    subtitle: 'Standards, shifts & capacities',
    category: 'Academics',
    entitlementCode: 'ACADEMICS',
    permissionModule: 'academics',
    icon: Icons.class_outlined,
  ),
  StaffModuleDescriptor(
    id: StaffModuleId.promotion,
    title: 'Student Promotion',
    subtitle: 'Year-end enrollment transitions & batches',
    category: 'Academics',
    entitlementCode: 'ACADEMICS',
    permissionModule: 'academics',
    icon: Icons.trending_up_outlined,
  ),
  StaffModuleDescriptor(
    id: StaffModuleId.attendance,
    title: 'Attendance Register',
    subtitle: 'Daily student roll-call & summaries',
    category: 'Academics',
    entitlementCode: 'ATTENDANCE',
    permissionModule: 'attendance',
    icon: Icons.fact_check_outlined,
  ),
  StaffModuleDescriptor(
    id: StaffModuleId.exams,
    title: 'Examinations & Marks',
    subtitle: 'Exam schedules & published results',
    category: 'Examinations',
    entitlementCode: 'EXAMS',
    permissionModule: 'examinations',
    icon: Icons.assignment_outlined,
  ),
  StaffModuleDescriptor(
    id: StaffModuleId.finance,
    title: 'Fees & Finance Ledger',
    subtitle: 'Invoices, collections & receipts',
    category: 'Finance',
    entitlementCode: 'FINANCE',
    permissionModule: 'finance',
    icon: Icons.account_balance_wallet_outlined,
  ),
  StaffModuleDescriptor(
    id: StaffModuleId.hrPayroll,
    title: 'HR & Payroll',
    subtitle: 'Employees, salary runs & approvals',
    category: 'Human Resources',
    entitlementCode: 'HR_PAYROLL',
    permissionModule: 'hr_payroll',
    icon: Icons.payments_outlined,
  ),
  StaffModuleDescriptor(
    id: StaffModuleId.transport,
    title: 'Transport Fleet & Queue',
    subtitle: 'Routes, capacity & facility requests',
    category: 'Campus Operations',
    entitlementCode: 'TRANSPORT',
    permissionModule: 'transport',
    icon: Icons.directions_bus_outlined,
  ),
  StaffModuleDescriptor(
    id: StaffModuleId.hostel,
    title: 'Hostel & Dormitory',
    subtitle: 'Rooms, bed capacity & allocations',
    category: 'Campus Operations',
    entitlementCode: 'HOSTEL',
    permissionModule: 'hostel',
    icon: Icons.bed_outlined,
  ),
  StaffModuleDescriptor(
    id: StaffModuleId.library,
    title: 'Library Catalogue',
    subtitle: 'Books, ISBNs & circulation',
    category: 'Campus Operations',
    entitlementCode: 'LIBRARY',
    permissionModule: 'library',
    icon: Icons.local_library_outlined,
  ),
  StaffModuleDescriptor(
    id: StaffModuleId.assets,
    title: 'Assets & Inventory',
    subtitle: 'School equipment & stock',
    category: 'Campus Operations',
    entitlementCode: 'INVENTORY',
    permissionModule: 'inventory',
    icon: Icons.inventory_2_outlined,
  ),
  StaffModuleDescriptor(
    id: StaffModuleId.notices,
    title: 'Notices & Communications',
    subtitle: 'School circulars & announcements',
    category: 'Communications & Governance',
    entitlementCode: 'COMMUNICATIONS',
    permissionModule: 'communications',
    icon: Icons.campaign_outlined,
  ),
  StaffModuleDescriptor(
    id: StaffModuleId.discipline,
    title: 'Discipline Records',
    subtitle: 'Incidents & student conduct',
    category: 'Communications & Governance',
    entitlementCode: 'ACADEMICS',
    permissionModule: 'discipline',
    icon: Icons.gavel_outlined,
  ),
  StaffModuleDescriptor(
    id: StaffModuleId.documents,
    title: 'Document Repository',
    subtitle: 'Private admission & student records',
    category: 'Communications & Governance',
    entitlementCode: 'ACADEMICS',
    permissionModule: 'documents',
    icon: Icons.folder_shared_outlined,
  ),
  StaffModuleDescriptor(
    id: StaffModuleId.reports,
    title: 'Institutional Reports',
    subtitle: 'School analytics & summaries',
    category: 'Communications & Governance',
    entitlementCode: 'ACADEMICS',
    permissionModule: 'reports',
    icon: Icons.bar_chart_outlined,
  ),
  StaffModuleDescriptor(
    id: StaffModuleId.settings,
    title: 'School Operational Settings',
    subtitle: 'Institutional SaaS preferences',
    category: 'Administration',
    permissionModule: 'settings',
    icon: Icons.tune_outlined,
  ),
];

class PermissionService {
  static List<StaffModuleDescriptor> visibleModules({
    required StaffUser user,
    required List<SchoolModuleEntitlement> entitlements,
  }) {
    return kStaffModuleCatalogue
        .where(
          (m) => canAccessModule(
            user: user,
            module: m,
            entitlements: entitlements,
          ),
        )
        .toList();
  }

  /// Evaluates whether the authenticated staff user is permitted to access a module,
  /// respecting both school-level RBAC/capabilities and SchoolModule entitlements.
  static bool canAccessModule({
    required StaffUser user,
    required StaffModuleDescriptor module,
    required List<SchoolModuleEntitlement> entitlements,
  }) {
    if (!user.isActive) return false;
    if (user.role == 'SUPER_ADMIN' || user.role == 'PARENT' || user.role == 'STUDENT' || user.role == 'ALUMNI') {
      return false;
    }

    // 1. Fail-closed school module entitlement check if this module maps to an optional SchoolModule
    if (module.entitlementCode != null) {
      if (entitlements.isEmpty) {
        return false;
      }
      final matches = entitlements.where((e) => e.code == module.entitlementCode).toList();
      if (matches.length != 1 || !matches.first.isEnabled) {
        return false;
      }
    }

    // 2. School ERP_ADMIN has full school-level administrative access
    if (user.role == 'ERP_ADMIN') {
      return true;
    }

    if (module.id == StaffModuleId.dashboard) return true;

    // 3. CUSTOM_STAFF and specialized staff roles check backend-assigned permissions
    if (user.role == 'CUSTOM_STAFF') {
      if (module.permissionModule == null) return false;
      return user.permissions.any((p) => p.startsWith('${module.permissionModule}.'));
    }

    switch (user.role) {
      case 'TEACHER':
        return {
          StaffModuleId.dashboard,
          StaffModuleId.students,
          StaffModuleId.classes,
          StaffModuleId.attendance,
          StaffModuleId.exams,
          StaffModuleId.notices,
        }.contains(module.id);
      case 'ACCOUNTANT':
        return {
          StaffModuleId.dashboard,
          StaffModuleId.finance,
          StaffModuleId.hrPayroll,
          StaffModuleId.reports,
        }.contains(module.id);
      case 'HR':
        return {
          StaffModuleId.dashboard,
          StaffModuleId.hrPayroll,
          StaffModuleId.reports,
        }.contains(module.id);
      case 'ADMISSION_MANAGER':
        return {
          StaffModuleId.dashboard,
          StaffModuleId.admissions,
          StaffModuleId.students,
          StaffModuleId.guardians,
          StaffModuleId.documents,
        }.contains(module.id);
      case 'LIBRARIAN':
        return {
          StaffModuleId.dashboard,
          StaffModuleId.library,
          StaffModuleId.reports,
        }.contains(module.id);
      case 'ASSET_MANAGER':
        return {
          StaffModuleId.dashboard,
          StaffModuleId.assets,
          StaffModuleId.documents,
          StaffModuleId.reports,
        }.contains(module.id);
      case 'RECEPTIONIST':
        return {
          StaffModuleId.dashboard,
          StaffModuleId.admissions,
          StaffModuleId.students,
          StaffModuleId.notices,
        }.contains(module.id);
      default:
        return false;
    }
  }
}
