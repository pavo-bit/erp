class DashboardSummary {
  final String childName;
  final double? attendanceRate;
  final double pendingFees;
  final int pendingAssignments;
  final Map<String, dynamic>? latestResult;
  final List<Map<String, dynamic>> recentAttendance;
  final List<Map<String, dynamic>> upcomingDues;

  const DashboardSummary({
    required this.childName, required this.attendanceRate, required this.pendingFees,
    required this.pendingAssignments, required this.latestResult,
    required this.recentAttendance, required this.upcomingDues,
  });

  factory DashboardSummary.fromJson(Map<String, dynamic> json) {
    List<Map<String, dynamic>> listOf(dynamic value) => value is List
        ? value.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
        : <Map<String, dynamic>>[];
    final result = json['latestResult'] is Map ? Map<String, dynamic>.from(json['latestResult']) : null;
    return DashboardSummary(
      childName: (json['student'] is Map ? json['student']['name'] : '').toString(),
      attendanceRate: (json['attendanceRate'] as num?)?.toDouble(),
      pendingFees: double.tryParse((json['pendingFees'] ?? '').toString()) ?? 0,
      pendingAssignments: (json['pendingAssignmentsCount'] as num?)?.toInt() ?? 0,
      latestResult: result,
      recentAttendance: listOf(json['recentAttendances']),
      upcomingDues: listOf(json['upcomingDues']),
    );
  }
}
