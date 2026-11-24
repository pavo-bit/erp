class SubjectMark {
  final String subject;
  final double marksObtained;
  final double maxMarks;
  final String grade;

  SubjectMark({
    required this.subject,
    required this.marksObtained,
    required this.maxMarks,
    required this.grade,
  });

  double get percentage => maxMarks > 0 ? (marksObtained / maxMarks) * 100 : 0.0;
}

class TermReport {
  final String termName;
  final double overallPercentage;
  final String overallGrade;
  final int rank;
  final List<SubjectMark> subjects;

  TermReport({
    required this.termName,
    required this.overallPercentage,
    required this.overallGrade,
    required this.rank,
    required this.subjects,
  });
}
