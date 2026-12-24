class StaffUser {
  final String id;
  final String email;
  final String name;
  final String role;
  final String? employeeId;
  final String? schoolId;
  final String? schoolName;
  final String? permissionGroupId;
  final String? permissionGroupName;
  final List<String> permissions;
  final bool isActive;

  const StaffUser({
    required this.id,
    required this.email,
    required this.name,
    required this.role,
    this.employeeId,
    this.schoolId,
    this.schoolName,
    this.permissionGroupId,
    this.permissionGroupName,
    this.permissions = const [],
    this.isActive = true,
  });

  factory StaffUser.fromJson(Map<String, dynamic> json) {
    final pg = json['permissionGroup'] as Map<String, dynamic>?;
    final rawPerms = pg?['permissions'];
    final parsedPerms = rawPerms is List
        ? rawPerms.map((e) => e.toString()).toList()
        : <String>[];

    return StaffUser(
      id: (json['id'] ?? '').toString(),
      email: (json['email'] ?? '').toString(),
      name: (json['name'] ?? 'Staff User').toString(),
      role: (json['role'] ?? '').toString(),
      employeeId: json['employeeId']?.toString(),
      schoolId: json['schoolId']?.toString(),
      schoolName: json['schoolName']?.toString(),
      permissionGroupId: json['permissionGroupId']?.toString(),
      permissionGroupName: pg?['name']?.toString(),
      permissions: parsedPerms,
      isActive: json['isActive'] != false,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'email': email,
        'name': name,
        'role': role,
        'employeeId': employeeId,
        'schoolId': schoolId,
        'schoolName': schoolName,
        'permissionGroupId': permissionGroupId,
        'permissionGroup': {
          'name': permissionGroupName,
          'permissions': permissions,
        },
        'isActive': isActive,
      };
}

class LoginOutcome {
  final bool requires2FA;
  final String? pendingToken;
  final StaffUser? user;

  const LoginOutcome({
    this.requires2FA = false,
    this.pendingToken,
    this.user,
  });
}

class SchoolModuleEntitlement {
  final String code;
  final String name;
  final bool isEnabled;
  final bool isCore;

  const SchoolModuleEntitlement({
    required this.code,
    required this.name,
    required this.isEnabled,
    required this.isCore,
  });

  factory SchoolModuleEntitlement.fromJson(Map<String, dynamic> json) {
    return SchoolModuleEntitlement(
      code: (json['code'] ?? json['moduleCode'] ?? '').toString(),
      name: (json['name'] ?? json['code'] ?? '').toString(),
      isEnabled: json['isEnabled'] == true || json['enabled'] == true,
      isCore: json['isCore'] == true,
    );
  }
}
