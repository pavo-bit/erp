class StudentModel {
  final String id;
  final String fullName;
  final String rollNumber;
  final String? admissionNumber;
  final String? sectionName;
  final String? className;
  final String? photoUrl;

  const StudentModel({
    required this.id, required this.fullName, required this.rollNumber,
    this.admissionNumber, this.sectionName, this.className, this.photoUrl,
  });

  factory StudentModel.fromJson(Map<String, dynamic> json) {
    final section = json['sectionRef'] is Map
        ? Map<String, dynamic>.from(json['sectionRef'])
        : <String, dynamic>{};
    final classData = section['class'] is Map
        ? Map<String, dynamic>.from(section['class'])
        : <String, dynamic>{};
    final directName = (json['name'] ?? json['fullName'] ?? '').toString().trim();
    final firstName = (json['firstName'] ?? '').toString().trim();
    final lastName = (json['lastName'] ?? '').toString().trim();
    final fallbackName = [firstName, lastName].where((part) => part.isNotEmpty).join(' ');
    return StudentModel(
      id: (json['id'] ?? '').toString(),
      fullName: directName.isNotEmpty ? directName : fallbackName,
      rollNumber: (json['rollNo'] ?? json['rollNumber'] ?? '').toString(),
      admissionNumber: (json['admissionNo'] ?? json['admissionNumber'])?.toString(),
      sectionName: section['name']?.toString() ?? json['section']?.toString(),
      className: classData['name']?.toString() ?? json['className']?.toString(),
      photoUrl: (json['photo'] ?? json['photoUrl'])?.toString(),
    );
  }

  String get classLabel {
    final grade = className?.trim() ?? '';
    final section = sectionName?.trim() ?? '';
    if (grade.isNotEmpty && section.isNotEmpty) return 'Class $grade · $section';
    if (grade.isNotEmpty) return 'Class $grade';
    if (section.isNotEmpty) return 'Section $section';
    return 'Student profile';
  }
}
