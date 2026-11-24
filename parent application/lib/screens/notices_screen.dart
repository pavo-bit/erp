import 'package:flutter/material.dart';
import '../core/theme/app_theme.dart';

class NoticesScreen extends StatelessWidget {
  const NoticesScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('School Circulars & Notices'),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _buildNoticeCard(
            title: 'Annual Sports Meet & Cultural Showcase',
            date: '24 Nov 2026',
            category: 'EVENTS',
            categoryColor: const Color(0xFF8B5CF6),
            description:
                'All parents and guardians are cordially invited to attend the annual meet. Registration for parent sports begins Friday. Please ensure your child arrives in standard sports track kit.',
          ),
          _buildNoticeCard(
            title: 'Winter Vacation Schedule & Academic Reopening',
            date: '18 Nov 2026',
            category: 'ACADEMICS',
            categoryColor: const Color(0xFF3B82F6),
            description:
                'The school winter break will commence from December 24th to January 2nd. Remedial revision sessions will be conducted online for board class students.',
          ),
          _buildNoticeCard(
            title: 'Parent-Teacher Meeting (Term 1 Feedback)',
            date: '10 Nov 2026',
            category: 'GENERAL',
            categoryColor: AppTheme.primaryOrange,
            description:
                'The first term PTM is scheduled for Saturday, 29th November. Slot bookings are open in the portal. Please adhere to the allocated 10-minute slot per student.',
          ),
          _buildNoticeCard(
            title: 'National Cyber Olympiad & Science Exhibition Registrations',
            date: '02 Nov 2026',
            category: 'COMPETITIONS',
            categoryColor: AppTheme.successGreen,
            description:
                'Interested students from Grades 6 to 12 can submit their project synopses to their science faculty coordinators by Friday.',
          ),
        ],
      ),
    );
  }

  Widget _buildNoticeCard({
    required String title,
    required String date,
    required String category,
    required Color categoryColor,
    required String description,
  }) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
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
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: categoryColor.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  category,
                  style: TextStyle(
                    fontSize: 10,
                    fontWeight: FontWeight.w800,
                    color: categoryColor,
                  ),
                ),
              ),
              Text(
                date,
                style: const TextStyle(fontSize: 12, color: AppTheme.inkSecondary),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            title,
            style: const TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w700,
              color: AppTheme.inkPrimary,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            description,
            style: const TextStyle(fontSize: 13, color: AppTheme.inkSecondary, height: 1.4),
          ),
        ],
      ),
    );
  }
}
