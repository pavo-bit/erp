import 'package:flutter/material.dart';
import '../core/theme/app_theme.dart';
import '../models/student_model.dart';

class AttendanceScreen extends StatelessWidget {
  final StudentModel student;

  const AttendanceScreen({super.key, required this.student});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text('${student.fullName}\'s Attendance'),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Overall summary card
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: AppTheme.borderLight),
              ),
              child: Row(
                children: [
                  Stack(
                    alignment: Alignment.center,
                    children: [
                      SizedBox(
                        width: 72,
                        height: 72,
                        child: CircularProgressIndicator(
                          value: (student.attendancePercentage) / 100,
                          strokeWidth: 8,
                          backgroundColor: const Color(0xFFE2E8F0),
                          valueColor: const AlwaysStoppedAnimation<Color>(AppTheme.successGreen),
                        ),
                      ),
                      Text(
                        '${student.attendancePercentage.toStringAsFixed(0)}%',
                        style: const TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w800,
                          color: AppTheme.inkPrimary,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(width: 20),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Overall Presence',
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w700,
                            color: AppTheme.inkPrimary,
                          ),
                        ),
                        const SizedBox(height: 4),
                        const Text(
                          'Above the 75% school compliance requirement.',
                          style: TextStyle(fontSize: 13, color: AppTheme.inkSecondary),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 20),

            const Text(
              'MONTHLY BREAKDOWN',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: AppTheme.inkSecondary,
                letterSpacing: 0.5,
              ),
            ),
            const SizedBox(height: 12),

            // Statistics tiles
            Row(
              children: [
                _buildStatPill('Total Days', '180', AppTheme.inkPrimary),
                const SizedBox(width: 10),
                _buildStatPill('Present', '170', AppTheme.successGreen),
                const SizedBox(width: 10),
                _buildStatPill('Absent', '10', AppTheme.dangerRed),
              ],
            ),

            const SizedBox(height: 24),

            const Text(
              'RECENT ATTENDANCE LOG',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: AppTheme.inkSecondary,
                letterSpacing: 0.5,
              ),
            ),
            const SizedBox(height: 12),

            _buildLogTile('Monday, 24 Nov 2026', 'PRESENT', AppTheme.successGreen),
            _buildLogTile('Friday, 21 Nov 2026', 'PRESENT', AppTheme.successGreen),
            _buildLogTile('Thursday, 20 Nov 2026', 'PRESENT', AppTheme.successGreen),
            _buildLogTile('Wednesday, 19 Nov 2026', 'EXCUSED LEAVE', AppTheme.warningAmber),
            _buildLogTile('Tuesday, 18 Nov 2026', 'PRESENT', AppTheme.successGreen),
            _buildLogTile('Monday, 17 Nov 2026', 'PRESENT', AppTheme.successGreen),
          ],
        ),
      ),
    );
  }

  Widget _buildStatPill(String label, String value, Color color) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 14),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppTheme.borderLight),
        ),
        child: Column(
          children: [
            Text(value, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: color)),
            const SizedBox(height: 2),
            Text(label, style: const TextStyle(fontSize: 12, color: AppTheme.inkSecondary)),
          ],
        ),
      ),
    );
  }

  Widget _buildLogTile(String date, String status, Color color) {
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppTheme.borderLight),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(date, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppTheme.inkPrimary)),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: color.withOpacity(0.1),
              borderRadius: BorderRadius.circular(20),
            ),
            child: Text(
              status,
              style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: color),
            ),
          ),
        ],
      ),
    );
  }
}
