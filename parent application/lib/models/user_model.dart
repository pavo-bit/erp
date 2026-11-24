import 'student_model.dart';

/// Parent User Model
class ParentUser {
  final String id;
  final String email;
  final String role;
  final String? fullName;
  final String? phone;
  final List<StudentModel> students;

  ParentUser({
    required this.id,
    required this.email,
    required this.role,
    this.fullName,
    this.phone,
    required this.students,
  });

  factory ParentUser.fromJson(Map<String, dynamic> json) {
    final guardian = json['guardian'] ?? {};
    final studentsRaw = (guardian['students'] as List<dynamic>?) ?? [];
    final students = studentsRaw.map((s) => StudentModel.fromJson(s as Map<String, dynamic>)).toList();

    return ParentUser(
      id: json['id'] ?? '',
      email: json['email'] ?? '',
      role: json['role'] ?? 'PARENT',
      fullName: guardian['fullName'] ?? json['fullName'] ?? 'SSVM Parent',
      phone: guardian['phone'] ?? json['phone'],
      students: students,
    );
  }
}
