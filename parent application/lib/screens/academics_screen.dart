import 'package:flutter/material.dart';
import '../core/theme/app_theme.dart';
import '../models/student_model.dart';

class AcademicsScreen extends StatelessWidget {
  final StudentModel student;

  const AcademicsScreen({super.key, required this.student});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text('${student.fullName}\'s Academics'),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Term Summary Banner
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: AppTheme.borderLight),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceAround,
                children: [
                  _buildScoreMetric('Overall Grade', 'A1', AppTheme.primaryOrange),
                  _buildScoreMetric('Percentage', '92.4%', AppTheme.successGreen),
                  _buildScoreMetric('Class Rank', '4th', const Color(0xFF3B82F6)),
                ],
              ),
            ),

            const SizedBox(height: 24),

            const Text(
              'MID-TERM EXAMINATION REPORT',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: AppTheme.inkSecondary,
                letterSpacing: 0.5,
              ),
            ),
            const SizedBox(height: 12),

            _buildSubjectTile('Mathematics', '95 / 100', 'A1', 0.95),
            _buildSubjectTile('Science (Physics/Chem/Bio)', '91 / 100', 'A1', 0.91),
            _buildSubjectTile('English Language & Literature', '88 / 100', 'A2', 0.88),
            _buildSubjectTile('Social Science & Civics', '93 / 100', 'A1', 0.93),
            _buildSubjectTile('Computer Applications', '98 / 100', 'A1', 0.98),
          ],
        ),
      ),
    );
  }

  Widget _buildScoreMetric(String label, String value, Color color) {
    return Column(
      children: [
        Text(value, style: TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: color)),
        const SizedBox(height: 4),
        Text(label, style: const TextStyle(fontSize: 12, color: AppTheme.inkSecondary)),
      ],
    );
  }

  Widget _buildSubjectTile(String subject, String marks, String grade, double progress) {
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppTheme.borderLight),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(subject, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: AppTheme.inkPrimary)),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: AppTheme.primaryOrangeSoft,
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(grade, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: AppTheme.primaryOrangeDeep)),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('Score: $marks', style: const TextStyle(fontSize: 12, color: AppTheme.inkSecondary)),
              Text('${(progress * 100).toInt()}%', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: AppTheme.inkPrimary)),
            ],
          ),
          const SizedBox(height: 8),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: progress,
              minHeight: 6,
              backgroundColor: const Color(0xFFF1F5F9),
              valueColor: const AlwaysStoppedAnimation<Color>(AppTheme.primaryOrange),
            ),
          ),
        ],
      ),
    );
  }
}
