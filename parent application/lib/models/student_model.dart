/// Student / Child Model for Parent Portal and App
class StudentModel {
  final String id;
  final String fullName;
  final String rollNumber;
  final String? admissionNumber;
  final String grade;
  final String section;
  final String? photoUrl;
  final double attendancePercentage;
  final double totalFeesPending;

  StudentModel({
    required this.id,
    required this.fullName,
    required this.rollNumber,
    this.admissionNumber,
    required this.grade,
    required this.section,
    this.photoUrl,
    this.attendancePercentage = 94.5,
    this.totalFeesPending = 0.0,
  });

  factory StudentModel.fromJson(Map<String, dynamic> json) {
    return StudentModel(
      id: json['id'] ?? '',
      fullName: '${json['firstName'] ?? ''} ${json['lastName'] ?? ''}'.trim(),
      rollNumber: json['rollNumber'] ?? json['roll'] ?? '101',
      admissionNumber: json['admissionNumber'] ?? json['admissionNo'],
      grade: json['grade'] ?? json['class'] ?? '10',
      section: json['section'] ?? 'A',
      photoUrl: json['photoUrl'],
      attendancePercentage: (json['attendancePercentage'] as num?)?.toDouble() ?? 94.5,
      totalFeesPending: (json['totalFeesPending'] as num?)?.toDouble() ?? 0.0,
    );
  }
}
