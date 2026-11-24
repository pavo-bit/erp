class AttendanceRecord {
  final DateTime date;
  final String status;
  final String? remarks;
  const AttendanceRecord({required this.date, required this.status, this.remarks});

  factory AttendanceRecord.fromJson(Map<String, dynamic> json) => AttendanceRecord(
    date: DateTime.tryParse((json['date'] ?? '').toString()) ?? DateTime.now(),
    status: (json['status'] ?? 'UNKNOWN').toString().toUpperCase(),
    remarks: json['remarks']?.toString(),
  );
}
