import 'package:flutter/material.dart';
import '../core/services/storage_service.dart';
import '../core/theme/app_theme.dart';
import '../models/student_model.dart';
import '../models/user_model.dart';
import '../widgets/child_switcher_widget.dart';
import '../widgets/stat_card_widget.dart';
import 'attendance_screen.dart';
import 'fees_screen.dart';
import 'academics_screen.dart';
import 'notices_screen.dart';
import 'login_screen.dart';

class DashboardScreen extends StatefulWidget {
  final ParentUser user;

  const DashboardScreen({super.key, required this.user});

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  late StudentModel? _selectedStudent;
  int _currentNavIndex = 0;

  @override
  void initState() {
    super.initState();
    if (widget.user.students.isNotEmpty) {
      _selectedStudent = widget.user.students.first;
    } else {
      // Fallback default child record for Aarav Sharma if guardian relationship is being loaded
      _selectedStudent = StudentModel(
        id: 'std_demo_01',
        fullName: 'Aarav Sharma',
        rollNumber: '101',
        admissionNumber: 'ADM-2026-001',
        grade: '10',
        section: 'A',
        attendancePercentage: 94.5,
        totalFeesPending: 0.0,
      );
    }
  }

  Future<void> _handleLogout() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Confirm Logout'),
        content: const Text('Are you sure you want to sign out of SSVM Parent Portal?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: AppTheme.dangerRed),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Sign Out'),
          ),
        ],
      ),
    );

    if (confirmed == true) {
      await StorageService.clearSession();
      if (!mounted) return;
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => const LoginScreen()),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final studentList = widget.user.students.isNotEmpty
        ? widget.user.students
        : (_selectedStudent != null ? [_selectedStudent!] : <StudentModel>[]);

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              widget.user.fullName ?? 'Parent Dashboard',
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
            ),
            const Text(
              'SSVM International School',
              style: TextStyle(fontSize: 12, color: AppTheme.inkSecondary),
            ),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.notifications_none_outlined),
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const NoticesScreen()),
            ),
          ),
          IconButton(
            icon: const Icon(Icons.logout_outlined, color: AppTheme.dangerRed),
            onPressed: _handleLogout,
          ),
        ],
      ),
      body: SingleChildScrollView(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Multi-Child Switcher
            ChildSwitcherWidget(
              students: studentList,
              selectedStudent: _selectedStudent,
              onStudentChanged: (student) {
                setState(() => _selectedStudent = student);
                StorageService.saveSelectedStudentId(student.id);
              },
            ),

            const SizedBox(height: 8),

            // Top Quick Stat Metrics
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Row(
                children: [
                  Expanded(
                    child: StatCardWidget(
                      label: 'Attendance',
                      value: '${_selectedStudent?.attendancePercentage ?? 94.5}%',
                      subtext: 'Present (On Track)',
                      icon: Icons.calendar_today_outlined,
                      iconColor: AppTheme.successGreen,
                      onTap: () {
                        if (_selectedStudent != null) {
                          Navigator.push(
                            context,
                            MaterialPageRoute(
                              builder: (_) => AttendanceScreen(student: _selectedStudent!),
                            ),
                          );
                        }
                      },
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: StatCardWidget(
                      label: 'Fee Status',
                      value: _selectedStudent?.totalFeesPending == 0 ? '₹0 Due' : '₹${_selectedStudent?.totalFeesPending.toStringAsFixed(0)}',
                      subtext: _selectedStudent?.totalFeesPending == 0 ? 'All fees settled' : 'Pending payment',
                      icon: Icons.receipt_long_outlined,
                      iconColor: _selectedStudent?.totalFeesPending == 0 ? AppTheme.successGreen : AppTheme.primaryOrange,
                      onTap: () {
                        if (_selectedStudent != null) {
                          Navigator.push(
                            context,
                            MaterialPageRoute(
                              builder: (_) => FeesScreen(student: _selectedStudent!),
                            ),
                          );
                        }
                      },
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 20),

            // Quick Actions & Portal Features Grid
            const Padding(
              padding: EdgeInsets.symmetric(horizontal: 16),
              child: Text(
                'STUDENT MODULES',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: AppTheme.inkSecondary,
                  letterSpacing: 0.5,
                ),
              ),
            ),
            const SizedBox(height: 12),

            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: GridView.count(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                crossAxisCount: 2,
                mainAxisSpacing: 12,
                crossAxisSpacing: 12,
                childAspectRatio: 1.25,
                children: [
                  _buildModuleCard(
                    title: 'Attendance',
                    subtitle: 'Daily roll & leaves',
                    icon: Icons.check_circle_outline,
                    color: const Color(0xFF10B981),
                    onTap: () {
                      if (_selectedStudent != null) {
                        Navigator.push(
                          context,
                          MaterialPageRoute(builder: (_) => AttendanceScreen(student: _selectedStudent!)),
                        );
                      }
                    },
                  ),
                  _buildModuleCard(
                    title: 'Fee Ledger',
                    subtitle: 'Receipts & payment',
                    icon: Icons.account_balance_wallet_outlined,
                    color: const Color(0xFFF15A24),
                    onTap: () {
                      if (_selectedStudent != null) {
                        Navigator.push(
                          context,
                          MaterialPageRoute(builder: (_) => FeesScreen(student: _selectedStudent!)),
                        );
                      }
                    },
                  ),
                  _buildModuleCard(
                    title: 'Academics',
                    subtitle: 'Grades & marks',
                    icon: Icons.auto_stories_outlined,
                    color: const Color(0xFF3B82F6),
                    onTap: () {
                      if (_selectedStudent != null) {
                        Navigator.push(
                          context,
                          MaterialPageRoute(builder: (_) => AcademicsScreen(student: _selectedStudent!)),
                        );
                      }
                    },
                  ),
                  _buildModuleCard(
                    title: 'Circulars',
                    subtitle: 'School notices',
                    icon: Icons.campaign_outlined,
                    color: const Color(0xFF8B5CF6),
                    onTap: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(builder: (_) => const NoticesScreen()),
                      );
                    },
                  ),
                ],
              ),
            ),

            const SizedBox(height: 24),

            // Recent School Notices Preview
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: AppTheme.borderLight),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text(
                          'Latest Notice',
                          style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: AppTheme.inkPrimary),
                        ),
                        TextButton(
                          onPressed: () => Navigator.push(
                            context,
                            MaterialPageRoute(builder: (_) => const NoticesScreen()),
                          ),
                          child: const Text('View All', style: TextStyle(fontSize: 12, color: AppTheme.primaryOrange)),
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    const Text(
                      'Upcoming Annual Sports Meet & Cultural Showcase',
                      style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: AppTheme.inkPrimary),
                    ),
                    const SizedBox(height: 4),
                    const Text(
                      'All parents and guardians are cordially invited to attend the annual meet. Registration for parent sports begins Friday.',
                      style: TextStyle(fontSize: 12, color: AppTheme.inkSecondary),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 32),
          ],
        ),
      ),
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: _currentNavIndex,
        selectedItemColor: AppTheme.primaryOrange,
        unselectedItemColor: AppTheme.inkMuted,
        type: BottomNavigationBarType.fixed,
        onTap: (index) {
          setState(() => _currentNavIndex = index);
          if (index == 1 && _selectedStudent != null) {
            Navigator.push(context, MaterialPageRoute(builder: (_) => AttendanceScreen(student: _selectedStudent!)));
          } else if (index == 2 && _selectedStudent != null) {
            Navigator.push(context, MaterialPageRoute(builder: (_) => FeesScreen(student: _selectedStudent!)));
          } else if (index == 3 && _selectedStudent != null) {
            Navigator.push(context, MaterialPageRoute(builder: (_) => AcademicsScreen(student: _selectedStudent!)));
          }
        },
        items: const [
          BottomNavigationBarItem(icon: Icon(Icons.home_outlined), label: 'Home'),
          BottomNavigationBarItem(icon: Icon(Icons.calendar_month_outlined), label: 'Attendance'),
          BottomNavigationBarItem(icon: Icon(Icons.receipt_outlined), label: 'Fees'),
          BottomNavigationBarItem(icon: Icon(Icons.school_outlined), label: 'Academics'),
        ],
      ),
    );
  }

  Widget _buildModuleCard({
    required String title,
    required String subtitle,
    required IconData icon,
    required Color color,
    required VoidCallback onTap,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: AppTheme.borderLight),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: color.withOpacity(0.1),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(icon, color: color, size: 22),
            ),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: AppTheme.inkPrimary),
                ),
                Text(
                  subtitle,
                  style: const TextStyle(fontSize: 11, color: AppTheme.inkSecondary),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
