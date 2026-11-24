import 'student_model.dart';

class ParentUser {
  final String id;
  final String name;
  final String email;
  final String? phone;
  final String? avatar;
  final String role;
  final String? relationship;
  final List<StudentModel> students;

  const ParentUser({
    required this.id, required this.name, required this.email,
    required this.role, required this.students, this.phone, this.avatar, this.relationship,
  });

  factory ParentUser.fromJson(Map<String, dynamic> json, {List<StudentModel>? linkedStudents}) {
    final guardian = json['guardian'] is Map ? Map<String, dynamic>.from(json['guardian']) : <String, dynamic>{};
    final raw = guardian['students'] is List ? guardian['students'] as List : const [];
    final children = linkedStudents ?? raw.whereType<Map>()
        .map((e) => StudentModel.fromJson(Map<String, dynamic>.from(e))).toList();
    return ParentUser(
      id: (json['id'] ?? '').toString(),
      name: (json['name'] ?? guardian['primaryName'] ?? 'Parent').toString(),
      email: (json['email'] ?? '').toString(),
      phone: (json['phone'] ?? guardian['primaryPhone'])?.toString(),
      avatar: json['avatar']?.toString(),
      role: (json['role'] ?? '').toString(),
      relationship: guardian['primaryRelation']?.toString(),
      students: children,
    );
  }

  Map<String, dynamic> toJson() => {
    'id': id, 'name': name, 'email': email, 'phone': phone,
    'avatar': avatar, 'role': role, 'relationship': relationship,
  };
}
