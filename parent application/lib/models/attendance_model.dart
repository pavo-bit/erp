class AttendanceRecord {
  final DateTime date;
  final String status; // PRESENT, ABSENT, LATE, EXCUSED
  final String? remarks;

  AttendanceRecord({
    required this.date,
    required this.status,
    this.remarks,
  });

  factory AttendanceRecord.fromJson(Map<String, dynamic> json) {
    return AttendanceRecord(
      date: DateTime.tryParse(json['date'] ?? '') ?? DateTime.now(),
      status: json['status'] ?? 'PRESENT',
      remarks: json['remarks'],
    );
  }
}

class AttendanceSummary {
  final double percentage;
  final int totalDays;
  final int presentDays;
  final int absentDays;
  final List<AttendanceRecord> recentRecords;

  AttendanceSummary({
    required this.percentage,
    required this.totalDays,
    required this.presentDays,
    required this.absentDays,
    required this.recentRecords,
  });
}
