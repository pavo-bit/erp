import 'package:flutter/material.dart';
import '../core/services/api_service.dart';
import '../core/theme/app_theme.dart';
import '../models/student_model.dart';
import '../models/user_model.dart';
import '../widgets/parent_components.dart';
import 'attendance_screen.dart';
import 'fees_screen.dart';
import 'service_screens.dart';

class ParentAppShell extends StatefulWidget {
  final ParentUser user;
  final StudentModel? selectedStudent;
  final ValueChanged<StudentModel> onStudentChanged;
  final Future<void> Function() onLogout;
  const ParentAppShell({super.key, required this.user, required this.selectedStudent, required this.onStudentChanged, required this.onLogout});
  @override
  State<ParentAppShell> createState() => _ParentAppShellState();
}

class _ParentAppShellState extends State<ParentAppShell> {
  int _index = 0;
  void _open(Widget page) => Navigator.of(context).push(MaterialPageRoute(builder: (_) => page));
  void _openProfile() => _open(ProfileSettingsScreen(user: widget.user, onLogout: widget.onLogout));
  void _openAcademics() { if (widget.selectedStudent != null) _open(AcademicsScreen(student: widget.selectedStudent!)); }
  void _openNotices() => _open(const NoticesScreen());
  void _openTransport() { if (widget.selectedStudent != null) _open(TransportScreen(student: widget.selectedStudent!)); }
  void _openMessaging() => _open(const MessagesScreen());
  void _openBehaviour() { if (widget.selectedStudent != null) _open(BehaviourScreen(student: widget.selectedStudent!)); }

  @override
  Widget build(BuildContext context) {
    final titles = ['Home', 'My Children', 'Attendance', 'Fees', 'More'];
    final student = widget.selectedStudent;
    return Scaffold(
      appBar: AppBar(
        toolbarHeight: 66, titleSpacing: 16,
        title: Row(children: [
          Container(width: 36, height: 36, decoration: BoxDecoration(color: AppTheme.forest, borderRadius: BorderRadius.circular(12)),
            child: const Center(child: Text('SS', style: TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w900, letterSpacing: -1)))),
          const SizedBox(width: 10),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('SSVM Family', style: TextStyle(color: AppTheme.ink, fontSize: 16, fontWeight: FontWeight.w900)),
            Text(titles[_index], style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 10, fontWeight: FontWeight.w600)),
          ])),
        ]),
        actions: [
          IconButton(tooltip: 'School notices', onPressed: _openNotices, icon: const Icon(Icons.notifications_none_rounded, color: AppTheme.ink)),
          Padding(padding: const EdgeInsets.only(right: 12), child: InkWell(
            borderRadius: BorderRadius.circular(30), onTap: _openProfile,
            child: CircleAvatar(radius: 18, backgroundColor: AppTheme.sage,
              child: Text(_initials(widget.user.name), style: const TextStyle(color: AppTheme.forest, fontSize: 11, fontWeight: FontWeight.w900))),
          )),
        ],
      ),
      body: IndexedStack(index: _index, children: [
        HomeScreen(
          user: widget.user, selectedStudent: student, onStudentChanged: widget.onStudentChanged,
          onOpenAttendance: () => setState(() => _index = 2),
          onOpenFees: () => setState(() => _index = 3),
          onOpenAcademics: _openAcademics, onOpenNotices: _openNotices,
          onOpenTransport: _openTransport, onOpenMessaging: _openMessaging,
        ),
        ChildrenScreen(user: widget.user, selectedStudent: student,
          onStudentChanged: widget.onStudentChanged, onOpenProfile: _openProfile),
        student == null
          ? const EmptyState(icon: Icons.school_outlined, title: 'No linked child', message: 'Contact the school office to verify your guardian account.')
          : AttendanceScreen(student: student),
        FeesScreen(selectedStudent: student),
        MoreScreen(selectedStudent: student, onOpenAcademics: _openAcademics,
          onOpenNotices: _openNotices, onOpenTransport: _openTransport,
          onOpenMessaging: _openMessaging, onOpenBehaviour: _openBehaviour, onOpenProfile: _openProfile),
      ]),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index, onDestinationSelected: (index) => setState(() => _index = index),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home_rounded), label: 'Home'),
          NavigationDestination(icon: Icon(Icons.people_outline_rounded), selectedIcon: Icon(Icons.people_rounded), label: 'Children'),
          NavigationDestination(icon: Icon(Icons.calendar_month_outlined), selectedIcon: Icon(Icons.calendar_month_rounded), label: 'Attendance'),
          NavigationDestination(icon: Icon(Icons.account_balance_wallet_outlined), selectedIcon: Icon(Icons.account_balance_wallet_rounded), label: 'Fees'),
          NavigationDestination(icon: Icon(Icons.grid_view_rounded), selectedIcon: Icon(Icons.grid_view_rounded), label: 'More'),
        ],
      ),
    );
  }

  String _initials(String name) {
    final bits = name.trim().split(RegExp(r'\s+')).where((part) => part.isNotEmpty).toList();
    if (bits.isEmpty) return 'P';
    return bits.take(2).map((part) => part[0].toUpperCase()).join();
  }
}

class HomeScreen extends StatefulWidget {
  final ParentUser user; final StudentModel? selectedStudent;
  final ValueChanged<StudentModel> onStudentChanged;
  final VoidCallback onOpenAttendance, onOpenFees, onOpenAcademics, onOpenNotices, onOpenTransport, onOpenMessaging;
  const HomeScreen({super.key, required this.user, required this.selectedStudent, required this.onStudentChanged,
    required this.onOpenAttendance, required this.onOpenFees, required this.onOpenAcademics,
    required this.onOpenNotices, required this.onOpenTransport, required this.onOpenMessaging});
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  Future<Map<String, dynamic>>? _summary;
  Future<dynamic>? _notices;
  @override
  void initState() { super.initState(); _load(); }
  @override
  void didUpdateWidget(covariant HomeScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.selectedStudent?.id != widget.selectedStudent?.id) _load();
  }

  void _load() {
    final id = widget.selectedStudent?.id;
    _summary = id == null ? null : ApiService.get('/parent/children/$id/summary')
      .then((value) => Map<String, dynamic>.from(value as Map));
    _notices = ApiService.get('/notices', queryParameters: {'limit': 4});
  }

  List<Map<String, dynamic>> _items(dynamic value) {
    var raw = value;
    if (raw is Map && raw['data'] is List) raw = raw['data'];
    if (raw is! List) return [];
    return raw.whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList();
  }

  @override
  Widget build(BuildContext context) {
    final child = widget.selectedStudent;
    return RefreshIndicator(
      color: AppTheme.forest,
      onRefresh: () async {
        setState(_load);
        await Future.wait([_summary ?? Future.value(<String, dynamic>{}), _notices ?? Future.value([])]);
      },
      child: ListView(padding: const EdgeInsets.fromLTRB(18, 10, 18, 28), children: [
        Text('Good day, ${widget.user.name.split(' ').first}.',
          style: const TextStyle(fontSize: 25, fontWeight: FontWeight.w900, color: AppTheme.forestDeep, letterSpacing: -.8)),
        const SizedBox(height: 5),
        const Text('Your family’s school journey, all in one place.', style: TextStyle(color: AppTheme.secondaryInk, fontSize: 12)),
        const SizedBox(height: 20),
        _FamilySelector(user: widget.user, selected: child, onChanged: widget.onStudentChanged),
        const SizedBox(height: 20),
        if (child == null)
          const EmptyState(icon: Icons.family_restroom, title: 'No child linked yet',
            message: 'Your parent account is not linked to a child. Please contact the school office.')
        else
          FutureBuilder<Map<String, dynamic>>(
            future: _summary,
            builder: (context, snapshot) {
              if (snapshot.connectionState == ConnectionState.waiting) return const LoadingState();
              if (snapshot.hasError) return ErrorState(
                message: snapshot.error is ApiException ? (snapshot.error as ApiException).message : 'Could not load your child’s school summary.',
                onRetry: () => setState(_load));
              final data = snapshot.data ?? {};
              final rate = (data['attendanceRate'] as num?)?.toDouble();
              final due = double.tryParse((data['pendingFees'] ?? '0').toString()) ?? 0;
              final assignments = (data['pendingAssignmentsCount'] as num?)?.toInt() ?? 0;
              final actions = <Widget>[];
              if (due > 0) actions.add(_ActionLine(icon: Icons.account_balance_wallet_outlined, color: AppTheme.amber,
                title: 'Fee balance needs attention', detail: '₹${due.toStringAsFixed(2)} outstanding', onTap: widget.onOpenFees));
              if (assignments > 0) actions.add(_ActionLine(icon: Icons.menu_book_outlined, color: AppTheme.blue,
                title: 'Assignments to review', detail: '$assignments active assignment(s)', onTap: widget.onOpenAcademics));
              return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const SectionHeading('Action Required'),
                ParentCard(color: actions.isEmpty ? AppTheme.greenSoft : AppTheme.amberSoft,
                  child: actions.isEmpty
                    ? const Row(children: [
                        Icon(Icons.check_circle_outline_rounded, color: AppTheme.green, size: 22), SizedBox(width: 10),
                        Expanded(child: Text('No pending actions were reported for this child.',
                          style: TextStyle(color: AppTheme.green, fontSize: 12, fontWeight: FontWeight.w700))),
                      ])
                    : Column(children: actions.map((item) => Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: item)).toList())),
                const SizedBox(height: 18),
                const SectionHeading('At a glance'),
                Row(children: [
                  Expanded(child: _MetricCard(icon: Icons.calendar_month_outlined, title: 'Attendance',
                    value: rate == null ? '—' : '${rate.toStringAsFixed(0)}%', subtitle: 'Last 30 days',
                    tint: AppTheme.greenSoft, iconColor: AppTheme.green, onTap: widget.onOpenAttendance)),
                  const SizedBox(width: 11),
                  Expanded(child: _MetricCard(icon: Icons.account_balance_wallet_outlined, title: 'Fee balance',
                    value: '₹${due.toStringAsFixed(0)}', subtitle: due > 0 ? 'Outstanding' : 'No dues reported',
                    tint: AppTheme.amberSoft, iconColor: AppTheme.amber, onTap: widget.onOpenFees)),
                ]),
                const SizedBox(height: 18),
                const SectionHeading('Personal Board', trailing: 'School services'),
                GridView.count(
                  crossAxisCount: 2, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(),
                  crossAxisSpacing: 11, mainAxisSpacing: 11, childAspectRatio: 1.35,
                  children: [
                    ServiceTile(icon: Icons.auto_stories_outlined, title: 'Academics Details',
                      subtitle: 'Homework, results & timetable', color: AppTheme.blue, tint: AppTheme.blueSoft, onTap: widget.onOpenAcademics),
                    ServiceTile(icon: Icons.campaign_outlined, title: 'News & Notice',
                      subtitle: 'Published school updates', color: AppTheme.green, tint: AppTheme.greenSoft, onTap: widget.onOpenNotices),
                    ServiceTile(icon: Icons.calendar_month_outlined, title: 'Attendance & Leave',
                      subtitle: 'Attendance calendar & history', color: AppTheme.lavender, tint: AppTheme.lavenderSoft, onTap: widget.onOpenAttendance),
                    ServiceTile(icon: Icons.receipt_long_outlined, title: 'Fees & Payment',
                      subtitle: 'Invoices, dues & receipts', color: AppTheme.amber, tint: AppTheme.amberSoft, onTap: widget.onOpenFees),
                  ],
                ),
              ]);
            },
          ),
        const SizedBox(height: 20),
        const SectionHeading('Favourite Menu'),
        Row(children: [
          _FavouriteButton(icon: Icons.directions_bus_outlined, label: 'Bus Tracking', tint: AppTheme.blueSoft, color: AppTheme.blue, onTap: widget.onOpenTransport),
          const SizedBox(width: 10),
          _FavouriteButton(icon: Icons.forum_outlined, label: 'Private Messaging', tint: AppTheme.lavenderSoft, color: AppTheme.lavender, onTap: widget.onOpenMessaging),
          const SizedBox(width: 10),
          _FavouriteButton(icon: Icons.menu_book_outlined, label: 'Homework', tint: AppTheme.greenSoft, color: AppTheme.green, onTap: widget.onOpenAcademics),
        ]),
        const SizedBox(height: 20),
        Row(children: [
          const Expanded(child: SectionHeading('Latest School Updates')),
          TextButton(onPressed: widget.onOpenNotices, child: const Text('View all',
            style: TextStyle(color: AppTheme.forest, fontSize: 11, fontWeight: FontWeight.w800))),
        ]),
        FutureBuilder<dynamic>(
          future: _notices,
          builder: (context, snapshot) {
            if (snapshot.connectionState == ConnectionState.waiting) return const LoadingState();
            if (snapshot.hasError) return const ParentCard(child: Text('School updates are temporarily unavailable. Pull down to refresh.',
              style: TextStyle(color: AppTheme.secondaryInk, fontSize: 12)));
            final notices = _items(snapshot.data);
            if (notices.isEmpty) return const ParentCard(child: Row(children: [
              Icon(Icons.notifications_none_rounded, color: AppTheme.secondaryInk), SizedBox(width: 10),
              Expanded(child: Text('No published school notices yet.', style: TextStyle(color: AppTheme.secondaryInk, fontSize: 12))),
            ]));
            return Column(children: notices.take(3).map((notice) => Padding(
              padding: const EdgeInsets.only(bottom: 9),
              child: ParentCard(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text((notice['category'] ?? 'SCHOOL UPDATE').toString().toUpperCase(),
                  style: const TextStyle(fontSize: 9, color: AppTheme.green, fontWeight: FontWeight.w900, letterSpacing: 1)),
                const SizedBox(height: 6),
                Text((notice['title'] ?? 'School notice').toString(),
                  style: const TextStyle(fontSize: 13, color: AppTheme.ink, fontWeight: FontWeight.w800)),
                const SizedBox(height: 5),
                Text((notice['content'] ?? '').toString(), maxLines: 3, overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 11, height: 1.4, color: AppTheme.secondaryInk)),
              ])),
            )).toList());
          },
        ),
      ]),
    );
  }
}

class _FamilySelector extends StatelessWidget {
  final ParentUser user; final StudentModel? selected; final ValueChanged<StudentModel> onChanged;
  const _FamilySelector({required this.user, required this.selected, required this.onChanged});
  @override
  Widget build(BuildContext context) => ParentCard(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    Row(children: [
      const Icon(Icons.family_restroom_rounded, color: AppTheme.forest, size: 20), const SizedBox(width: 8),
      const Expanded(child: Text('My Children', style: TextStyle(fontWeight: FontWeight.w800, color: AppTheme.ink, fontSize: 13))),
      StatusPill('${user.students.length} linked', color: AppTheme.green, background: AppTheme.greenSoft),
    ]),
    const SizedBox(height: 12),
    if (user.students.isEmpty)
      const Text('No verified child relationship is linked to this account.', style: TextStyle(color: AppTheme.secondaryInk, fontSize: 11))
    else
      Wrap(spacing: 8, runSpacing: 8, children: user.students.map((child) {
        final active = child.id == selected?.id;
        return ChoiceChip(
          selected: active, onSelected: (_) => onChanged(child),
          avatar: CircleAvatar(radius: 12, backgroundColor: active ? Colors.white : AppTheme.sage,
            child: Text(child.fullName.isEmpty ? '?' : child.fullName[0].toUpperCase(),
              style: TextStyle(color: active ? AppTheme.forest : AppTheme.green, fontSize: 10, fontWeight: FontWeight.w800))),
          label: Text(child.fullName, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: active ? Colors.white : AppTheme.ink)),
          selectedColor: AppTheme.forest, backgroundColor: AppTheme.ivory,
          side: BorderSide(color: active ? AppTheme.forest : AppTheme.border), showCheckmark: false,
        );
      }).toList()),
    if (selected != null) ...[
      const SizedBox(height: 10),
      Text('${selected!.classLabel}  ·  Roll ${selected!.rollNumber.isEmpty ? "—" : selected!.rollNumber}',
        style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 10)),
    ],
  ]));
}

class _MetricCard extends StatelessWidget {
  final IconData icon; final String title; final String value; final String subtitle;
  final Color tint; final Color iconColor; final VoidCallback onTap;
  const _MetricCard({required this.icon, required this.title, required this.value, required this.subtitle,
    required this.tint, required this.iconColor, required this.onTap});
  @override
  Widget build(BuildContext context) => ParentCard(color: tint, onTap: onTap, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    Icon(icon, color: iconColor, size: 21), const SizedBox(height: 12),
    Text(title, style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 10, fontWeight: FontWeight.w700)),
    const SizedBox(height: 4),
    FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft,
      child: Text(value, style: const TextStyle(color: AppTheme.ink, fontSize: 23, fontWeight: FontWeight.w900, letterSpacing: -.7))),
    const SizedBox(height: 3),
    Text(subtitle, style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 9)),
  ]));
}

class _FavouriteButton extends StatelessWidget {
  final IconData icon; final String label; final Color tint; final Color color; final VoidCallback onTap;
  const _FavouriteButton({required this.icon, required this.label, required this.tint, required this.color, required this.onTap});
  @override
  Widget build(BuildContext context) => Expanded(child: Material(
    color: tint, borderRadius: BorderRadius.circular(16),
    child: InkWell(borderRadius: BorderRadius.circular(16), onTap: onTap,
      child: Padding(padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 5), child: Column(children: [
        Icon(icon, size: 23, color: color), const SizedBox(height: 9),
        Text(label, textAlign: TextAlign.center, maxLines: 2,
          style: const TextStyle(fontSize: 10, color: AppTheme.ink, fontWeight: FontWeight.w800)),
      ])),
    ),
  ));
}

class _ActionLine extends StatelessWidget {
  final IconData icon; final Color color; final String title; final String detail; final VoidCallback onTap;
  const _ActionLine({required this.icon, required this.color, required this.title, required this.detail, required this.onTap});
  @override
  Widget build(BuildContext context) => InkWell(onTap: onTap, child: Row(children: [
    Icon(icon, size: 20, color: color), const SizedBox(width: 10),
    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(title, style: const TextStyle(fontSize: 12, color: AppTheme.ink, fontWeight: FontWeight.w800)),
      Text(detail, style: const TextStyle(fontSize: 10, color: AppTheme.secondaryInk)),
    ])),
    const Icon(Icons.chevron_right_rounded, color: AppTheme.secondaryInk),
  ]));
}

class ChildrenScreen extends StatelessWidget {
  final ParentUser user; final StudentModel? selectedStudent;
  final ValueChanged<StudentModel> onStudentChanged; final VoidCallback onOpenProfile;
  const ChildrenScreen({super.key, required this.user, required this.selectedStudent, required this.onStudentChanged, required this.onOpenProfile});
  @override
  Widget build(BuildContext context) => ListView(padding: const EdgeInsets.all(18), children: [
    const Text('Your family', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w900, color: AppTheme.forestDeep)),
    const SizedBox(height: 6),
    const Text('Select a child to view their school information.', style: TextStyle(color: AppTheme.secondaryInk, fontSize: 12)),
    const SizedBox(height: 18),
    if (user.students.isEmpty)
      const EmptyState(icon: Icons.people_outline, title: 'No children linked', message: 'Ask the school office to verify your guardian relationship.')
    else
      ...user.students.map((child) => Padding(padding: const EdgeInsets.only(bottom: 12),
        child: ParentCard(color: child.id == selectedStudent?.id ? AppTheme.greenSoft : Colors.white,
          onTap: () => onStudentChanged(child),
          child: Row(children: [
            CircleAvatar(radius: 26, backgroundColor: AppTheme.sage,
              child: Text(child.fullName.isEmpty ? '?' : child.fullName[0].toUpperCase(),
                style: const TextStyle(color: AppTheme.forest, fontWeight: FontWeight.w900, fontSize: 19))),
            const SizedBox(width: 13),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(child.fullName, style: const TextStyle(color: AppTheme.ink, fontWeight: FontWeight.w800, fontSize: 14)),
              const SizedBox(height: 4),
              Text('${child.classLabel}  ·  Roll ${child.rollNumber.isEmpty ? "—" : child.rollNumber}',
                style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 10)),
              if (child.admissionNumber != null) Text('Admission: ${child.admissionNumber}',
                style: const TextStyle(color: AppTheme.mutedInk, fontSize: 10)),
            ])),
            Icon(child.id == selectedStudent?.id ? Icons.check_circle_rounded : Icons.circle_outlined,
              color: child.id == selectedStudent?.id ? AppTheme.green : AppTheme.mutedInk),
          ]),
        ),
      )),
    const SizedBox(height: 10),
    const ParentCard(child: Row(children: [
      Icon(Icons.verified_user_outlined, color: AppTheme.green), SizedBox(width: 10),
      Expanded(child: Text('Child access is controlled by the verified guardian relationship registered by your school.',
        style: TextStyle(fontSize: 11, height: 1.4, color: AppTheme.secondaryInk))),
    ])),
    const SizedBox(height: 18),
    OutlinedButton.icon(onPressed: onOpenProfile, icon: const Icon(Icons.person_outline), label: const Text('Parent account & family settings')),
  ]);
}

class MoreScreen extends StatelessWidget {
  final StudentModel? selectedStudent;
  final VoidCallback onOpenAcademics, onOpenNotices, onOpenTransport, onOpenMessaging, onOpenBehaviour, onOpenProfile;
  const MoreScreen({super.key, required this.selectedStudent, required this.onOpenAcademics, required this.onOpenNotices,
    required this.onOpenTransport, required this.onOpenMessaging, required this.onOpenBehaviour, required this.onOpenProfile});
  @override
  Widget build(BuildContext context) => ListView(padding: const EdgeInsets.all(18), children: [
    const Text('Explore', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w900, color: AppTheme.forestDeep)),
    const SizedBox(height: 5),
    const Text('Everything you need to stay connected with school.', style: TextStyle(color: AppTheme.secondaryInk, fontSize: 12)),
    const SizedBox(height: 20),
    const SectionHeading('School Services'),
    _MoreRow(icon: Icons.auto_stories_outlined, title: 'Academics & Homework', description: 'Assignments, published results and timetable',
      tint: AppTheme.blueSoft, color: AppTheme.blue, onTap: onOpenAcademics),
    _MoreRow(icon: Icons.campaign_outlined, title: 'News & Notices', description: 'Official school circulars and announcements',
      tint: AppTheme.greenSoft, color: AppTheme.green, onTap: onOpenNotices),
    _MoreRow(icon: Icons.directions_bus_outlined, title: 'Transport', description: 'Assigned route, stop and vehicle details',
      tint: AppTheme.amberSoft, color: AppTheme.amber, onTap: selectedStudent == null ? null : onOpenTransport),
    _MoreRow(icon: Icons.favorite_border_rounded, title: 'Behaviour & Wellbeing', description: 'School behaviour records for your child',
      tint: AppTheme.coralSoft, color: AppTheme.coral, onTap: selectedStudent == null ? null : onOpenBehaviour),
    _MoreRow(icon: Icons.forum_outlined, title: 'Private Messaging', description: 'Conversations where you are a participant',
      tint: AppTheme.lavenderSoft, color: AppTheme.lavender, onTap: onOpenMessaging),
    const SizedBox(height: 18),
    const SectionHeading('Account'),
    _MoreRow(icon: Icons.person_outline_rounded, title: 'Profile & Settings', description: 'Personal details, family and account security',
      tint: AppTheme.sage, color: AppTheme.forest, onTap: onOpenProfile),
  ]);
}

class _MoreRow extends StatelessWidget {
  final IconData icon; final String title; final String description; final Color tint; final Color color; final VoidCallback? onTap;
  const _MoreRow({required this.icon, required this.title, required this.description, required this.tint, required this.color, required this.onTap});
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.only(bottom: 10),
    child: ParentCard(onTap: onTap, child: Row(children: [
      Container(width: 42, height: 42, decoration: BoxDecoration(color: tint, borderRadius: BorderRadius.circular(13)),
        child: Icon(icon, color: color, size: 21)),
      const SizedBox(width: 12),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(title, style: const TextStyle(color: AppTheme.ink, fontSize: 12, fontWeight: FontWeight.w800)),
        const SizedBox(height: 3),
        Text(description, style: const TextStyle(color: AppTheme.secondaryInk, fontSize: 10)),
      ])),
      const Icon(Icons.chevron_right_rounded, color: AppTheme.mutedInk),
    ])),
  );
}
